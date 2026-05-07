import { Silo, ISilo } from '../models/Silo'
import { CicloSilagem, ICicloSilagem, VALID_CICLO_TRANSITIONS, StatusCicloSilagem } from '../models/CicloSilagem'
import { Fazenda } from '../models/Fazenda'
import { AreaAgro } from '../models/AreaAgro'
import { CulturaForrageira } from '../models/CulturaForrageira'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'

// ─── Silo CRUD ──────────────────────────────────────────────────────────────

export async function createSilo(data: {
  fazenda: string
  nome: string
  capacidadeTon?: number
  tipo: 'trincheira' | 'bag' | 'torta' | 'superficial'
  largura?: number
  alturaRebaixo?: number
  alturaCentro?: number
  comprimento?: number
  capacidadeM3?: number
  observacoes?: string
}): Promise<ISilo> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')
  return Silo.create(data)
}

export async function listSilos(fazendaId: string) {
  return Silo.find({ fazenda: fazendaId, ativo: true })
    .populate('cicloAtualId', 'nome statusAtual')
    .sort({ nome: 1 })
    .lean()
}

export async function getSiloById(id: string) {
  const silo = await Silo.findById(id)
    .populate('cicloAtualId', 'nome statusAtual quantidadeDisponivelKg')
    .lean()
  if (!silo) throw new NotFoundError('Silo não encontrado')
  return silo
}

export async function updateSilo(id: string, data: Partial<{
  nome: string
  capacidadeTon: number
  tipo: 'trincheira' | 'bag' | 'torta' | 'superficial'
  largura: number
  alturaRebaixo: number
  alturaCentro: number
  comprimento: number
  capacidadeM3: number
  observacoes: string
  ativo: boolean
}>) {
  const silo = await Silo.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true })
  if (!silo) throw new NotFoundError('Silo não encontrado')
  return silo
}

// ─── Ciclo Silagem CRUD + State Machine ─────────────────────────────────────

type Epoca = 'aguas' | 'seca' | 'transicaoAguaSeca' | 'transicaoSecaAgua'

async function calcularEstimativasCiclo(
  fazendaId: string,
  culturaId: string,
  areaHa: number,
  mesColheita: number
): Promise<{ producaoEstimadaTon: number; estimativaNutricional: { msEstimadaTon: number; proteinaBrutaKg: number; ndtKg: number } } | null> {
  const [fazenda, cultura] = await Promise.all([
    Fazenda.findById(fazendaId).lean(),
    CulturaForrageira.findById(culturaId).lean(),
  ])
  if (!fazenda || !cultura) return null
  if (!fazenda.epocasClimaticas) return null

  // Determine época from mesColheita
  const epocas = fazenda.epocasClimaticas
  let epoca: Epoca | null = null
  if (epocas.aguas?.includes(mesColheita)) epoca = 'aguas'
  else if (epocas.seca?.includes(mesColheita)) epoca = 'seca'
  else if (epocas.transicaoAguaSeca?.includes(mesColheita)) epoca = 'transicaoAguaSeca'
  else if (epocas.transicaoSecaAgua?.includes(mesColheita)) epoca = 'transicaoSecaAgua'
  if (!epoca) return null

  const prodMV = (cultura.produtividadeMV as any)[epoca]
  const prodMS = (cultura.produtividadeMS as any)[epoca]
  if (prodMV == null) return null

  const producaoEstimadaTon = prodMV * areaHa
  const msEstimadaTon = (prodMS ?? prodMV * 0.25) * areaHa
  const msTotalKg = msEstimadaTon * 1000
  const proteinaBrutaKg = msTotalKg * (cultura.bromatologia.proteinaBruta / 100)
  const ndtKg = msTotalKg * (cultura.bromatologia.ndt / 100)

  return {
    producaoEstimadaTon,
    estimativaNutricional: { msEstimadaTon, proteinaBrutaKg, ndtKg },
  }
}

export async function createCiclo(data: {
  fazenda: string
  silo: string
  nome: string
  areaCapineira?: string
  culturaCorte?: string
  areaHaColhida?: number
  producaoEstimadaTon?: number
  culturaForrageira?: string
  mesColheita?: number
  criadoPor: string
}): Promise<ICicloSilagem> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  const silo = await Silo.findById(data.silo)
  if (!silo) throw new NotFoundError('Silo não encontrado')
  if (silo.statusAtual !== 'disponivel' && silo.statusAtual !== 'vazio') {
    throw new ValidationError('Silo não está disponível para novo ciclo', 'SILO_OCUPADO')
  }

  // Calculate production estimates if we have enough data
  let extraFields: Record<string, unknown> = {}
  if (data.culturaForrageira && data.areaHaColhida && data.mesColheita) {
    const est = await calcularEstimativasCiclo(data.fazenda, data.culturaForrageira, data.areaHaColhida, data.mesColheita)
    if (est) extraFields = { producaoEstimadaTon: est.producaoEstimadaTon, estimativaNutricional: est.estimativaNutricional }
  }

  const ciclo = await CicloSilagem.create({
    ...data,
    ...extraFields,
    statusAtual: 'planejado',
  })

  silo.statusAtual = 'em_enchimento'
  silo.cicloAtualId = ciclo._id
  await silo.save()

  return ciclo
}

export async function listCiclos(filters: {
  fazendaId?: string
  siloId?: string
  statusAtual?: string
  page?: number
  limit?: number
}) {
  const { fazendaId, siloId, statusAtual, page = 1, limit = 20 } = filters
  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (siloId) query.silo = siloId
  if (statusAtual) query.statusAtual = statusAtual

  const [data, total] = await Promise.all([
    CicloSilagem.find(query)
      .populate('silo', 'nome tipo capacidadeTon')
      .populate('areaCapineira', 'nome')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    CicloSilagem.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getCicloById(id: string) {
  const ciclo = await CicloSilagem.findById(id)
    .populate('silo', 'nome tipo capacidadeTon')
    .populate('areaCapineira', 'nome')
    .lean()
  if (!ciclo) throw new NotFoundError('Ciclo de silagem não encontrado')
  return ciclo
}

export async function avancarStatus(
  cicloId: string,
  novoStatus: StatusCicloSilagem,
  dadosAdicionais?: Partial<ICicloSilagem>
): Promise<ICicloSilagem> {
  const ciclo = await CicloSilagem.findById(cicloId)
  if (!ciclo) throw new NotFoundError('Ciclo não encontrado')

  const permitidos = VALID_CICLO_TRANSITIONS[ciclo.statusAtual]
  if (!permitidos.includes(novoStatus)) {
    throw new ValidationError(
      `Transição inválida: ${ciclo.statusAtual} → ${novoStatus}`,
      'TRANSICAO_INVALIDA'
    )
  }

  Object.assign(ciclo, dadosAdicionais ?? {})
  ciclo.statusAtual = novoStatus

  // Update silo status to reflect ciclo state
  const silo = await Silo.findById(ciclo.silo)
  if (silo) {
    if (novoStatus === 'fermentacao') {
      silo.statusAtual = 'em_fermentacao'
    } else if (novoStatus === 'pronto' || novoStatus === 'consumo') {
      silo.statusAtual = 'disponivel_consumo'
      if (novoStatus === 'pronto' && ciclo.quantidadeEnsiladaKg) {
        ciclo.quantidadeDisponivelKg = ciclo.quantidadeEnsiladaKg
      }
    } else if (novoStatus === 'encerrado' || novoStatus === 'cancelado') {
      silo.statusAtual = 'vazio'
      silo.cicloAtualId = undefined
    }
    await silo.save()
  }

  await ciclo.save()
  return ciclo
}

export async function registrarRetirada(
  cicloId: string,
  retirada: {
    data: Date
    quantidadeKg: number
    lotesAlimentados?: string[]
    responsavel?: string
    observacao?: string
  }
): Promise<ICicloSilagem> {
  const ciclo = await CicloSilagem.findById(cicloId)
  if (!ciclo) throw new NotFoundError('Ciclo não encontrado')
  if (ciclo.statusAtual !== 'consumo' && ciclo.statusAtual !== 'pronto') {
    throw new ValidationError('Ciclo não está disponível para consumo', 'CICLO_NAO_CONSUMO')
  }

  const disponivel = (ciclo.quantidadeDisponivelKg ?? 0) - (ciclo.quantidadeConsumidaKg ?? 0) - (ciclo.quantidadeBloquadaKg ?? 0)
  if (retirada.quantidadeKg > disponivel) {
    throw new ValidationError(
      `Quantidade excede estoque disponível: ${disponivel.toFixed(0)} kg`,
      'ESTOQUE_INSUFICIENTE'
    )
  }

  ciclo.retiradas.push({
    data: retirada.data,
    quantidadeKg: retirada.quantidadeKg,
    lotesAlimentados: (retirada.lotesAlimentados ?? []) as any,
    responsavel: retirada.responsavel,
    observacao: retirada.observacao,
  })
  ciclo.quantidadeConsumidaKg = (ciclo.quantidadeConsumidaKg ?? 0) + retirada.quantidadeKg

  // Auto-encerrar if fully consumed
  if (ciclo.quantidadeConsumidaKg >= (ciclo.quantidadeDisponivelKg ?? 0)) {
    ciclo.statusAtual = 'encerrado'
    const silo = await Silo.findById(ciclo.silo)
    if (silo) {
      silo.statusAtual = 'vazio'
      silo.cicloAtualId = undefined
      await silo.save()
    }
  }

  await ciclo.save()
  return ciclo
}

export async function bloquearSilagem(
  cicloId: string,
  quantidadeKg: number,
): Promise<void> {
  const ciclo = await CicloSilagem.findById(cicloId)
  if (!ciclo) throw new NotFoundError('Ciclo de silagem não encontrado')
  if (ciclo.statusAtual !== 'consumo' && ciclo.statusAtual !== 'pronto') {
    throw new ValidationError('Ciclo não está disponível para bloqueio', 'CICLO_NAO_CONSUMO')
  }
  const livreAtual = (ciclo.quantidadeDisponivelKg ?? 0) - (ciclo.quantidadeConsumidaKg ?? 0) - (ciclo.quantidadeBloquadaKg ?? 0)
  if (quantidadeKg > livreAtual) {
    throw new ValidationError(
      `Silagem insuficiente para bloqueio: livre ${livreAtual.toFixed(0)} kg, solicitado ${quantidadeKg.toFixed(0)} kg`,
      'SILAGEM_INSUFICIENTE'
    )
  }
  ciclo.quantidadeBloquadaKg = (ciclo.quantidadeBloquadaKg ?? 0) + quantidadeKg
  await ciclo.save()
}

export async function liberarBloqueioSilagem(
  cicloId: string,
  quantidadeKg: number,
): Promise<void> {
  const ciclo = await CicloSilagem.findById(cicloId)
  if (!ciclo) throw new NotFoundError('Ciclo de silagem não encontrado')
  ciclo.quantidadeBloquadaKg = Math.max(0, (ciclo.quantidadeBloquadaKg ?? 0) - quantidadeKg)
  await ciclo.save()
}

export async function calcularAreaCapineiraNecessaria(
  capacidadeUARebanho: number,
  consumoDiarioKgPorUA = 5,
  mesesConsumo = 6,
  producaoTonHaAno = 30
): Promise<{ areaHa: number; totalKgNecessario: number }> {
  const diasConsumo = mesesConsumo * 30
  const totalKgNecessario = capacidadeUARebanho * consumoDiarioKgPorUA * diasConsumo
  const totalTon = totalKgNecessario / 1000
  const areaHa = totalTon / producaoTonHaAno
  return { areaHa: +areaHa.toFixed(2), totalKgNecessario: +totalKgNecessario.toFixed(0) }
}
