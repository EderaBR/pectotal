import { GrupoAgro, IGrupoAgro } from '../models/GrupoAgro'
import { Fazenda } from '../models/Fazenda'
import { ValidationError, NotFoundError } from '@ederamgmt/shared-auth'

export interface CreateGrupoAgroData {
  nome: string
  proprietario: string
}

export interface UpdateGrupoAgroData {
  nome?: string
  ativo?: boolean
}

export interface ListGrupoAgroFilters {
  proprietario?: string
  ativo?: boolean
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['nome', 'createdAt']

export async function createGrupoAgro(data: CreateGrupoAgroData): Promise<IGrupoAgro> {
  return GrupoAgro.create(data)
}

export async function listGruposAgro(filters: ListGrupoAgroFilters = {}) {
  const { proprietario, ativo, page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc' } = filters
  const query: Record<string, unknown> = {}
  if (proprietario) query.proprietario = proprietario
  if (ativo !== undefined) query.ativo = ativo

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'createdAt'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    GrupoAgro.find(query)
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    GrupoAgro.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getGrupoAgroById(id: string) {
  const grupo = await GrupoAgro.findById(id).lean()
  if (!grupo) throw new NotFoundError('Grupo Agro não encontrado')
  return grupo
}

export async function updateGrupoAgro(id: string, data: UpdateGrupoAgroData) {
  const grupo = await GrupoAgro.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  )
  if (!grupo) throw new NotFoundError('Grupo Agro não encontrado')
  return grupo
}

export async function deleteGrupoAgro(id: string): Promise<void> {
  const grupo = await GrupoAgro.findById(id)
  if (!grupo) throw new NotFoundError('Grupo Agro não encontrado')

  const fazendasCount = await Fazenda.countDocuments({ grupoAgro: id })
  if (fazendasCount > 0) {
    throw new ValidationError(
      `Não é possível excluir: grupo possui ${fazendasCount} fazenda(s) vinculada(s)`,
      'GRUPO_HAS_FAZENDAS'
    )
  }

  await grupo.deleteOne()
}
