import mongoose from 'mongoose'
import { ManejoAgro, IManejoAgro, TipoManejo } from '../models/ManejoAgro'
import { LoteGado, Animal } from '../models/LoteGado'
import { syncPesagemStats, ajustarLotesAposSaida } from './animalAgroService'
import { Fazenda } from '../models/Fazenda'
import { EstoqueItemAgro } from '../models/EstoqueItemAgro'
import { MovimentacaoEstoqueAgro } from '../models/MovimentacaoEstoqueAgro'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'

export interface InsumoUsadoInput {
  estoqueItemId: string
  quantidade: number     // dose value as entered by user (per animal, per kg, or total)
  custoUnitario?: number
}

export interface CreateManejoAgroData {
  fazenda: string
  lote?: string
  animaisAlvo?: string[]
  data: Date
  tipoManejo: TipoManejo
  insumosUsados?: InsumoUsadoInput[]
  dadosVenda?: {
    compradorNome?: string
    quantidadeAnimais: number
    pesoTotalKg: number
    arrobasTotais?: number
    valorPorArroba?: number
    valorTotal: number
    notaFiscal?: string
    destino?: string
  }
  dadosEntrada?: {
    fornecedorNome?: string
    quantidadeAnimais: number
    pesoTotalKg: number
    valorTotal: number
    origemLocal?: string
    notaFiscal?: string
  }
  dadosPesagem?: {
    quantidadeAnimais: number
    pesoTotalKg: number
    pesagens?: Array<{ brinco: string; pesoKg: number }>
  }
  dadosTransferencia?: {
    areaDestino?: string
    piqueteDestino?: string
  }
  responsavel?: string
  observacao?: string
  criadoPorId: string
  criadoPorPerfil?: string
}

export interface UpdateManejoAgroData {
  data?: Date
  animaisAlvo?: string[]
  responsavel?: string
  observacao?: string
  dadosPesagem?: {
    quantidadeAnimais: number
    pesoTotalKg: number
    pesagens?: Array<{ brinco: string; pesoKg: number }>
  }
}

export interface ListManejoAgroFilters {
  fazendaId?: string
  loteId?: string
  animalId?: string
  tipoManejo?: string
  dataInicio?: string
  dataFim?: string
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['data', 'tipoManejo', 'custoTotal', 'createdAt']

export async function createManejoAgro(data: CreateManejoAgroData): Promise<IManejoAgro> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  if (data.lote) {
    const lote = await LoteGado.findById(data.lote).lean()
    if (!lote) throw new NotFoundError('Lote não encontrado')
  }

  // Resolve animal weights for por_kg mode (sum of last known peso per animal)
  let somaPesosAnimais = 0
  if (data.animaisAlvo && data.animaisAlvo.length > 0) {
    const animals = await Animal.find({ _id: { $in: data.animaisAlvo } })
      .select('pesagens expectativaPesoCompraKg').lean()
    for (const a of animals) {
      const ultimo = a.pesagens?.length
        ? a.pesagens[a.pesagens.length - 1].pesoKg
        : (a.expectativaPesoCompraKg ?? 0)
      somaPesosAnimais += ultimo
    }
  }
  const numAnimais = data.animaisAlvo?.length ?? 0

  // Build insumosUsados with names and costs
  const insumosUsados: IManejoAgro['insumosUsados'] = []
  let custoInsumos = 0

  if (data.insumosUsados && data.insumosUsados.length > 0) {
    for (const insumo of data.insumosUsados) {
      const item = await EstoqueItemAgro.findById(insumo.estoqueItemId)
      if (!item) throw new NotFoundError(`Item de estoque não encontrado: ${insumo.estoqueItemId}`)

      // Calculate total quantity to deduct based on dosagem mode
      const modo = item.modoDosagem ?? 'total'
      let totalQuantidade: number
      if (modo === 'por_animal' && numAnimais > 0) {
        totalQuantidade = insumo.quantidade * numAnimais
      } else if (modo === 'por_kg' && somaPesosAnimais > 0) {
        totalQuantidade = insumo.quantidade * somaPesosAnimais
      } else {
        totalQuantidade = insumo.quantidade
      }

      const disponivel = item.quantidadeAtual - item.quantidadeReservada
      if (disponivel < totalQuantidade) {
        throw new ValidationError(
          `Estoque insuficiente para ${item.nome}: disponível ${disponivel.toFixed(2)}, necessário ${totalQuantidade.toFixed(2)}`,
          'ESTOQUE_INSUFICIENTE'
        )
      }

      const custo = insumo.custoUnitario ?? item.custoMedioUnitario
      custoInsumos += totalQuantidade * custo

      insumosUsados.push({
        estoqueItemId: item._id,
        nomeItem: item.nome,
        quantidade: totalQuantidade,
        doseInformada: modo !== 'total' ? insumo.quantidade : undefined,
        modoDosagem: modo,
        unidade: item.unidade,
        custoUnitario: custo,
      })
    }
  }

  // Determine total cost
  const custoTotal = custoInsumos > 0 ? custoInsumos : undefined

  // Create the manejo record
  const manejo = await ManejoAgro.create({
    fazenda: data.fazenda,
    lote: data.lote,
    animaisAlvo: data.animaisAlvo,
    data: data.data,
    tipoManejo: data.tipoManejo,
    insumosUsados,
    dadosVenda: data.dadosVenda,
    dadosEntrada: data.dadosEntrada,
    dadosPesagem: data.dadosPesagem,
    dadosTransferencia: data.dadosTransferencia,
    custoTotal,
    responsavel: data.responsavel,
    observacao: data.observacao,
  })

  // Propagate individual weights to Animal.pesagens[] when manejo type is pesagem
  if (data.tipoManejo === 'pesagem' && data.dadosPesagem?.pesagens?.length) {
    for (const p of data.dadosPesagem.pesagens) {
      const brinco = parseInt(p.brinco, 10)
      if (isNaN(brinco)) continue

      // status: 'ativo' — brinco é reaproveitado entre animais (ver
      // checkBrincoDisponivel); sem esse filtro, uma pesagem nova podia ser
      // gravada por engano no histórico de um animal antigo e já inativo
      // que só por coincidência usou esse número antes.
      const animal = await Animal.findOne({ brinco, fazenda: data.fazenda, status: 'ativo' })
      if (!animal) continue

      const alreadyExists = animal.pesagens.some(
        ap => new Date(ap.data).toDateString() === manejo.data.toDateString()
      )
      if (alreadyExists) continue

      let gmdDesdeAnterior: number | undefined
      if (animal.pesagens.length > 0) {
        const ultima = animal.pesagens[animal.pesagens.length - 1]
        const dias = (manejo.data.getTime() - new Date(ultima.data).getTime()) / (1000 * 86400)
        if (dias > 0) gmdDesdeAnterior = (p.pesoKg - ultima.pesoKg) / dias
      }

      animal.pesagens.push({ data: manejo.data, pesoKg: p.pesoKg, gmdDesdeAnterior } as any)
      syncPesagemStats(animal)
      await animal.save()
    }
  }

  // Mark animals as morto when tipoManejo is mortalidade
  if (data.tipoManejo === 'mortalidade' && data.animaisAlvo && data.animaisAlvo.length > 0) {
    // Captura o lote de cada animal ANTES de atualizar o status — o filtro
    // status:'ativo' precisa bater com quem realmente vai ser afetado.
    const animaisAfetados = await Animal.find(
      { _id: { $in: data.animaisAlvo }, status: 'ativo' }
    ).select('lote').lean()

    await Animal.updateMany(
      { _id: { $in: data.animaisAlvo }, status: 'ativo' },
      { $set: { status: 'morto', dataSaida: data.data } }
    )

    // Mesmo ajuste de lote feito em vendaAnimalService.createVenda: decrementa
    // quantidadeAtual e finaliza o lote se ele ficar sem nenhum animal ativo.
    const qtdPorLote = new Map<string, number>()
    for (const a of animaisAfetados) {
      if (!a.lote) continue
      const key = String(a.lote)
      qtdPorLote.set(key, (qtdPorLote.get(key) ?? 0) + 1)
    }
    await ajustarLotesAposSaida(qtdPorLote, data.data)
  }

  // Deduct stock after creating manejo (so origemId can reference manejo._id)
  if (insumosUsados.length > 0) {
    for (const insumo of insumosUsados) {
      const item = await EstoqueItemAgro.findById(insumo.estoqueItemId)
      if (item) {
        item.quantidadeAtual -= insumo.quantidade
        await item.save()

        await MovimentacaoEstoqueAgro.create({
          fazenda: data.fazenda,
          item: item._id,
          tipoMovimentacao: 'saida',
          origem: 'manejo',
          origemId: manejo._id,
          quantidade: insumo.quantidade,
          custoUnitario: insumo.custoUnitario,
          custoTotal: insumo.quantidade * (insumo.custoUnitario ?? 0),
          saldoApos: item.quantidadeAtual,
          criadoPor: data.criadoPorId,
        })
      }
    }
  }

  return manejo
}

export async function listManejoAgro(filters: ListManejoAgroFilters = {}) {
  const {
    fazendaId, loteId, animalId, tipoManejo, dataInicio, dataFim,
    page = 1, limit = 20, sortBy = 'data', sortOrder = 'desc',
  } = filters

  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (loteId) query.lote = loteId
  if (animalId) query.animaisAlvo = animalId
  if (tipoManejo) query.tipoManejo = tipoManejo
  if (dataInicio || dataFim) {
    const dateFilter: Record<string, Date> = {}
    if (dataInicio) dateFilter.$gte = new Date(dataInicio)
    if (dataFim) dateFilter.$lte = new Date(dataFim)
    query.data = dateFilter
  }

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'data'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    ManejoAgro.find(query)
      .populate('fazenda', 'nome')
      .populate('lote', 'nome fase')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ManejoAgro.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getManejoAgroById(id: string) {
  const manejo = await ManejoAgro.findById(id)
    .populate('fazenda', 'nome')
    .populate('lote', 'nome fase')
    .populate('animaisAlvo', 'brinco nome categoria sexo pesagens pesoEntradaKg')
    .populate('dadosTrocaLote.loteDestino', 'nome')
    .lean() as any

  if (!manejo) throw new NotFoundError('Manejo não encontrado')

  if (manejo.tipoManejo === 'pesagem' && manejo.dadosPesagem?.pesagens?.length) {
    // Usa animaisAlvo — já são os animais EXATOS deste manejo, por _id — em
    // vez de reconsultar por brinco+fazenda. Brinco não é mais globalmente
    // único por fazenda (reaproveitado de animais antigos inativos, ver
    // checkBrincoDisponivel), então casar só por número de brinco arriscava
    // pegar o histórico de pesagens de um animal ANTIGO e diferente que só
    // por coincidência usou o mesmo número antes.
    const byBrinco = new Map((manejo.animaisAlvo as any[]).map(a => [a.brinco, a]))

    manejo.dadosPesagem.pesagens = manejo.dadosPesagem.pesagens.map((p: any) => {
      const animal = byBrinco.get(parseInt(p.brinco, 10))
      if (!animal) return p
      const match = animal.pesagens.find(
        (ap: any) => new Date(ap.data).toDateString() === new Date(manejo.data).toDateString()
      )
      const primeira = animal.pesagens.length >= 2 ? animal.pesagens[0] : null
      return {
        ...p,
        gmdDesdeAnterior:      match?.gmdDesdeAnterior ?? null,
        pesoEntradaKg:         animal.pesoEntradaKg ?? null,
        primeiraPesagemPesoKg: primeira?.pesoKg ?? null,
        primeiraPesagemData:   primeira?.data ?? null,
      }
    })
  }

  return manejo
}

export async function updateManejoAgro(id: string, data: UpdateManejoAgroData) {
  const manejo = await ManejoAgro.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  ).populate('fazenda', 'nome')
  if (!manejo) throw new NotFoundError('Manejo não encontrado')

  if (manejo.tipoManejo === 'pesagem' && data.dadosPesagem?.pesagens?.length) {
    const fazendaId = typeof manejo.fazenda === 'object' ? (manejo.fazenda as any)._id : manejo.fazenda
    for (const p of data.dadosPesagem.pesagens) {
      const brinco = parseInt(p.brinco, 10)
      if (isNaN(brinco)) continue
      // status: 'ativo' — mesmo raciocínio do bloco de criação acima: brinco
      // pode estar reaproveitado, não editar por engano o animal errado.
      const animal = await Animal.findOne({ brinco, fazenda: fazendaId, status: 'ativo' })
      if (!animal) continue
      const dayStr = manejo.data.toISOString().slice(0, 10)
      const existingIdx = animal.pesagens.findIndex(
        ap => new Date(ap.data).toISOString().slice(0, 10) === dayStr
      )
      if (existingIdx >= 0) {
        animal.pesagens[existingIdx].pesoKg = p.pesoKg
        if (existingIdx > 0) {
          const prev = animal.pesagens[existingIdx - 1]
          const dias = (manejo.data.getTime() - new Date(prev.data).getTime()) / (1000 * 86400)
          if (dias > 0) (animal.pesagens[existingIdx] as any).gmdDesdeAnterior = (p.pesoKg - prev.pesoKg) / dias
        }
      } else {
        let gmd: number | undefined
        if (animal.pesagens.length > 0) {
          const ultima = animal.pesagens[animal.pesagens.length - 1]
          const dias = (manejo.data.getTime() - new Date(ultima.data).getTime()) / (1000 * 86400)
          if (dias > 0) gmd = (p.pesoKg - ultima.pesoKg) / dias
        }
        animal.pesagens.push({ data: manejo.data, pesoKg: p.pesoKg, gmdDesdeAnterior: gmd } as any)
        animal.pesagens.sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime())
      }
      syncPesagemStats(animal)
      await animal.save()
    }
  }

  return manejo
}

export async function getRelatorioDiario(dataStr: string, fazendaId?: string) {
  const start = new Date(dataStr + 'T00:00:00.000Z')
  const end   = new Date(dataStr + 'T23:59:59.999Z')
  const query: Record<string, unknown> = { data: { $gte: start, $lte: end } }
  if (fazendaId) query.fazenda = fazendaId
  return ManejoAgro.find(query)
    .populate('fazenda', 'nome')
    .populate('lote', 'nome fase')
    .populate('animaisAlvo', 'brinco nome categoria sexo')
    .sort({ tipoManejo: 1, createdAt: 1 })
    .lean()
}

export async function deleteManejoAgro(id: string): Promise<void> {
  const manejo = await ManejoAgro.findById(id)
  if (!manejo) throw new NotFoundError('Manejo não encontrado')
  await manejo.deleteOne()
}

export async function executarTrocaLote(manejoId: string, loteDestinoId: string) {
  const { Types } = mongoose
  const manejo = await ManejoAgro.findById(manejoId)
  if (!manejo) throw new NotFoundError('Manejo não encontrado')
  if (manejo.tipoManejo !== 'troca_lote') throw new ValidationError('Manejo não é do tipo troca_lote')
  if (manejo.dadosTrocaLote?.executado) throw new ValidationError('Transferência já foi executada')

  const loteDestino = await LoteGado.findById(loteDestinoId).lean()
  if (!loteDestino) throw new NotFoundError('Lote de destino não encontrado')

  const animalIds = manejo.animaisAlvo ?? []
  if (!animalIds.length) throw new ValidationError('Nenhum animal vinculado ao manejo')

  const animals = await Animal.find({ _id: { $in: animalIds } }).select('lote pesoAtualKg')
  const sourceDeltaQtd  = new Map<string, number>()
  const sourceDeltaPeso = new Map<string, number>()
  for (const a of animals) {
    const src = a.lote.toString()
    sourceDeltaQtd.set(src, (sourceDeltaQtd.get(src) ?? 0) + 1)
    sourceDeltaPeso.set(src, (sourceDeltaPeso.get(src) ?? 0) + ((a as any).pesoAtualKg ?? 0))
  }
  const totalPesoMovido = [...sourceDeltaPeso.values()].reduce((s, v) => s + v, 0)

  await Animal.updateMany({ _id: { $in: animalIds } }, { $set: { lote: new Types.ObjectId(loteDestinoId) } })
  for (const [loteId, count] of sourceDeltaQtd) {
    await LoteGado.findByIdAndUpdate(loteId, {
      $inc: { quantidadeAtual: -count, pesoAtualTotalKg: -(sourceDeltaPeso.get(loteId) ?? 0) },
    })
  }
  await LoteGado.findByIdAndUpdate(loteDestinoId, {
    $inc: { quantidadeAtual: animals.length, pesoAtualTotalKg: totalPesoMovido },
  })

  manejo.dadosTrocaLote = {
    loteDestino: new Types.ObjectId(loteDestinoId),
    executado: true,
    executadoEm: new Date(),
  }
  await manejo.save()

  return ManejoAgro.findById(manejoId)
    .populate('fazenda', 'nome')
    .populate('lote', 'nome fase')
    .populate('dadosTrocaLote.loteDestino', 'nome')
    .lean()
}

export async function getGmdHistorico(filters: {
  fazendaId?: string
  loteIds?: string[]
  dataInicio?: string
  dataFim?: string
}) {
  const { fazendaId, loteIds, dataInicio, dataFim } = filters
  const { Types } = mongoose

  const matchAnimal: Record<string, unknown> = {}
  if (fazendaId) matchAnimal.fazenda = new Types.ObjectId(fazendaId)
  if (loteIds?.length) matchAnimal.lote = { $in: loteIds.map((id: string) => new Types.ObjectId(id)) }

  const matchPesagem: Record<string, unknown> = {
    'pesagens.gmdDesdeAnterior': { $exists: true, $ne: null },
  }
  if (dataInicio || dataFim) {
    const df: Record<string, Date> = {}
    if (dataInicio) df.$gte = new Date(dataInicio)
    if (dataFim) df.$lte = new Date(dataFim)
    matchPesagem['pesagens.data'] = df
  }

  const rows = await Animal.aggregate([
    { $match: matchAnimal },
    { $unwind: '$pesagens' },
    { $match: matchPesagem },
    {
      $group: {
        _id: {
          date: { $dateToString: { format: '%Y-%m-%d', date: '$pesagens.data' } },
          lote: '$lote',
        },
        avgGmd: { $avg: '$pesagens.gmdDesdeAnterior' },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.date': 1, '_id.lote': 1 } },
  ])

  const dateSet = new Set<string>()
  const loteIdSet = new Set<string>()
  for (const r of rows) {
    dateSet.add(r._id.date)
    loteIdSet.add(r._id.lote.toString())
  }

  const dates = Array.from(dateSet).sort()
  const loteObjectIds = Array.from(loteIdSet)

  const loteDocs = await LoteGado.find({ _id: { $in: loteObjectIds } }).select('nome').lean()
  const loteNameMap = new Map(loteDocs.map((l: any) => [l._id.toString(), l.nome]))

  const seriesMap = new Map<string, { loteId: string; loteName: string; gmd: (number | null)[] }>()
  for (const loteId of loteObjectIds) {
    seriesMap.set(loteId, {
      loteId,
      loteName: (loteNameMap.get(loteId) as string) ?? loteId,
      gmd: new Array(dates.length).fill(null),
    })
  }

  for (const r of rows) {
    const loteId = r._id.lote.toString()
    const dateIdx = dates.indexOf(r._id.date)
    const series = seriesMap.get(loteId)
    if (series && dateIdx >= 0) {
      series.gmd[dateIdx] = parseFloat(r.avgGmd.toFixed(3))
    }
  }

  return { dates, series: Array.from(seriesMap.values()) }
}

export async function getGmdDistribuicao(filters: {
  data: string
  fazendaId?: string
  loteIds?: string[]
}) {
  const { data: dataStr, fazendaId, loteIds } = filters
  const { Types } = mongoose

  const targetDate = new Date(dataStr)
  const nextDate = new Date(targetDate)
  nextDate.setDate(nextDate.getDate() + 1)

  const matchAnimal: Record<string, unknown> = {}
  if (fazendaId) matchAnimal.fazenda = new Types.ObjectId(fazendaId)
  if (loteIds?.length) matchAnimal.lote = { $in: loteIds.map((id: string) => new Types.ObjectId(id)) }

  const rows = await Animal.aggregate([
    { $match: matchAnimal },
    { $unwind: '$pesagens' },
    {
      $match: {
        'pesagens.data': { $gte: targetDate, $lt: nextDate },
        'pesagens.gmdDesdeAnterior': { $exists: true, $ne: null },
      },
    },
    { $project: { gmd: '$pesagens.gmdDesdeAnterior' } },
  ])

  const values = rows.map((r: any) => parseFloat((r.gmd * 1000).toFixed(1)))

  if (values.length === 0) return { data: dataStr, values: [], mean: null, stddev: null, count: 0 }

  const mean = values.reduce((a: number, b: number) => a + b, 0) / values.length
  const variance = values.reduce((a: number, b: number) => a + Math.pow(b - mean, 2), 0) / values.length

  return {
    data: dataStr,
    values,
    mean: parseFloat(mean.toFixed(1)),
    stddev: parseFloat(Math.sqrt(variance).toFixed(1)),
    count: values.length,
  }
}
