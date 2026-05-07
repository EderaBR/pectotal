import { AreaAgro, IAreaAgro } from '../models/AreaAgro'
import { Fazenda } from '../models/Fazenda'
import { NotFoundError } from '@ederamgmt/shared-auth'

export interface CreateAreaAgroData {
  nome: string
  fazenda: string
  tipo: 'pastagem' | 'pastagem_rotacionada' | 'capineira' | 'ARL' | 'APP' | 'confinamento' | 'semi-confinamento'
  caracteristicasFisicas?: {
    tamanho?: number
    lotacaoMaxima?: number
    tipoForrageira?: string
  }
  pastejoRotacionado?: {
    alturaEntrada?: number
    alturaSaida?: number
  }
  observacoes?: string
}

export interface UpdateAreaAgroData {
  nome?: string
  tipo?: 'pastagem' | 'pastagem_rotacionada' | 'capineira' | 'ARL' | 'APP' | 'confinamento' | 'semi-confinamento'
  caracteristicasFisicas?: {
    tamanho?: number
    lotacaoMaxima?: number
    tipoForrageira?: string
  }
  pastejoRotacionado?: {
    alturaEntrada?: number
    alturaSaida?: number
  }
  observacoes?: string
  ativo?: boolean
}

export interface ListAreaAgroFilters {
  fazendaId?: string
  ativo?: boolean
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['nome', 'tipo', 'createdAt']

export async function createAreaAgro(data: CreateAreaAgroData): Promise<IAreaAgro> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')
  return AreaAgro.create(data)
}

export async function listAreasAgro(filters: ListAreaAgroFilters = {}) {
  const { fazendaId, ativo, page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc' } = filters
  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (ativo !== undefined) query.ativo = ativo

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'createdAt'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    AreaAgro.find(query)
      .populate('fazenda', 'nome')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AreaAgro.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getAreaAgroById(id: string) {
  const area = await AreaAgro.findById(id)
    .populate('fazenda', 'nome')
    .lean()
  if (!area) throw new NotFoundError('Área não encontrada')
  return area
}

export async function updateAreaAgro(id: string, data: UpdateAreaAgroData) {
  const area = await AreaAgro.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  ).populate('fazenda', 'nome')
  if (!area) throw new NotFoundError('Área não encontrada')
  return area
}

export async function deleteAreaAgro(id: string): Promise<void> {
  const area = await AreaAgro.findById(id)
  if (!area) throw new NotFoundError('Área não encontrada')
  await area.deleteOne()
}
