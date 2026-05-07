import { EstoqueAgro, IEstoqueAgro } from '../models/EstoqueAgro'
import { Fazenda } from '../models/Fazenda'
import { NotFoundError } from '@ederamgmt/shared-auth'

export interface CreateEstoqueAgroData {
  fazenda: string
  natureza: 'farmacia' | 'nutricional' | 'reproducao'
  dataMovimentacao: Date
  tipoMovimentacao: 'entrada' | 'saida'
  nomeItem: string
  tipo?: string
  quantidade: number
  precoUnitario?: number
  precoTotal?: number
  descricao?: string
  localFisico?: string
}

export interface UpdateEstoqueAgroData {
  natureza?: 'farmacia' | 'nutricional' | 'reproducao'
  dataMovimentacao?: Date
  tipoMovimentacao?: 'entrada' | 'saida'
  nomeItem?: string
  tipo?: string
  quantidade?: number
  precoUnitario?: number
  precoTotal?: number
  descricao?: string
  localFisico?: string
}

export interface ListEstoqueAgroFilters {
  fazendaId?: string
  natureza?: string
  tipoMovimentacao?: string
  dataInicio?: string
  dataFim?: string
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['dataMovimentacao', 'nomeItem', 'natureza', 'quantidade', 'createdAt']

export async function createEstoqueAgro(data: CreateEstoqueAgroData): Promise<IEstoqueAgro> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')
  return EstoqueAgro.create(data)
}

export async function listEstoqueAgro(filters: ListEstoqueAgroFilters = {}) {
  const {
    fazendaId,
    natureza,
    tipoMovimentacao,
    dataInicio,
    dataFim,
    page = 1,
    limit = 20,
    sortBy = 'dataMovimentacao',
    sortOrder = 'desc',
  } = filters

  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (natureza) query.natureza = natureza
  if (tipoMovimentacao) query.tipoMovimentacao = tipoMovimentacao
  if (dataInicio || dataFim) {
    const dateFilter: Record<string, Date> = {}
    if (dataInicio) dateFilter.$gte = new Date(dataInicio)
    if (dataFim) dateFilter.$lte = new Date(dataFim)
    query.dataMovimentacao = dateFilter
  }

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'dataMovimentacao'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    EstoqueAgro.find(query)
      .populate('fazenda', 'nome')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    EstoqueAgro.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getEstoqueAgroById(id: string) {
  const item = await EstoqueAgro.findById(id)
    .populate('fazenda', 'nome')
    .lean()
  if (!item) throw new NotFoundError('Item de estoque não encontrado')
  return item
}

export async function updateEstoqueAgro(id: string, data: UpdateEstoqueAgroData) {
  const item = await EstoqueAgro.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  ).populate('fazenda', 'nome')
  if (!item) throw new NotFoundError('Item de estoque não encontrado')
  return item
}

export async function deleteEstoqueAgro(id: string): Promise<void> {
  const item = await EstoqueAgro.findById(id)
  if (!item) throw new NotFoundError('Item de estoque não encontrado')
  await item.deleteOne()
}
