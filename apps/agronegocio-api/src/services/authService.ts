import bcrypt from 'bcryptjs'
import { User } from '../models/User'
import {
  signAccessToken,
  createRefreshToken,
  consumeRefreshToken,
  deleteRefreshToken,
  deleteAllRefreshTokens,
} from '../lib/jwt'
import { NotFoundError, ValidationError, UnauthorizedError } from '@ederamgmt/shared-auth'

const COOKIE_NAME = 'rtk'
const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
  maxAge: parseInt(process.env.JWT_REFRESH_EXPIRES_DAYS ?? '7', 10) * 86_400_000,
}

export function buildAuthResponse(accessToken: string, user: InstanceType<typeof User>) {
  return {
    accessToken,
    user: {
      id: String(user._id),
      nome: user.nome,
      email: user.email,
      perfil: user.perfil,
      isAdmin: user.isAdmin,
      bu: 'agronegocio' as const,
    },
    navStyle: (user.preferencias as any)?.navStyle ?? 'sidebar',
  }
}

export async function login(email: string, senha: string) {
  const user = await User.findOne({ email: email.toLowerCase().trim() })
    .select('+senhaHash')
    .lean()

  if (!user) throw new UnauthorizedError('Email ou senha incorretos')
  if (!user.ativo) throw new UnauthorizedError('Usuário inativo')

  const valid = await bcrypt.compare(senha, user.senhaHash)
  if (!valid) throw new UnauthorizedError('Email ou senha incorretos')

  const accessToken = signAccessToken({ sub: String(user._id), perfil: user.perfil, nome: user.nome, email: user.email, isAdmin: user.isAdmin })
  const refreshRaw  = await createRefreshToken(String(user._id))

  return { accessToken, refreshRaw, user, cookieOpts: COOKIE_OPTS, cookieName: COOKIE_NAME }
}

export async function refresh(rtkCookie: string | undefined) {
  if (!rtkCookie) throw new UnauthorizedError('Refresh token ausente')

  const userId = await consumeRefreshToken(rtkCookie)
  const user   = await User.findById(userId).lean()
  if (!user || !user.ativo) throw new UnauthorizedError('Usuário não encontrado ou inativo')

  const accessToken = signAccessToken({ sub: String(user._id), perfil: user.perfil, nome: user.nome, email: user.email, isAdmin: user.isAdmin })
  const refreshRaw  = await createRefreshToken(String(user._id))

  return { accessToken, refreshRaw, user, cookieOpts: COOKIE_OPTS, cookieName: COOKIE_NAME }
}

export async function logout(rtkCookie: string | undefined) {
  if (rtkCookie) await deleteRefreshToken(rtkCookie).catch(() => { /* best effort */ })
}

export async function getMe(userId: string) {
  const user = await User.findById(userId).lean()
  if (!user) throw new NotFoundError('Usuário não encontrado')
  return {
    id: String(user._id),
    nome: user.nome,
    email: user.email,
    perfil: user.perfil,
    isAdmin: user.isAdmin,
    bu: 'agronegocio' as const,
    deveAlterarSenha: user.deveAlterarSenha,
    preferencias: user.preferencias ?? {},
  }
}

export async function updatePreferencias(userId: string, data: { navStyle?: 'sidebar' | 'topbar' }) {
  const update: Record<string, unknown> = {}
  if (data.navStyle) update['preferencias.navStyle'] = data.navStyle
  await User.updateOne({ _id: userId }, { $set: update })
}

export async function changePassword(userId: string, senhaAtual: string, novaSenha: string) {
  const user = await User.findById(userId).select('+senhaHash').lean()
  if (!user) throw new NotFoundError('Usuário não encontrado')

  const valid = await bcrypt.compare(senhaAtual, user.senhaHash)
  if (!valid) throw new ValidationError('Senha atual incorreta')

  const senhaHash = await bcrypt.hash(novaSenha, 10)
  await User.updateOne({ _id: userId }, { $set: { senhaHash, deveAlterarSenha: false } })
  await deleteAllRefreshTokens(userId)
}
