import { CulturaForrageira, ICulturaForrageira } from '../models/CulturaForrageira'
import { NotFoundError } from '@ederamgmt/shared-auth'

export async function listCulturas(apenasAtivas = true) {
  const query = apenasAtivas ? { ativo: true } : {}
  return CulturaForrageira.find(query).sort({ nome: 1 }).lean()
}

export async function getCulturaById(id: string) {
  const c = await CulturaForrageira.findById(id).lean()
  if (!c) throw new NotFoundError('Cultura forrageira não encontrada')
  return c
}

export async function createCultura(data: Partial<ICulturaForrageira>) {
  return CulturaForrageira.create(data)
}

export async function updateCultura(id: string, data: Partial<ICulturaForrageira>) {
  const c = await CulturaForrageira.findByIdAndUpdate(id, { $set: data }, { new: true, runValidators: true })
  if (!c) throw new NotFoundError('Cultura forrageira não encontrada')
  return c
}
