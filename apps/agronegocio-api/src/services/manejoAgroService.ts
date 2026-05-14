import { ManejoAgro, IManejoAgro, TipoManejo } from '../models/ManejoAgro'
import { LoteGado, Animal } from '../models/LoteGado'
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
    custoTotal,
    responsavel: data.responsavel,
    observacao: data.observacao,
  })

  // Propagate individual weights to Animal.pesagens[] when manejo type is pesagem
  if (data.tipoManejo === 'pesagem' && data.dadosPesagem?.pesagens?.length) {
    for (const p of data.dadosPesagem.pesagens) {
      const brinco = parseInt(p.brinco, 10)
      if (isNaN(brinco)) continue

      const animal = await Animal.findOne({ brinco, fazenda: data.fazenda })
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
      await animal.save()
    }
  }

  // Mark animals as morto when tipoManejo is mortalidade
  if (data.tipoManejo === 'mortalidade' && data.animaisAlvo && data.animaisAlvo.length > 0) {
    await Animal.updateMany(
      { _id: { $in: data.animaisAlvo }, status: 'ativo' },
      { $set: { status: 'morto', dataSaida: data.data } }
    )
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
    .populate('animaisAlvo', 'brinco nome categoria sexo')
    .lean()
  if (!manejo) throw new NotFoundError('Manejo não encontrado')
  return manejo
}

export async function updateManejoAgro(id: string, data: UpdateManejoAgroData) {
  const manejo = await ManejoAgro.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  ).populate('fazenda', 'nome')
  if (!manejo) throw new NotFoundError('Manejo não encontrado')
  return manejo
}

export async function deleteManejoAgro(id: string): Promise<void> {
  const manejo = await ManejoAgro.findById(id)
  if (!manejo) throw new NotFoundError('Manejo não encontrado')
  await manejo.deleteOne()
}
