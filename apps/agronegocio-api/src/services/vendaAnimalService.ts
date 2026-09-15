import { VendaAnimal, IVendaAnimal, TipoVenda } from '../models/VendaAnimal'
import { Animal } from '../models/LoteGado'
import { Fazenda } from '../models/Fazenda'
import { ajustarLotesAposSaida } from './animalAgroService'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'

// 1 arroba = 15kg (definição da unidade), aplicada aqui sobre o peso de
// carcaça REAL, apurado pelo frigorífico após o abate. A estimativa "em pé"
// (peso vivo ÷ 30, assumindo ~50% de rendimento) é calculada no frontend no
// momento da criação da venda — ver arrobasTotaisEstimado em VendaFormView.vue.
const KG_POR_ARROBA_CARCACA = 15

export interface AnimalInputVenda {
  animalId: string
  destino?: string
}

export interface CreateVendaData {
  fazenda: string
  data: Date
  comprador?: string
  tipoVenda?: TipoVenda
  vendaEm: 'cabeca' | 'kg' | 'arroba'
  pesoTotalKg?: number
  arrobasTotais?: number
  valorPorUnidade: number
  valorTotal: number
  frete?: number
  fretePagoPeloComprador?: boolean
  aplicarMarkup?: boolean
  animais: AnimalInputVenda[]
  notaFiscal?: string
  observacao?: string
  criadoPorId: string
}

export interface RendimentoCarcacaInput {
  // Informe pesoCarcacaTotalKg (quando o frigorífico manda o peso batido) OU
  // percentualRendimento (quando manda só o %) — o outro é derivado a partir
  // do peso vivo total registrado na venda.
  pesoCarcacaTotalKg?: number
  percentualRendimento?: number
  romaneio?: string
  observacao?: string
  dataApuracao?: Date
  apuradoPorId: string
}

export interface ListVendasFilters {
  fazendaId?: string
  dataInicio?: string
  dataFim?: string
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['data', 'valorTotal', 'createdAt']

export async function createVenda(data: CreateVendaData): Promise<IVendaAnimal> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  // Build animaisSnapshot
  const animaisSnapshot: IVendaAnimal['animaisSnapshot'] = []

  for (const ai of data.animais) {
    const animal = await Animal.findById(ai.animalId).populate('lote', 'nome').lean()
    if (!animal) throw new NotFoundError(`Animal não encontrado: ${ai.animalId}`)

    const lote = animal.lote as unknown as { _id: unknown; nome: string } | null

    animaisSnapshot.push({
      animalId: animal._id,
      brinco: animal.brinco,
      nome: animal.nome,
      raca: animal.raca,
      categoria: animal.categoria,
      pesoKg: animal.pesagens.length
        ? animal.pesagens[animal.pesagens.length - 1].pesoKg
        : animal.pesoEntradaKg,
      destino: ai.destino,
      loteId: lote?._id as any,
      loteNome: lote?.nome,
    })
  }

  const tipoVenda = data.tipoVenda ?? 'outro'
  // Só faz sentido "acertar depois pelo rendimento de carcaça" quando o
  // animal vai pro abate (frigorífico) e o preço é negociado por arroba —
  // venda para terminador não tem abate, e venda por cabeça/kg não usa arroba.
  const exigeApuracaoRendimento = tipoVenda === 'frigorifico' && data.vendaEm === 'arroba'

  const venda = await VendaAnimal.create({
    fazenda: data.fazenda,
    data: data.data,
    comprador: data.comprador,
    tipoVenda,
    vendaEm: data.vendaEm,
    pesoTotalKg: data.pesoTotalKg,
    arrobasTotais: data.arrobasTotais,
    valorPorUnidade: data.valorPorUnidade,
    valorTotal: data.valorTotal,
    frete: data.frete ?? 0,
    fretePagoPeloComprador: data.fretePagoPeloComprador ?? false,
    aplicarMarkup: data.aplicarMarkup ?? false,
    animaisSnapshot,
    notaFiscal: data.notaFiscal,
    observacao: data.observacao,
    criadoPor: data.criadoPorId,
    statusApuracaoRendimento: exigeApuracaoRendimento ? 'pendente' : 'nao_aplicavel',
    // Preserva o que foi negociado "em pé" — arrobasTotais/valorTotal serão
    // sobrescritos com os valores reais quando a apuração for registrada.
    ...(exigeApuracaoRendimento
      ? { estimativaArrobasTotais: data.arrobasTotais, estimativaValorTotal: data.valorTotal }
      : {}),
  })

  // Best-effort: update each animal's valorVenda, status, dataSaida
  if (animaisSnapshot.length > 0) {
    try {
      const valorVendaUnit = data.animais.length > 0
        ? data.valorTotal / data.animais.length
        : data.valorTotal

      for (const snap of animaisSnapshot) {
        await Animal.findByIdAndUpdate(snap.animalId, {
          $set: {
            valorVenda: valorVendaUnit,
            status: 'vendido',
            dataSaida: data.data,
          },
        })
      }
    } catch (_) { /* best-effort */ }

    // Reflete a saída dos animais no(s) lote(s) de origem — decrementa
    // quantidadeAtual e finaliza o lote se ele ficar sem nenhum animal ativo.
    // Não mexe em pesoAtualTotalKg aqui — esse campo já não é mantido de
    // forma confiável em outros fluxos (import CSV, mortalidade), decrementar
    // sem uma base confiável só adicionaria mais deriva.
    const qtdPorLote = new Map<string, number>()
    for (const snap of animaisSnapshot) {
      if (!snap.loteId) continue
      const key = String(snap.loteId)
      qtdPorLote.set(key, (qtdPorLote.get(key) ?? 0) + 1)
    }
    await ajustarLotesAposSaida(qtdPorLote, data.data)
  }

  return venda
}

/**
 * Registra a apuração de rendimento de carcaça informada pelo frigorífico
 * (romaneio pós-abate) e recalcula arrobasTotais/valorTotal da venda com os
 * números reais, substituindo a estimativa feita "em pé". Só se aplica a
 * vendas tipoVenda='frigorifico' vendidas por arroba.
 */
export async function registrarRendimentoCarcaca(
  vendaId: string,
  input: RendimentoCarcacaInput
): Promise<IVendaAnimal> {
  const venda = await VendaAnimal.findById(vendaId)
  if (!venda) throw new NotFoundError('Venda não encontrada')

  if (venda.tipoVenda !== 'frigorifico' || venda.vendaEm !== 'arroba') {
    throw new ValidationError(
      'Rendimento de carcaça só se aplica a vendas por arroba para frigorífico'
    )
  }
  if (input.pesoCarcacaTotalKg == null && input.percentualRendimento == null) {
    throw new ValidationError('Informe o peso de carcaça total ou o percentual de rendimento')
  }

  const pesoVivoTotalKg = venda.pesoTotalKg ?? 0
  const pesoCarcacaTotalKg = input.pesoCarcacaTotalKg
    ?? (pesoVivoTotalKg * (input.percentualRendimento! / 100))
  if (pesoCarcacaTotalKg <= 0) {
    throw new ValidationError('Peso de carcaça apurado inválido')
  }
  const percentualRendimento = input.percentualRendimento
    ?? (pesoVivoTotalKg > 0 ? (pesoCarcacaTotalKg / pesoVivoTotalKg) * 100 : undefined)

  const arrobasApuradas = pesoCarcacaTotalKg / KG_POR_ARROBA_CARCACA
  const valorTotalApurado = venda.valorPorUnidade * arrobasApuradas

  // Preserva a estimativa original só na primeira apuração — uma correção
  // posterior (re-apuração) não deve sobrescrever a estimativa "em pé" com
  // um valor já apurado.
  if (venda.statusApuracaoRendimento !== 'apurado') {
    venda.estimativaArrobasTotais = venda.arrobasTotais
    venda.estimativaValorTotal = venda.valorTotal
  }

  venda.rendimentoCarcaca = {
    percentualRendimento,
    pesoCarcacaTotalKg,
    arrobasApuradas,
    valorTotalApurado,
    romaneio: input.romaneio,
    observacao: input.observacao,
    dataApuracao: input.dataApuracao ?? new Date(),
    apuradoPor: input.apuradoPorId as any,
  }
  venda.arrobasTotais = arrobasApuradas
  venda.valorTotal = valorTotalApurado
  venda.statusApuracaoRendimento = 'apurado'
  await venda.save()

  // Best-effort: propaga o valor final para cada animal (rateado, mesma
  // lógica usada na criação da venda)
  const qtd = venda.animaisSnapshot.length
  if (qtd > 0) {
    try {
      const valorVendaUnit = valorTotalApurado / qtd
      for (const snap of venda.animaisSnapshot) {
        await Animal.findByIdAndUpdate(snap.animalId, { $set: { valorVenda: valorVendaUnit } })
      }
    } catch (_) { /* best-effort */ }
  }

  return venda
}

export async function listVendas(filters: ListVendasFilters = {}) {
  const {
    fazendaId, dataInicio, dataFim,
    page = 1, limit = 20, sortBy = 'data', sortOrder = 'desc',
  } = filters

  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (dataInicio || dataFim) {
    const dateFilter: Record<string, Date> = {}
    if (dataInicio) dateFilter.$gte = new Date(dataInicio)
    if (dataFim)    dateFilter.$lte = new Date(dataFim)
    query.data = dateFilter
  }

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'data'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    VendaAnimal.find(query)
      .populate('fazenda', 'nome')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    VendaAnimal.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getVendaById(id: string) {
  const venda = await VendaAnimal.findById(id)
    .populate('fazenda', 'nome')
    .lean()
  if (!venda) throw new NotFoundError('Venda não encontrada')
  return venda
}

export async function deleteVenda(id: string): Promise<void> {
  const venda = await VendaAnimal.findById(id)
  if (!venda) throw new NotFoundError('Venda não encontrada')
  await venda.deleteOne()
}
