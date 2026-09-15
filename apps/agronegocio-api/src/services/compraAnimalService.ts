import { Types } from 'mongoose'
import { CompraAnimal, ICompraAnimal } from '../models/CompraAnimal'
import { Animal, LoteGado, CategoriaAnimal } from '../models/LoteGado'
import { ManejoAgro } from '../models/ManejoAgro'
import { Fazenda } from '../models/Fazenda'
import { Despesa } from '../models/Despesa'
import { CategoriaDespesa } from '../models/CategoriaDespesa'
import { checkBrincoDisponivel, syncPesagemStats } from './animalAgroService'
import { recalcularClassificacaoLote } from './loteService'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'

// ── Etapa 1: registrar a compra (sem animais cadastrados ainda) ────────────────

export interface AtributosPadraoInput {
  raca?: string
  categoria?: CategoriaAnimal
  sexo?: 'M' | 'F'
  pesoMedioEstimadoKg?: number
  valorPorCabeca?: number
}

export interface CreateCompraPendenteData {
  fazenda: string
  data: Date
  fazendaOrigem?: string
  fornecedor?: string
  frete?: number
  comissao?: number
  extras?: number
  quantidadeAnimais: number
  atributosPadrao?: AtributosPadraoInput
  notaFiscal?: string
  observacao?: string
  criadoPorId: string
  criadoPorPerfil?: string
}

export interface ListComprasFilters {
  fazendaId?: string
  animalId?: string
  status?: string
  dataInicio?: string
  dataFim?: string
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['data', 'valorTotal', 'createdAt']

/**
 * Etapa 1 do fluxo de compra: registra a compra e a despesa financeira
 * imediatamente (o dinheiro já saiu, independente de os animais já terem
 * brinco/lote atribuídos) — mas NÃO cria nenhum Animal ainda, porque
 * Animal.brinco e Animal.lote são obrigatórios no schema e normalmente não
 * são conhecidos no momento da compra (animais novos, ainda não brincados).
 * A compra fica com status 'pendente_atribuicao' até atribuirAnimaisCompra()
 * ser chamada.
 */
export async function createCompraPendente(data: CreateCompraPendenteData): Promise<ICompraAnimal> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  if (data.fazendaOrigem) {
    const fo = await Fazenda.findById(data.fazendaOrigem).lean()
    if (!fo) throw new NotFoundError('Fazenda de origem não encontrada')
  }

  const frete = data.frete ?? 0
  const comissao = data.comissao ?? 0
  const extras = data.extras ?? 0
  const valorPorCabeca = data.atributosPadrao?.valorPorCabeca ?? 0
  // Estimativa inicial — será recalculada com os valores reais ao final da
  // Etapa 2 (atribuirAnimaisCompra), quando custos individuais podem diferir.
  const valorTotalEstimado = data.quantidadeAnimais * valorPorCabeca + frete + comissao + extras

  const compra = await CompraAnimal.create({
    fazenda: data.fazenda,
    data: data.data,
    fazendaOrigem: data.fazendaOrigem,
    fornecedor: data.fornecedor,
    frete,
    comissao,
    extras,
    campoPor: 'cabeca',
    status: 'pendente_atribuicao',
    quantidadeAnimais: data.quantidadeAnimais,
    atributosPadrao: data.atributosPadrao,
    animaisSnapshot: [],
    valorTotal: valorTotalEstimado,
    notaFiscal: data.notaFiscal,
    observacao: data.observacao,
    criadoPor: data.criadoPorId,
  })

  // Best-effort: a despesa é lançada já na Etapa 1 — o custo é real e
  // conhecido (ou estimado) mesmo antes da atribuição individual dos animais.
  try {
    let categoria = await CategoriaDespesa.findOne({ nome: 'Compra de Animais', ativo: true })
    if (!categoria) categoria = await CategoriaDespesa.findOne({ ativo: true })

    if (categoria && compra.valorTotal > 0) {
      const despesa = await Despesa.create({
        centroCusto: { tipo: 'fazenda', entidadeId: data.fazenda },
        dataTransacao: data.data,
        categoriaId: categoria._id,
        categoriaNome: categoria.nome,
        descricao: `Compra de animais — ${data.quantidadeAnimais} cabeça(s)${data.notaFiscal ? ' NF: ' + data.notaFiscal : ''}`,
        valorTotal: compra.valorTotal,
        formaPagamento: 'outro',
        usuarioResponsavel: data.criadoPorId,
        statusAprovacao: data.criadoPorPerfil === 'proprietario' ? 'aprovado' : 'pendente',
      })
      compra.despesaId = despesa._id as any
      await compra.save()
    }
  } catch (_) { /* best-effort */ }

  return compra
}

// ── Etapa 2: atribuir brinco/lote e efetivamente criar os animais ──────────────

export interface AnimalAtribuicaoInput {
  brinco: number
  loteId: string
  raca?: string
  categoria?: CategoriaAnimal
  sexo?: 'M' | 'F'
  pesoEntradaKg?: number
  dataNascimento?: Date
  valorUnitario?: number
}

export async function atribuirAnimaisCompra(
  compraId: string,
  atribuicoes: AnimalAtribuicaoInput[],
  criadoPorId: string
): Promise<ICompraAnimal> {
  const compra = await CompraAnimal.findById(compraId)
  if (!compra) throw new NotFoundError('Compra não encontrada')
  if (compra.status === 'completa') {
    throw new ValidationError('Esta compra já foi finalizada — os animais já foram cadastrados')
  }
  if (atribuicoes.length !== compra.quantidadeAnimais) {
    throw new ValidationError(
      `Esta compra tem ${compra.quantidadeAnimais} animal(is) registrado(s), mas ${atribuicoes.length} foram enviados`
    )
  }

  // ── Pass 1: valida TUDO antes de criar qualquer animal ────────────────────
  const brincosVistos = new Set<number>()
  const loteCache = new Map<string, { _id: unknown; nome: string }>()
  for (const a of atribuicoes) {
    if (brincosVistos.has(a.brinco)) {
      throw new ValidationError(`Brinco ${a.brinco} está duplicado na lista de atribuição`)
    }
    brincosVistos.add(a.brinco)

    if (!loteCache.has(a.loteId)) {
      const lote = await LoteGado.findById(a.loteId).select('nome').lean()
      if (!lote) throw new NotFoundError(`Lote não encontrado: ${a.loteId}`)
      loteCache.set(a.loteId, lote)
    }

    // Mesma checagem usada no cadastro manual de animal — considera período,
    // não só status (ver animalAgroService.checkBrincoDisponivel)
    await checkBrincoDisponivel(a.brinco, String(compra.fazenda), compra.data)
  }

  // ── Pass 2: cria os animais (validação já deu alta confiança de sucesso) ──
  const padrao = compra.atributosPadrao
  const animaisSnapshot: ICompraAnimal['animaisSnapshot'] = []
  const qtdPorLote = new Map<string, number>()
  const pesoPorLote = new Map<string, number>()
  // Peso informado na atribuição = 1ª pesagem do animal (peso apurado na
  // chegada), não só um "peso de entrada" estático — registra em
  // Animal.pesagens[] e agrupa por lote pra virar um ManejoAgro de pesagem.
  const pesagensPorLote = new Map<string, { animaisAlvo: Types.ObjectId[]; pesagens: Array<{ brinco: string; pesoKg: number }> }>()

  for (const a of atribuicoes) {
    const valorUnitario = a.valorUnitario ?? padrao?.valorPorCabeca ?? 0
    const pesoEntradaKg = a.pesoEntradaKg ?? padrao?.pesoMedioEstimadoKg

    const animal = await Animal.create({
      lote: a.loteId,
      fazenda: compra.fazenda,
      brinco: a.brinco,
      sexo: a.sexo ?? padrao?.sexo ?? 'M',
      raca: a.raca ?? padrao?.raca ?? 'Não informado',
      categoria: a.categoria ?? padrao?.categoria ?? 'bezerro',
      dataNascimento: a.dataNascimento,
      dataEntrada: compra.data,
      pesoEntradaKg,
      valorAquisicao: valorUnitario,
      dataCompra: compra.data,
      compraId: compra._id,
      origem: 'comprado',
      status: 'ativo',
      criadoPor: criadoPorId,
    })

    if (pesoEntradaKg != null && pesoEntradaKg > 0) {
      animal.pesagens.push({ data: compra.data, pesoKg: pesoEntradaKg } as any)
      syncPesagemStats(animal)
      await animal.save()

      const grupo = pesagensPorLote.get(a.loteId) ?? { animaisAlvo: [], pesagens: [] }
      grupo.animaisAlvo.push(animal._id)
      grupo.pesagens.push({ brinco: String(animal.brinco), pesoKg: pesoEntradaKg })
      pesagensPorLote.set(a.loteId, grupo)
    }

    const lote = loteCache.get(a.loteId)
    animaisSnapshot.push({
      animalId: animal._id,
      brinco: animal.brinco,
      raca: animal.raca,
      categoria: animal.categoria,
      loteId: lote?._id as any,
      loteNome: lote?.nome,
      valorUnitario,
      custoTotal: valorUnitario,
    })

    const key = a.loteId
    qtdPorLote.set(key, (qtdPorLote.get(key) ?? 0) + 1)
    pesoPorLote.set(key, (pesoPorLote.get(key) ?? 0) + (pesoEntradaKg ?? 0))
  }

  // Rateio de frete/comissão/extras entre os animais efetivamente criados
  const qtd = animaisSnapshot.length
  const rateioUnitario = qtd > 0 ? (compra.frete + compra.comissao + compra.extras) / qtd : 0
  if (rateioUnitario > 0) {
    for (const snap of animaisSnapshot) {
      snap.custoTotal = +(snap.custoTotal + rateioUnitario).toFixed(2)
    }
    // Best-effort: reflete o custo final (com rateio) no animal já criado
    try {
      for (const snap of animaisSnapshot) {
        await Animal.findByIdAndUpdate(snap.animalId, { $set: { valorAquisicao: snap.custoTotal } })
      }
    } catch (_) { /* best-effort */ }
  }

  // Atualiza quantidadeEntrada/quantidadeAtual/pesoEntradaTotalKg de cada lote
  // e recalcula fase/categoria a partir da composição real — é assim que o
  // lote se classifica sozinho, sem exigir isso na criação.
  for (const [loteId, count] of qtdPorLote) {
    await LoteGado.findByIdAndUpdate(loteId, {
      $inc: {
        quantidadeAtual: count,
        quantidadeEntrada: count,
        pesoEntradaTotalKg: pesoPorLote.get(loteId) ?? 0,
      },
    })
    await recalcularClassificacaoLote(loteId)
  }

  // Best-effort: registra a 1ª pesagem como um manejo formal (um por lote),
  // igual ao que já acontece quando uma pesagem é lançada manualmente — sem
  // isso o animal aparecia com "Nº Pesagens = 0" mesmo já tendo peso apurado
  // na compra, e o evento não ficava no histórico de manejo do lote.
  for (const [loteId, grupo] of pesagensPorLote) {
    try {
      const pesoTotalKg = grupo.pesagens.reduce((s, p) => s + p.pesoKg, 0)
      await ManejoAgro.create({
        fazenda: compra.fazenda,
        lote: loteId,
        animaisAlvo: grupo.animaisAlvo,
        data: compra.data,
        tipoManejo: 'pesagem',
        insumosUsados: [],
        dadosPesagem: {
          quantidadeAnimais: grupo.pesagens.length,
          pesoTotalKg,
          pesagens: grupo.pesagens,
        },
        observacao: 'Pesagem de entrada — registrada na atribuição da compra',
      })
    } catch (_) { /* best-effort */ }
  }

  compra.animaisSnapshot = animaisSnapshot
  compra.valorTotal = +(
    animaisSnapshot.reduce((s, a) => s + a.custoTotal, 0)
  ).toFixed(2)
  compra.status = 'completa'
  await compra.save()

  // Best-effort: reconcilia a despesa lançada na Etapa 1 com o valor real
  if (compra.despesaId) {
    try {
      await Despesa.findByIdAndUpdate(compra.despesaId, { $set: { valorTotal: compra.valorTotal } })
    } catch (_) { /* best-effort */ }
  }

  return compra
}

export async function listCompras(filters: ListComprasFilters = {}) {
  const {
    fazendaId, animalId, status, dataInicio, dataFim,
    page = 1, limit = 20, sortBy = 'data', sortOrder = 'desc',
  } = filters

  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (status) query.status = status
  if (animalId && Types.ObjectId.isValid(animalId)) query['animaisSnapshot.animalId'] = new Types.ObjectId(animalId)
  if (dataInicio || dataFim) {
    const dateFilter: Record<string, Date> = {}
    if (dataInicio) dateFilter.$gte = new Date(dataInicio)
    if (dataFim)    dateFilter.$lte = new Date(dataFim)
    query.data = dateFilter
  }

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'data'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    CompraAnimal.find(query)
      .populate('fazenda', 'nome')
      .populate('fazendaOrigem', 'nome')
      .populate('fornecedor', 'nome')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    CompraAnimal.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getCompraById(id: string) {
  const compra = await CompraAnimal.findById(id)
    .populate('fazenda', 'nome')
    .populate('fazendaOrigem', 'nome')
    .populate('fornecedor', 'nome')
    .lean()
  if (!compra) throw new NotFoundError('Compra não encontrada')
  return compra
}

export async function deleteCompra(id: string): Promise<void> {
  const compra = await CompraAnimal.findById(id)
  if (!compra) throw new NotFoundError('Compra não encontrada')
  await compra.deleteOne()
}
