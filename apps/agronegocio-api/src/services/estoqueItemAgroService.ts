import { EstoqueItemAgro, IEstoqueItemAgro } from '../models/EstoqueItemAgro'
import { MovimentacaoEstoqueAgro } from '../models/MovimentacaoEstoqueAgro'
import { Fazenda } from '../models/Fazenda'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'

export interface CreateEstoqueItemData {
  fazenda: string
  nome: string
  natureza: 'farmacia' | 'nutricional' | 'nutricional_acabado' | 'reproducao' | 'outro'
  unidade: 'kg' | 'g' | 'L' | 'mL' | 'un' | 'dose' | 'saco'
  descricao?: string
  fabricante?: string
  codigoInterno?: string
  estoqueMinimo?: number | null
  custoEstimado?: number | null
  dataValidade?: Date
  modoDosagem?: 'total' | 'por_animal' | 'por_kg'
  dosePadrao?: number | null
}

export interface ListEstoqueItemFilters {
  fazendaId?: string
  natureza?: string
  ativo?: boolean
  search?: string
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['codigoNumerico', 'nome', 'natureza', 'quantidadeAtual', 'custoMedioUnitario', 'createdAt']

export async function createEstoqueItem(data: CreateEstoqueItemData): Promise<IEstoqueItemAgro> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')
  return EstoqueItemAgro.create(data)
}

export async function listEstoqueItens(filters: ListEstoqueItemFilters = {}) {
  const { fazendaId, natureza, ativo, search, page = 1, limit = 20, sortBy = 'nome', sortOrder = 'asc' } = filters
  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (natureza) query.natureza = natureza
  if (ativo !== undefined) query.ativo = ativo
  if (search) query.nome = { $regex: search, $options: 'i' }

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'nome'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    EstoqueItemAgro.find(query)
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    EstoqueItemAgro.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getEstoqueItemById(id: string) {
  const item = await EstoqueItemAgro.findById(id).lean()
  if (!item) throw new NotFoundError('Item de estoque não encontrado')
  return item
}

export async function updateEstoqueItem(id: string, data: Partial<CreateEstoqueItemData> & { ativo?: boolean }) {
  const item = await EstoqueItemAgro.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  )
  if (!item) throw new NotFoundError('Item de estoque não encontrado')
  return item
}

export async function registrarEntrada(
  itemId: string,
  quantidade: number,
  custoUnitario: number,
  origemId?: string,
  criadoPorId?: string
): Promise<IEstoqueItemAgro> {
  const item = await EstoqueItemAgro.findById(itemId)
  if (!item) throw new NotFoundError('Item de estoque não encontrado')
  if (quantidade <= 0) throw new ValidationError('Quantidade deve ser positiva', 'QTD_INVALIDA')
  if (item.natureza === 'nutricional_acabado') {
    throw new ValidationError(
      'Itens Nutricional Acabado só recebem entradas via conclusão de Ordem de Produção',
      'ENTRADA_NAO_PERMITIDA'
    )
  }

  // Weighted average cost
  const totalAtualValue = item.quantidadeAtual * item.custoMedioUnitario
  const novaQuantidade = item.quantidadeAtual + quantidade
  item.custoMedioUnitario = novaQuantidade > 0
    ? (totalAtualValue + quantidade * custoUnitario) / novaQuantidade
    : custoUnitario
  item.quantidadeAtual = novaQuantidade

  await item.save()

  await MovimentacaoEstoqueAgro.create({
    fazenda: item.fazenda,
    item: item._id,
    tipoMovimentacao: 'entrada',
    origem: origemId ? 'compra' : 'compra',
    origemId,
    quantidade,
    custoUnitario,
    custoTotal: quantidade * custoUnitario,
    saldoApos: item.quantidadeAtual,
    criadoPor: criadoPorId,
  })

  return item
}

export async function registrarSaida(
  itemId: string,
  quantidade: number,
  origemId?: string,
  origem: 'manejo' | 'ordem_producao' | 'ajuste_inventario' | 'outro' = 'manejo',
  criadoPorId?: string
): Promise<IEstoqueItemAgro> {
  const item = await EstoqueItemAgro.findById(itemId)
  if (!item) throw new NotFoundError('Item de estoque não encontrado')
  if (quantidade <= 0) throw new ValidationError('Quantidade deve ser positiva', 'QTD_INVALIDA')

  const disponivel = item.quantidadeAtual - item.quantidadeReservada
  if (disponivel < quantidade) {
    throw new ValidationError(
      `Estoque insuficiente: disponível ${disponivel.toFixed(2)}, solicitado ${quantidade}`,
      'ESTOQUE_INSUFICIENTE'
    )
  }

  item.quantidadeAtual -= quantidade
  await item.save()

  await MovimentacaoEstoqueAgro.create({
    fazenda: item.fazenda,
    item: item._id,
    tipoMovimentacao: 'saida',
    origem,
    origemId,
    quantidade,
    custoUnitario: item.custoMedioUnitario,
    custoTotal: quantidade * item.custoMedioUnitario,
    saldoApos: item.quantidadeAtual,
    criadoPor: criadoPorId,
  })

  return item
}

export async function reservarEstoque(
  itemId: string,
  quantidade: number,
  origemId?: string
): Promise<void> {
  const item = await EstoqueItemAgro.findById(itemId)
  if (!item) throw new NotFoundError('Item de estoque não encontrado')

  const disponivel = item.quantidadeAtual - item.quantidadeReservada
  if (disponivel < quantidade) {
    throw new ValidationError(
      `Estoque insuficiente para reserva: disponível ${disponivel.toFixed(2)}`,
      'ESTOQUE_INSUFICIENTE'
    )
  }

  item.quantidadeReservada += quantidade
  await item.save()

  await MovimentacaoEstoqueAgro.create({
    fazenda: item.fazenda,
    item: item._id,
    tipoMovimentacao: 'reserva',
    origem: 'ordem_producao',
    origemId,
    quantidade,
    saldoApos: item.quantidadeAtual,
  })
}

export async function liberarReserva(
  itemId: string,
  quantidade: number,
  origemId?: string
): Promise<void> {
  const item = await EstoqueItemAgro.findById(itemId)
  if (!item) throw new NotFoundError('Item de estoque não encontrado')

  item.quantidadeReservada = Math.max(0, item.quantidadeReservada - quantidade)
  await item.save()

  await MovimentacaoEstoqueAgro.create({
    fazenda: item.fazenda,
    item: item._id,
    tipoMovimentacao: 'liberacao_reserva',
    origem: 'ordem_producao',
    origemId,
    quantidade,
    saldoApos: item.quantidadeAtual,
  })
}

export async function deleteEstoqueItem(itemId: string): Promise<void> {
  const item = await EstoqueItemAgro.findById(itemId)
  if (!item) throw new NotFoundError('Item de estoque não encontrado')
  if (item.quantidadeAtual !== 0) {
    throw new ValidationError(`Não é possível excluir: saldo atual é ${item.quantidadeAtual} ${item.unidade}`)
  }
  await MovimentacaoEstoqueAgro.deleteMany({ item: itemId })
  await item.deleteOne()
}

export async function listMovimentacoes(itemId: string, page = 1, limit = 30) {
  const [data, total] = await Promise.all([
    MovimentacaoEstoqueAgro.find({ item: itemId })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    MovimentacaoEstoqueAgro.countDocuments({ item: itemId }),
  ])
  return { data, total, page, limit }
}
