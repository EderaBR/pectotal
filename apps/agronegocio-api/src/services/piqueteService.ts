import { Piquete, IPiquete } from '../models/Piquete'
import { AreaAgro } from '../models/AreaAgro'
import { NotFoundError } from '@ederamgmt/shared-auth'

export interface CreatePiqueteData {
  nome: string
  area: string
  tamanho?: number
  observacao?: string
}

export interface UpdatePiqueteData {
  nome?: string
  area?: string
  tamanho?: number
  observacao?: string
  ativo?: boolean
}

export interface ListPiqueteFilters {
  areaId?: string
  fazendaId?: string
  ativo?: boolean
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['nome', 'tamanho', 'createdAt']

export async function createPiquete(data: CreatePiqueteData): Promise<IPiquete> {
  const area = await AreaAgro.findById(data.area).lean()
  if (!area) throw new NotFoundError('Área não encontrada')

  // Denormalize fazenda from area
  const piqueteData = {
    ...data,
    fazenda: area.fazenda,
  }

  return Piquete.create(piqueteData)
}

export async function listPiquetes(filters: ListPiqueteFilters = {}) {
  const { areaId, fazendaId, ativo, page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc' } = filters
  const query: Record<string, unknown> = {}
  if (areaId) query.area = areaId
  if (fazendaId) query.fazenda = fazendaId
  if (ativo !== undefined) query.ativo = ativo

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'createdAt'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    Piquete.find(query)
      .populate('area', 'nome')
      .populate('fazenda', 'nome')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Piquete.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getPiqueteById(id: string) {
  const piquete = await Piquete.findById(id)
    .populate('area', 'nome')
    .populate('fazenda', 'nome')
    .lean()
  if (!piquete) throw new NotFoundError('Piquete não encontrado')
  return piquete
}

export async function updatePiquete(id: string, data: UpdatePiqueteData) {
  if (data.area) {
    const area = await AreaAgro.findById(data.area).lean()
    if (!area) throw new NotFoundError('Área não encontrada')
    // Update denormalized fazenda when area changes
    ;(data as Record<string, unknown>).fazenda = area.fazenda
  }

  const piquete = await Piquete.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  )
    .populate('area', 'nome')
    .populate('fazenda', 'nome')
  if (!piquete) throw new NotFoundError('Piquete não encontrado')
  return piquete
}

export async function deletePiquete(id: string): Promise<void> {
  const piquete = await Piquete.findById(id)
  if (!piquete) throw new NotFoundError('Piquete não encontrado')
  await piquete.deleteOne()
}
