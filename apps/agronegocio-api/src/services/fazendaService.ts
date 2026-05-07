import { Fazenda, IFazenda } from '../models/Fazenda'
import { GrupoAgro } from '../models/GrupoAgro'
import { ValidationError, NotFoundError } from '@ederamgmt/shared-auth'

export interface CreateFazendaData {
  nome: string
  grupoAgro: string
  areaTotal?: number
  estado?: string
  cidade?: string
}

export interface UpdateFazendaData {
  nome?: string
  areaTotal?: number
  estado?: string
  cidade?: string
  ativo?: boolean
}

export interface ListFazendaFilters {
  grupoAgro?: string
  ativo?: boolean
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['nome', 'areaTotal', 'createdAt']

export async function createFazenda(data: CreateFazendaData): Promise<IFazenda> {
  const grupo = await GrupoAgro.findById(data.grupoAgro).lean()
  if (!grupo) throw new NotFoundError('Grupo Agro não encontrado')
  return Fazenda.create(data)
}

export async function listFazendas(filters: ListFazendaFilters = {}) {
  const { grupoAgro, ativo, page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc' } = filters
  const query: Record<string, unknown> = {}
  if (grupoAgro) query.grupoAgro = grupoAgro
  if (ativo !== undefined) query.ativo = ativo

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'createdAt'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    Fazenda.find(query)
      .populate('grupoAgro', 'nome')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Fazenda.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getFazendaById(id: string) {
  const fazenda = await Fazenda.findById(id)
    .populate('grupoAgro', 'nome')
    .lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')
  return fazenda
}

export async function updateFazenda(id: string, data: UpdateFazendaData) {
  const fazenda = await Fazenda.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  ).populate('grupoAgro', 'nome')
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')
  return fazenda
}

export async function deleteFazenda(id: string): Promise<void> {
  const fazenda = await Fazenda.findById(id)
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  const { Lote } = await import('../models/Lote')
  const lotesCount = await Lote.countDocuments({ fazenda: id })
  if (lotesCount > 0) {
    throw new ValidationError(
      `Não é possível excluir: fazenda possui ${lotesCount} lote(s) vinculado(s)`,
      'FAZENDA_HAS_LOTES'
    )
  }

  await fazenda.deleteOne()
}
