import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { RefreshToken } from '../models/RefreshToken'
import type { PerfilAgro } from '../models/User'

const ACCESS_SECRET  = process.env.JWT_ACCESS_SECRET  ?? 'change_me_access'
const REFRESH_DAYS   = parseInt(process.env.JWT_REFRESH_EXPIRES_DAYS ?? '7', 10)
const ACCESS_EXPIRES = process.env.JWT_ACCESS_EXPIRES_IN ?? '15m'

export interface AccessTokenPayload {
  sub: string
  bu: 'agronegocio'
  perfil: PerfilAgro
  nome: string
  email: string
  isAdmin: boolean
  type: 'access'
}

export function signAccessToken(payload: Omit<AccessTokenPayload, 'type' | 'bu'>): string {
  return jwt.sign(
    { ...payload, bu: 'agronegocio', type: 'access' },
    ACCESS_SECRET,
    { expiresIn: ACCESS_EXPIRES } as jwt.SignOptions
  )
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const p = jwt.verify(token, ACCESS_SECRET) as any
  if (p.type !== 'access') throw new Error('Invalid token type')
  return p as AccessTokenPayload
}

export async function createRefreshToken(userId: string): Promise<string> {
  const jti    = crypto.randomUUID()
  const secret = crypto.randomBytes(40).toString('hex')
  const hash   = await bcrypt.hash(secret, 10)
  const expiresAt = new Date(Date.now() + REFRESH_DAYS * 86_400_000)

  await RefreshToken.create({ userId, jti, tokenHash: hash, expiresAt })
  return `${jti}.${secret}`
}

export async function consumeRefreshToken(raw: string): Promise<string> {
  const dotIdx = raw.indexOf('.')
  if (dotIdx === -1) throw new Error('Malformed refresh token')
  const jti    = raw.slice(0, dotIdx)
  const secret = raw.slice(dotIdx + 1)

  const record = await RefreshToken.findOne({ jti })
  if (!record) throw new Error('Refresh token not found or already used')
  if (record.expiresAt < new Date()) {
    await record.deleteOne()
    throw new Error('Refresh token expired')
  }

  const valid = await bcrypt.compare(secret, record.tokenHash)
  if (!valid) throw new Error('Refresh token invalid')

  await record.deleteOne()
  return String(record.userId)
}

export async function deleteRefreshToken(raw: string): Promise<void> {
  const dotIdx = raw.indexOf('.')
  if (dotIdx === -1) return
  const jti = raw.slice(0, dotIdx)
  await RefreshToken.deleteOne({ jti })
}

export async function deleteAllRefreshTokens(userId: string): Promise<void> {
  await RefreshToken.deleteMany({ userId })
}
