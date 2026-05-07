import bcrypt from 'bcryptjs'
import { User } from '../models/User'
import { NotFoundError, ConflictError, ValidationError } from '@ederamgmt/shared-auth'
import type { PerfilAgro } from '../models/User'

export { PerfilAgro }
export const PERFIS_AGRO = ['proprietario', 'gestor', 'operacional', 'tecnico'] as const

const SORT_WHITELIST = ['nome', 'email', 'perfil', 'ativo', 'createdAt']

function toView(u: any) {
  return {
    _id: String(u._id),
    userId: String(u._id),
    nome: u.nome,
    email: u.email,
    perfil: u.perfil,
    ativo: u.ativo,
    isAdmin: u.isAdmin,
    cpfCnpj: u.cpfCnpj,
    tipoPessoa: u.tipoPessoa,
    ddd: u.ddd,
    telefone: u.telefone,
    endereco: u.endereco,
    numero: u.numero,
    complemento: u.complemento,
    bairro: u.bairro,
    cidade: u.cidade,
    uf: u.uf,
    cep: u.cep,
    createdAt: u.createdAt,
  }
}

export async function listBuUsers(filters: {
  search?: string
  ativo?: boolean
  perfil?: string
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
  page?: number
  limit?: number
}) {
  const { search, ativo, perfil, sortBy = 'nome', sortOrder = 'asc', page = 1, limit = 20 } = filters

  const query: Record<string, unknown> = {}
  if (search) query.$or = [
    { nome: { $regex: search, $options: 'i' } },
    { email: { $regex: search, $options: 'i' } },
  ]
  if (ativo !== undefined) query.ativo = ativo
  if (perfil) query.perfil = perfil

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'nome'
  const sortDir = sortOrder === 'desc' ? -1 : 1

  const [users, total] = await Promise.all([
    User.find(query).sort({ [sortField]: sortDir }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(query),
  ])

  return { data: users.map(toView), total, page, limit }
}

export async function getBuUser(userId: string) {
  const user = await User.findById(userId).lean()
  if (!user) throw new NotFoundError('Usuário não encontrado')
  return toView(user)
}

export async function createBuUser(data: {
  nome: string
  email: string
  senha?: string
  perfil: PerfilAgro
  cpfCnpj?: string
  tipoPessoa?: string
  ddd?: string
  telefone?: string
  endereco?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  cep?: string
}) {
  const email = data.email.toLowerCase().trim()

  const existing = await User.findOne({ email }).lean()
  if (existing) throw new ConflictError('E-mail já cadastrado')

  if (!data.senha) throw new ValidationError('Senha obrigatória para novo usuário')
  const senhaHash = await bcrypt.hash(data.senha, 10)

  const created = await User.create({
    nome: data.nome.trim(),
    email,
    senhaHash,
    perfil: data.perfil,
    isAdmin: false,
    ativo: true,
    deveAlterarSenha: false,
    cpfCnpj: data.cpfCnpj || undefined,
    tipoPessoa: data.tipoPessoa || undefined,
    ddd: data.ddd || undefined,
    telefone: data.telefone || undefined,
    endereco: data.endereco || undefined,
    numero: data.numero || undefined,
    complemento: data.complemento || undefined,
    bairro: data.bairro || undefined,
    cidade: data.cidade || undefined,
    uf: data.uf || undefined,
    cep: data.cep || undefined,
  })

  return toView(created)
}

export async function updateBuUser(userId: string, data: {
  nome?: string
  perfil?: PerfilAgro
  ativo?: boolean
  cpfCnpj?: string
  tipoPessoa?: string
  ddd?: string
  telefone?: string
  endereco?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  cep?: string
}) {
  const user = await User.findById(userId)
  if (!user) throw new NotFoundError('Usuário não encontrado')

  const update: Record<string, unknown> = {}
  if (data.nome !== undefined) update.nome = data.nome.trim()
  if (data.perfil !== undefined) update.perfil = data.perfil
  if (data.ativo !== undefined) update.ativo = data.ativo
  if (data.cpfCnpj !== undefined) update.cpfCnpj = data.cpfCnpj || undefined
  if (data.tipoPessoa !== undefined) update.tipoPessoa = data.tipoPessoa || undefined
  if (data.ddd !== undefined) update.ddd = data.ddd || undefined
  if (data.telefone !== undefined) update.telefone = data.telefone || undefined
  if (data.endereco !== undefined) update.endereco = data.endereco || undefined
  if (data.numero !== undefined) update.numero = data.numero || undefined
  if (data.complemento !== undefined) update.complemento = data.complemento || undefined
  if (data.bairro !== undefined) update.bairro = data.bairro || undefined
  if (data.cidade !== undefined) update.cidade = data.cidade || undefined
  if (data.uf !== undefined) update.uf = data.uf || undefined
  if (data.cep !== undefined) update.cep = data.cep || undefined

  await User.updateOne({ _id: userId }, { $set: update })
  return getBuUser(userId)
}

export async function removeBuUser(userId: string) {
  const result = await User.updateOne({ _id: userId }, { $set: { ativo: false } })
  if (result.matchedCount === 0) throw new NotFoundError('Usuário não encontrado')
}
