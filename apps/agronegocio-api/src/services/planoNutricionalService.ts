import { Types } from 'mongoose'
import {
  PlanoNutricional, IPlanoNutricional, IFasePlano,
  ISimulacaoInsumo, StatusPlanoNutricional, VALID_PLANO_TRANSITIONS,
} from '../models/PlanoNutricional'
import { RegistroConsumoNutricional } from '../models/RegistroConsumoNutricional'
import { Formulacao } from '../models/Formulacao'
import { LoteGado } from '../models/LoteGado'
import { Fazenda } from '../models/Fazenda'
import { ManejoAgro } from '../models/ManejoAgro'
import { EstoqueItemAgro } from '../models/EstoqueItemAgro'
import { CicloSilagem } from '../models/CicloSilagem'
import { registrarSaida } from './estoqueItemAgroService'
import { registrarRetirada, bloquearSilagem, liberarBloqueioSilagem } from './silagemService'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function diasEntreDatas(inicio: Date, fim: Date): number {
  return Math.max(1, Math.round((fim.getTime() - inicio.getTime()) / 86_400_000) + 1)
}

/**
 * Reconstructs daily head count for a lote over a period using historical
 * manejo records (saida_venda, saida_abate, mortalidade, entrada_lote).
 * Returns the weighted average number of animals over the period.
 */
async function calcularCabecasMediasPeriodo(
  loteId: string,
  dataInicio: Date,
  dataFim: Date,
): Promise<number> {
  const lote = await LoteGado.findById(loteId).select('quantidadeAtual').lean()
  if (!lote) throw new NotFoundError('Lote não encontrado')

  // Fetch all manejos that changed the head count during or after the period
  const manejos = await ManejoAgro.find({
    lote: loteId,
    tipoManejo: { $in: ['saida_venda', 'saida_abate', 'mortalidade', 'entrada_lote'] },
    data: { $gte: dataInicio },
  })
    .select('tipoManejo data dadosVenda dadosEntrada animaisAlvo')
    .sort({ data: 1 })
    .lean()

  // Start from today's quantidadeAtual and walk backwards to reconstruct history
  // Build a map: date -> delta
  const deltas: Map<string, number> = new Map()
  for (const m of manejos) {
    const key = m.data.toISOString().slice(0, 10)
    let delta = 0
    if (m.tipoManejo === 'entrada_lote') {
      delta = m.dadosEntrada?.quantidadeAnimais ?? 0
    } else if (m.tipoManejo === 'saida_venda' || m.tipoManejo === 'saida_abate') {
      delta = -(m.dadosVenda?.quantidadeAnimais ?? 0)
    } else if (m.tipoManejo === 'mortalidade') {
      delta = -(m.animaisAlvo?.length ?? 0)
    }
    deltas.set(key, (deltas.get(key) ?? 0) + delta)
  }

  // Rebuild daily head count over the period
  const totalDias = diasEntreDatas(dataInicio, dataFim)
  let cabecasAcumulado = lote.quantidadeAtual
  let somaCabecas = 0

  // Walk backwards from today to dataFim, undoing deltas after period
  const hoje = new Date()
  let d = new Date(hoje)
  while (d > dataFim) {
    const key = d.toISOString().slice(0, 10)
    if (deltas.has(key)) cabecasAcumulado -= deltas.get(key)!
    d = new Date(d.getTime() - 86_400_000)
  }

  // Now walk the period from dataFim to dataInicio
  d = new Date(dataFim)
  for (let i = 0; i < totalDias; i++) {
    const key = d.toISOString().slice(0, 10)
    somaCabecas += Math.max(0, cabecasAcumulado)
    if (deltas.has(key)) cabecasAcumulado -= deltas.get(key)!
    d = new Date(d.getTime() - 86_400_000)
  }

  return Math.round(somaCabecas / totalDias)
}

// ─── CRUD ────────────────────────────────────────────────────────────────────

export interface CreatePlanoData {
  fazenda: string
  lote: string
  nome: string
  descricao?: string
  fases: Array<{
    nome: string
    ordem: number
    dataInicio: string
    dataFim: string
    formulacaoId: string
    numeroCabecasProjetado: number
    pesoMedioInicialKg?: number
  }>
  criadoPor: string
}

export async function createPlano(data: CreatePlanoData): Promise<IPlanoNutricional> {
  const [fazenda, lote] = await Promise.all([
    Fazenda.findById(data.fazenda).lean(),
    LoteGado.findById(data.lote).lean(),
  ])
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')
  if (!lote) throw new NotFoundError('Lote não encontrado')

  if (data.fases.length === 0) throw new ValidationError('Plano precisa de ao menos uma fase', 'FASES_VAZIAS')

  const fases: IFasePlano[] = await Promise.all(
    data.fases.map(async (f) => {
      const formulacao = await Formulacao.findById(f.formulacaoId).lean()
      if (!formulacao) throw new NotFoundError(`Formulação não encontrada: ${f.formulacaoId}`)
      return {
        nome: f.nome,
        ordem: f.ordem,
        dataInicio: new Date(f.dataInicio),
        dataFim: new Date(f.dataFim),
        formulacaoId: new Types.ObjectId(f.formulacaoId),
        formulacaoNome: formulacao.nome,
        numeroCabecasProjetado: f.numeroCabecasProjetado,
        pesoMedioInicialKg: f.pesoMedioInicialKg,
      }
    })
  )

  return PlanoNutricional.create({
    fazenda: data.fazenda,
    lote: data.lote,
    nome: data.nome,
    descricao: data.descricao,
    status: 'rascunho',
    fases,
    criadoPor: data.criadoPor,
  })
}

export async function listPlanos(filters: {
  fazendaId?: string
  loteId?: string
  status?: string
  page?: number
  limit?: number
}) {
  const { fazendaId, loteId, status, page = 1, limit = 20 } = filters
  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (loteId) query.lote = loteId
  if (status) query.status = status

  const [data, total] = await Promise.all([
    PlanoNutricional.find(query)
      .populate('lote', 'nome fase categoria')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    PlanoNutricional.countDocuments(query),
  ])
  return { data, total, page, limit }
}

export async function getPlanoById(id: string): Promise<IPlanoNutricional> {
  const plano = await PlanoNutricional.findById(id)
    .populate('lote', 'nome fase categoria quantidadeAtual')
    .populate('fases.formulacaoId')
    .lean() as IPlanoNutricional | null
  if (!plano) throw new NotFoundError('Plano nutricional não encontrado')
  return plano
}

export async function updatePlano(id: string, data: Partial<CreatePlanoData>): Promise<IPlanoNutricional> {
  const plano = await PlanoNutricional.findById(id)
  if (!plano) throw new NotFoundError('Plano nutricional não encontrado')
  if (plano.status !== 'rascunho' && plano.status !== 'simulado') {
    throw new ValidationError('Somente planos em rascunho ou simulado podem ser editados', 'STATUS_INVALIDO')
  }

  if (data.fases) {
    const fases: IFasePlano[] = await Promise.all(
      data.fases.map(async (f) => {
        const formulacao = await Formulacao.findById(f.formulacaoId).lean()
        if (!formulacao) throw new NotFoundError(`Formulação não encontrada: ${f.formulacaoId}`)
        return {
          nome: f.nome,
          ordem: f.ordem,
          dataInicio: new Date(f.dataInicio),
          dataFim: new Date(f.dataFim),
          formulacaoId: new Types.ObjectId(f.formulacaoId),
          formulacaoNome: formulacao.nome,
          numeroCabecasProjetado: f.numeroCabecasProjetado,
          pesoMedioInicialKg: f.pesoMedioInicialKg,
        }
      })
    )
    plano.fases = fases
    plano.simulacao = undefined  // invalidate simulation
    plano.status = 'rascunho'
  }

  if (data.nome) plano.nome = data.nome
  if (data.descricao !== undefined) plano.descricao = data.descricao

  await plano.save()
  return plano
}

// ─── State Transitions ───────────────────────────────────────────────────────

function assertTransicao(plano: IPlanoNutricional, destino: StatusPlanoNutricional) {
  const permitidos = VALID_PLANO_TRANSITIONS[plano.status]
  if (!permitidos.includes(destino)) {
    throw new ValidationError(
      `Transição inválida: ${plano.status} → ${destino}`,
      'TRANSICAO_INVALIDA'
    )
  }
}

// ─── Simular ─────────────────────────────────────────────────────────────────

export async function simularPlano(id: string): Promise<IPlanoNutricional> {
  const plano = await PlanoNutricional.findById(id)
  if (!plano) throw new NotFoundError('Plano nutricional não encontrado')
  assertTransicao(plano, 'simulado')

  // Aggregate total kg needed per item across all phases
  const estoqueNeeds: Map<string, { nome: string; totalKg: number; itemId: Types.ObjectId }> = new Map()
  const silagemNeeds: Map<string, { nome: string; totalKg: number; cicloId: Types.ObjectId }> = new Map()

  for (const fase of plano.fases) {
    const formulacao = await Formulacao.findById(fase.formulacaoId).lean()
    if (!formulacao) continue

    const dias = diasEntreDatas(fase.dataInicio, fase.dataFim)
    const cabecas = fase.numeroCabecasProjetado

    // Estoque ingredients
    for (const ing of formulacao.ingredientes) {
      const kgPorDia = (ing.quantidadePor100kg / 100) * cabecas
      const totalKg = kgPorDia * dias
      const key = ing.estoqueItemId.toString()
      const prev = estoqueNeeds.get(key)
      estoqueNeeds.set(key, {
        nome: ing.nomeItem,
        totalKg: (prev?.totalKg ?? 0) + totalKg,
        itemId: ing.estoqueItemId,
      })
    }

    // Silagem ingredients
    for (const ing of formulacao.ingredientesSilagem ?? []) {
      const kgPorDia = (ing.quantidadePor100kg / 100) * cabecas
      const totalKg = kgPorDia * dias
      const key = ing.cicloSilagemId.toString()
      const prev = silagemNeeds.get(key)
      silagemNeeds.set(key, {
        nome: ing.nomeCiclo,
        totalKg: (prev?.totalKg ?? 0) + totalKg,
        cicloId: ing.cicloSilagemId,
      })
    }
  }

  const insumosSimulacao: ISimulacaoInsumo[] = []
  let viavelEstoque = true
  let viavelSilagem = true
  let custoTotal = 0

  // Evaluate estoque items
  for (const [, need] of estoqueNeeds) {
    const item = await EstoqueItemAgro.findById(need.itemId).lean()
    const disponivel = item ? (item.quantidadeAtual - item.quantidadeReservada) : 0
    const deficit = Math.max(0, need.totalKg - disponivel)
    const custoItem = need.totalKg * (item?.custoMedioUnitario ?? 0)
    custoTotal += custoItem

    // Determine action
    let acaoSugerida: ISimulacaoInsumo['acaoSugerida'] = 'ok'
    if (deficit > 0) {
      viavelEstoque = false
      // Check if any active OP produces this item
      // (heuristic: item natureza = 'nutricional' suggests FR origin)
      acaoSugerida = item?.natureza === 'nutricional' ? 'criar_op' : 'comprar'
    }

    insumosSimulacao.push({
      nomeItem: need.nome,
      tipoFonte: 'estoque',
      estoqueItemId: need.itemId,
      totalKgNecessario: +need.totalKg.toFixed(3),
      disponivelAtual: +disponivel.toFixed(3),
      deficit: +deficit.toFixed(3),
      acaoSugerida,
    })
  }

  // Evaluate silagem
  for (const [, need] of silagemNeeds) {
    const ciclo = await CicloSilagem.findById(need.cicloId).lean()
    const livre = ciclo
      ? (ciclo.quantidadeDisponivelKg ?? 0) - (ciclo.quantidadeConsumidaKg ?? 0) - (ciclo.quantidadeBloquadaKg ?? 0)
      : 0
    const deficit = Math.max(0, need.totalKg - livre)
    const custoKg = ciclo?.custoPorTon ? ciclo.custoPorTon / 1000 : 0
    custoTotal += need.totalKg * custoKg

    if (deficit > 0) viavelSilagem = false

    insumosSimulacao.push({
      nomeItem: need.nome,
      tipoFonte: 'silagem',
      cicloSilagemId: need.cicloId,
      totalKgNecessario: +need.totalKg.toFixed(3),
      disponivelAtual: +livre.toFixed(3),
      deficit: +deficit.toFixed(3),
      acaoSugerida: deficit > 0 ? 'insuficiente_silagem' : 'ok',
    })
  }

  const totalDias = plano.fases.reduce((sum, f) => sum + diasEntreDatas(f.dataInicio, f.dataFim), 0)

  plano.simulacao = {
    geradaEm: new Date(),
    custoTotalEstimado: +custoTotal.toFixed(2),
    duracaoTotalDias: totalDias,
    viavelEstoque,
    viavelSilagem,
    insumos: insumosSimulacao,
  }
  plano.status = 'simulado'
  await plano.save()
  return plano
}

// ─── Aprovar ─────────────────────────────────────────────────────────────────

export async function aprovarPlano(id: string): Promise<IPlanoNutricional> {
  const plano = await PlanoNutricional.findById(id)
  if (!plano) throw new NotFoundError('Plano nutricional não encontrado')
  assertTransicao(plano, 'aprovado')
  plano.status = 'aprovado'
  await plano.save()
  return plano
}

// ─── Ativar ──────────────────────────────────────────────────────────────────

export async function ativarPlano(id: string, userId: string, userPerfil?: string): Promise<IPlanoNutricional> {
  const plano = await PlanoNutricional.findById(id)
  if (!plano) throw new NotFoundError('Plano nutricional não encontrado')
  assertTransicao(plano, 'ativo')

  const hoje = new Date()
  const ultimaFase = plano.fases.reduce((last, f) => f.dataFim > last.dataFim ? f : last, plano.fases[0])

  // Reserve estoque items and block silagem for all phases
  for (const fase of plano.fases) {
    const formulacao = await Formulacao.findById(fase.formulacaoId).lean()
    if (!formulacao) continue

    const dias = diasEntreDatas(fase.dataInicio, fase.dataFim)
    const cabecas = fase.numeroCabecasProjetado

    for (const ing of formulacao.ingredientes) {
      const totalKg = (ing.quantidadePor100kg / 100) * cabecas * dias
      const item = await EstoqueItemAgro.findById(ing.estoqueItemId)
      if (item) {
        item.quantidadeReservada += totalKg
        await item.save()
      }
    }

    for (const ing of formulacao.ingredientesSilagem ?? []) {
      const totalKg = (ing.quantidadePor100kg / 100) * cabecas * dias
      await bloquearSilagem(ing.cicloSilagemId.toString(), totalKg)
    }
  }

  // Create activation manejo record
  const manejo = await ManejoAgro.create({
    fazenda: plano.fazenda,
    lote: plano.lote,
    data: hoje,
    tipoManejo: 'ativacao_plano_nutricional',
    observacao: `Ativação do plano nutricional: ${plano.nome}`,
  })

  plano.status = 'ativo'
  plano.manejoAtivacaoId = manejo._id
  plano.dataAtivacao = hoje
  await plano.save()

  // If plan starts in the past, generate retroactive daily records
  const primeiraFase = plano.fases.reduce((f, g) => f.dataInicio < g.dataInicio ? f : g)
  if (primeiraFase.dataInicio < hoje) {
    const fimRetroativo = ultimaFase.dataFim < hoje ? ultimaFase.dataFim : new Date(hoje.getTime() - 86_400_000)
    await gerarRegistrosRetroativos(plano, primeiraFase.dataInicio, fimRetroativo, userId)
  }

  return (await PlanoNutricional.findById(id).lean()) as unknown as IPlanoNutricional
}

// ─── Cancelar ────────────────────────────────────────────────────────────────

export async function cancelarPlano(id: string): Promise<IPlanoNutricional> {
  const plano = await PlanoNutricional.findById(id)
  if (!plano) throw new NotFoundError('Plano nutricional não encontrado')
  assertTransicao(plano, 'cancelado')

  if (plano.status === 'ativo' || plano.status === 'aprovado') {
    await liberarReservasPlano(plano)
  }

  plano.status = 'cancelado'
  await plano.save()
  return plano
}

// ─── Concluir (called by scheduler or manually) ──────────────────────────────

export async function concluirPlano(id: string): Promise<IPlanoNutricional> {
  const plano = await PlanoNutricional.findById(id)
  if (!plano) throw new NotFoundError('Plano nutricional não encontrado')
  assertTransicao(plano, 'concluido')

  await liberarReservasPlano(plano)

  plano.status = 'concluido'
  plano.dataConclusao = new Date()
  await plano.save()
  return plano
}

// ─── Release all reservations/blocks ─────────────────────────────────────────

async function liberarReservasPlano(plano: IPlanoNutricional): Promise<void> {
  for (const fase of plano.fases) {
    const formulacao = await Formulacao.findById(fase.formulacaoId).lean()
    if (!formulacao) continue

    const dias = diasEntreDatas(fase.dataInicio, fase.dataFim)
    const cabecas = fase.numeroCabecasProjetado

    for (const ing of formulacao.ingredientes) {
      const totalKg = (ing.quantidadePor100kg / 100) * cabecas * dias
      const item = await EstoqueItemAgro.findById(ing.estoqueItemId)
      if (item) {
        item.quantidadeReservada = Math.max(0, item.quantidadeReservada - totalKg)
        await item.save()
      }
    }

    for (const ing of formulacao.ingredientesSilagem ?? []) {
      const totalKg = (ing.quantidadePor100kg / 100) * cabecas * dias
      await liberarBloqueioSilagem(ing.cicloSilagemId.toString(), totalKg)
    }
  }
}

// ─── Daily debit (called by scheduler) ───────────────────────────────────────

export async function executarDebitoDiario(
  planoId: string,
  data: Date,
  userId: string,
  origem: 'scheduler' | 'retroativo' = 'scheduler',
): Promise<void> {
  const plano = await PlanoNutricional.findById(planoId).lean() as unknown as IPlanoNutricional
  if (!plano) return

  // Find active phase for this date
  const fase = plano.fases.find(
    (f) => f.dataInicio <= data && f.dataFim >= data
  )
  if (!fase) return

  // Skip if record already exists for this day
  const exists = await RegistroConsumoNutricional.exists({ plano: planoId, data })
  if (exists) return

  const formulacao = await Formulacao.findById(fase.formulacaoId).lean()
  if (!formulacao) return

  // Real head count for this day
  const cabecasReal = await calcularCabecasMediasPeriodo(plano.lote.toString(), data, data)

  const insumosConsumidos = []
  let custoTotalDia = 0

  // Deduct estoque items
  for (const ing of formulacao.ingredientes) {
    const quantidadeKg = (ing.quantidadePor100kg / 100) * cabecasReal
    if (quantidadeKg <= 0) continue

    const item = await EstoqueItemAgro.findById(ing.estoqueItemId).lean()
    const custoUnitario = item?.custoMedioUnitario ?? 0

    try {
      await registrarSaida(
        ing.estoqueItemId.toString(),
        quantidadeKg,
        planoId,
        'manejo',
        userId,
      )
      // Release the daily portion from reservation
      const estoqueItem = await EstoqueItemAgro.findById(ing.estoqueItemId)
      if (estoqueItem) {
        estoqueItem.quantidadeReservada = Math.max(0, estoqueItem.quantidadeReservada - quantidadeKg)
        await estoqueItem.save()
      }
    } catch { /* best effort — log but don't fail */ }

    insumosConsumidos.push({
      tipoFonte: 'estoque' as const,
      estoqueItemId: ing.estoqueItemId,
      nomeItem: ing.nomeItem,
      quantidadeKg: +quantidadeKg.toFixed(3),
      custoUnitario,
      custoTotal: +(quantidadeKg * custoUnitario).toFixed(2),
    })
    custoTotalDia += quantidadeKg * custoUnitario
  }

  // Deduct silagem
  for (const ing of formulacao.ingredientesSilagem ?? []) {
    const quantidadeKg = (ing.quantidadePor100kg / 100) * cabecasReal
    if (quantidadeKg <= 0) continue

    const ciclo = await CicloSilagem.findById(ing.cicloSilagemId).lean()
    const custoUnitario = ciclo?.custoPorTon ? ciclo.custoPorTon / 1000 : 0

    try {
      await registrarRetirada(ing.cicloSilagemId.toString(), {
        data,
        quantidadeKg,
        lotesAlimentados: [plano.lote.toString()],
        observacao: `Plano nutricional: ${plano.nome}`,
      })
      // Release the daily portion from block
      await liberarBloqueioSilagem(ing.cicloSilagemId.toString(), quantidadeKg)
    } catch { /* best effort */ }

    insumosConsumidos.push({
      tipoFonte: 'silagem' as const,
      cicloSilagemId: ing.cicloSilagemId,
      nomeItem: ing.nomeCiclo,
      quantidadeKg: +quantidadeKg.toFixed(3),
      custoUnitario,
      custoTotal: +(quantidadeKg * custoUnitario).toFixed(2),
    })
    custoTotalDia += quantidadeKg * custoUnitario
  }

  await RegistroConsumoNutricional.create({
    plano: planoId,
    faseOrdem: fase.ordem,
    fazenda: plano.fazenda,
    lote: plano.lote,
    data,
    numeroCabecasReal: cabecasReal,
    insumos: insumosConsumidos,
    custoTotalDia: +custoTotalDia.toFixed(2),
    origem,
    criadoPor: userId,
  })
}

// ─── Retroactive bulk generation ─────────────────────────────────────────────

async function gerarRegistrosRetroativos(
  plano: IPlanoNutricional,
  dataInicio: Date,
  dataFim: Date,
  userId: string,
): Promise<void> {
  const dias = diasEntreDatas(dataInicio, dataFim)
  for (let i = 0; i < dias; i++) {
    const data = new Date(dataInicio.getTime() + i * 86_400_000)
    await executarDebitoDiario(plano._id.toString(), data, userId, 'retroativo')
  }
}

// ─── Scheduler entry point ───────────────────────────────────────────────────

export async function processarPlanosAtivos(systemUserId: string): Promise<void> {
  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)

  const planos = await PlanoNutricional.find({ status: 'ativo' }).lean() as unknown as IPlanoNutricional[]

  for (const plano of planos) {
    const ultimaFase = plano.fases.reduce((last, f) => f.dataFim > last.dataFim ? f : last)

    // Conclude plans that have passed their end date
    if (ultimaFase.dataFim < hoje) {
      await concluirPlano(plano._id.toString())
      continue
    }

    await executarDebitoDiario(plano._id.toString(), hoje, systemUserId, 'scheduler')
  }
}

// ─── KPI ─────────────────────────────────────────────────────────────────────

export async function getConsumoHistorico(params: {
  planoId?: string
  fazendaId?: string
  loteId?: string
  dataInicio: Date
  dataFim: Date
  agruparPor: 'semana' | 'mes'
}) {
  const match: Record<string, unknown> = {
    data: { $gte: params.dataInicio, $lte: params.dataFim },
  }
  if (params.planoId) match.plano = new Types.ObjectId(params.planoId)
  if (params.fazendaId) match.fazenda = new Types.ObjectId(params.fazendaId)
  if (params.loteId) match.lote = new Types.ObjectId(params.loteId)

  const formato = params.agruparPor === 'mes' ? '%Y-%m' : '%Y-W%V'

  return RegistroConsumoNutricional.aggregate([
    { $match: match },
    { $unwind: '$insumos' },
    {
      $group: {
        _id: {
          periodo: { $dateToString: { format: formato, date: '$data' } },
          nomeItem: '$insumos.nomeItem',
          tipoFonte: '$insumos.tipoFonte',
        },
        totalKg: { $sum: '$insumos.quantidadeKg' },
        custoTotal: { $sum: '$insumos.custoTotal' },
        dias: { $addToSet: { $dateToString: { format: '%Y-%m-%d', date: '$data' } } },
      },
    },
    {
      $project: {
        periodo: '$_id.periodo',
        nomeItem: '$_id.nomeItem',
        tipoFonte: '$_id.tipoFonte',
        totalKg: 1,
        custoTotal: 1,
        numeroDias: { $size: '$dias' },
      },
    },
    { $sort: { periodo: 1, nomeItem: 1 } },
  ])
}
