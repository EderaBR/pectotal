import { PedidoCompraEstoque, IPedidoCompraEstoque } from '../models/PedidoCompraEstoque'
import { EstoqueItemAgro } from '../models/EstoqueItemAgro'
import { Fazenda } from '../models/Fazenda'
import { Despesa } from '../models/Despesa'
import { CategoriaDespesa } from '../models/CategoriaDespesa'
import { registrarEntrada } from './estoqueItemAgroService'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'

// ── Etapa 1: registrar o pedido (ainda não afeta o estoque) ────────────────────

export interface ItemPedidoInput {
  estoqueItemId: string
  quantidadeSolicitada: number
  custoUnitarioEsperado: number
}

export interface CreatePedidoData {
  fazenda: string
  data: Date
  fornecedor?: string
  itens: ItemPedidoInput[]
  frete?: number
  extras?: number
  notaFiscal?: string
  observacao?: string
  criadoPorId: string
  criadoPorPerfil?: string
}

export interface ListPedidosFilters {
  fazendaId?: string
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
 * Etapa 1 do fluxo de compra de insumos: registra o pedido e já lança a
 * despesa (o compromisso financeiro é imediato, independente de quando o
 * material efetivamente chegar) — mas NÃO mexe no estoque ainda. Isso só
 * acontece em confirmarRecebimento(), quando a quantidade/custo REAL
 * recebido é conhecido (pode divergir do pedido).
 */
export async function createPedido(data: CreatePedidoData): Promise<IPedidoCompraEstoque> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')
  if (!data.itens || data.itens.length === 0) {
    throw new ValidationError('Informe ao menos um item no pedido')
  }

  const itens: IPedidoCompraEstoque['itens'] = []
  let valorItens = 0
  for (const i of data.itens) {
    const item = await EstoqueItemAgro.findById(i.estoqueItemId).lean()
    if (!item) throw new NotFoundError(`Item de estoque não encontrado: ${i.estoqueItemId}`)
    itens.push({
      estoqueItemId: item._id,
      estoqueItemNome: item.nome,
      unidade: item.unidade,
      quantidadeSolicitada: i.quantidadeSolicitada,
      custoUnitarioEsperado: i.custoUnitarioEsperado,
    })
    valorItens += i.quantidadeSolicitada * i.custoUnitarioEsperado
  }

  const frete = data.frete ?? 0
  const extras = data.extras ?? 0
  const valorTotal = valorItens + frete + extras

  const pedido = await PedidoCompraEstoque.create({
    fazenda: data.fazenda,
    data: data.data,
    fornecedor: data.fornecedor,
    itens,
    frete,
    extras,
    valorTotal,
    status: 'pendente',
    notaFiscal: data.notaFiscal,
    observacao: data.observacao,
    criadoPor: data.criadoPorId,
  })

  // Best-effort: lança a despesa já no pedido
  try {
    let categoria = await CategoriaDespesa.findOne({ nome: 'Compra de Insumos', ativo: true })
    if (!categoria) categoria = await CategoriaDespesa.findOne({ ativo: true })

    if (categoria && pedido.valorTotal > 0) {
      const despesa = await Despesa.create({
        centroCusto: { tipo: 'fazenda', entidadeId: data.fazenda },
        dataTransacao: data.data,
        categoriaId: categoria._id,
        categoriaNome: categoria.nome,
        descricao: `Pedido de compra — ${itens.length} item(ns)${data.notaFiscal ? ' NF: ' + data.notaFiscal : ''}`,
        valorTotal: pedido.valorTotal,
        formaPagamento: 'outro',
        usuarioResponsavel: data.criadoPorId,
        statusAprovacao: data.criadoPorPerfil === 'proprietario' ? 'aprovado' : 'pendente',
      })
      pedido.despesaId = despesa._id as any
      await pedido.save()
    }
  } catch (_) { /* best-effort */ }

  return pedido
}

// ── Etapa 2: confirmar recebimento (é isso que de fato move o estoque) ─────────

export interface ItemRecebidoInput {
  estoqueItemId: string
  quantidadeRecebida: number
  custoUnitarioReal: number
}

export async function confirmarRecebimento(
  pedidoId: string,
  itensRecebidos: ItemRecebidoInput[],
  criadoPorId: string,
  dataRecebimento?: Date
): Promise<IPedidoCompraEstoque> {
  const pedido = await PedidoCompraEstoque.findById(pedidoId)
  if (!pedido) throw new NotFoundError('Pedido não encontrado')
  if (pedido.status !== 'pendente') {
    throw new ValidationError(`Pedido já está "${pedido.status}" — não pode ser recebido novamente`)
  }

  const porItem = new Map(itensRecebidos.map(i => [i.estoqueItemId, i]))
  let valorTotalReal = 0

  for (const item of pedido.itens) {
    const recebido = porItem.get(String(item.estoqueItemId))
    if (!recebido || recebido.quantidadeRecebida <= 0) continue // item não recebido nesta confirmação

    // Isso é o único lugar do sistema que deve chamar registrarEntrada — a
    // entrada de estoque só acontece através de um pedido confirmado.
    await registrarEntrada(
      String(item.estoqueItemId),
      recebido.quantidadeRecebida,
      recebido.custoUnitarioReal,
      String(pedido._id),
      criadoPorId
    )

    item.quantidadeRecebida = recebido.quantidadeRecebida
    item.custoUnitarioReal = recebido.custoUnitarioReal
    valorTotalReal += recebido.quantidadeRecebida * recebido.custoUnitarioReal
  }

  const algumRecebido = pedido.itens.some(i => i.quantidadeRecebida != null)
  if (!algumRecebido) {
    throw new ValidationError('Nenhum item foi recebido — informe ao menos uma quantidade recebida')
  }

  pedido.valorTotal = +(valorTotalReal + pedido.frete + pedido.extras).toFixed(2)
  pedido.status = 'recebido'
  pedido.dataRecebimento = dataRecebimento ?? new Date()
  await pedido.save()

  // Best-effort: reconcilia a despesa lançada no pedido com o valor real recebido
  if (pedido.despesaId) {
    try {
      await Despesa.findByIdAndUpdate(pedido.despesaId, { $set: { valorTotal: pedido.valorTotal } })
    } catch (_) { /* best-effort */ }
  }

  return pedido
}

export async function cancelarPedido(pedidoId: string): Promise<IPedidoCompraEstoque> {
  const pedido = await PedidoCompraEstoque.findById(pedidoId)
  if (!pedido) throw new NotFoundError('Pedido não encontrado')
  if (pedido.status !== 'pendente') {
    throw new ValidationError(`Pedido já está "${pedido.status}" — só é possível cancelar um pedido pendente`)
  }

  pedido.status = 'cancelado'
  await pedido.save()

  // Best-effort: remove a despesa lançada (nada foi processado no estoque ainda)
  if (pedido.despesaId) {
    try {
      await Despesa.findByIdAndDelete(pedido.despesaId)
    } catch (_) { /* best-effort */ }
  }

  return pedido
}

export async function listPedidos(filters: ListPedidosFilters = {}) {
  const {
    fazendaId, status, dataInicio, dataFim,
    page = 1, limit = 20, sortBy = 'data', sortOrder = 'desc',
  } = filters

  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (status) query.status = status
  if (dataInicio || dataFim) {
    const dateFilter: Record<string, Date> = {}
    if (dataInicio) dateFilter.$gte = new Date(dataInicio)
    if (dataFim)    dateFilter.$lte = new Date(dataFim)
    query.data = dateFilter
  }

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'data'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    PedidoCompraEstoque.find(query)
      .populate('fazenda', 'nome')
      .populate('fornecedor', 'nome')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    PedidoCompraEstoque.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getPedidoById(id: string) {
  const pedido = await PedidoCompraEstoque.findById(id)
    .populate('fazenda', 'nome')
    .populate('fornecedor', 'nome')
    .lean()
  if (!pedido) throw new NotFoundError('Pedido não encontrado')
  return pedido
}

export async function deletePedido(id: string): Promise<void> {
  const pedido = await PedidoCompraEstoque.findById(id)
  if (!pedido) throw new NotFoundError('Pedido não encontrado')
  if (pedido.status === 'recebido') {
    throw new ValidationError('Não é possível excluir um pedido já recebido — o estoque já foi movimentado')
  }
  if (pedido.despesaId) {
    try { await Despesa.findByIdAndDelete(pedido.despesaId) } catch (_) { /* best-effort */ }
  }
  await pedido.deleteOne()
}
