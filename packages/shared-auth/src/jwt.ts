import jwt from 'jsonwebtoken'
import {
  BridgeTokenPayload,
  BUAccessTokenPayload,
  ServiceTokenPayload,
  BusinessUnit,
  PerfilBU,
} from '@ederamgmt/shared-types'
import { UnauthorizedError } from './errors'

function env(key: string): string {
  const v = process.env[key]
  if (!v) throw new Error(`${key} env var not set`)
  return v
}

// ─── Bridge Token (core-api emits, BU apis consume) ──────────────────────────

export function signBridgeToken(payload: Omit<BridgeTokenPayload, 'type'>): string {
  return jwt.sign(
    { ...payload, type: 'bridge' },
    env('JWT_BRIDGE_SECRET'),
    { expiresIn: '5m' } as jwt.SignOptions
  )
}

export function verifyBridgeToken(token: string): BridgeTokenPayload {
  try {
    const p = jwt.verify(token, env('JWT_BRIDGE_SECRET')) as BridgeTokenPayload
    if (p.type !== 'bridge') throw new UnauthorizedError('Token type inválido')
    return p
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err
    throw new UnauthorizedError('Bridge token inválido ou expirado')
  }
}

// ─── BU Access Token (each BU api emits) ─────────────────────────────────────

export function signBUAccessToken(payload: Omit<BUAccessTokenPayload, 'type'>): string {
  return jwt.sign(
    { ...payload, type: 'access' },
    env('JWT_ACCESS_SECRET'),
    { expiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m' } as jwt.SignOptions
  )
}

export function verifyBUAccessToken(token: string): BUAccessTokenPayload {
  try {
    const p = jwt.verify(token, env('JWT_ACCESS_SECRET')) as BUAccessTokenPayload
    if (p.type !== 'access') throw new UnauthorizedError('Token type inválido')
    return p
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err
    throw new UnauthorizedError('Access token inválido ou expirado')
  }
}

// ─── Service Token (inter-service calls) ─────────────────────────────────────

export function signServiceToken(service: string): string {
  return jwt.sign(
    { service, type: 'service' } satisfies ServiceTokenPayload,
    env('JWT_SERVICE_SECRET'),
    { expiresIn: '1m' } as jwt.SignOptions
  )
}

export function verifyServiceToken(token: string): ServiceTokenPayload {
  try {
    const p = jwt.verify(token, env('JWT_SERVICE_SECRET')) as ServiceTokenPayload
    if (p.type !== 'service') throw new UnauthorizedError('Token type inválido')
    return p
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err
    throw new UnauthorizedError('Service token inválido ou expirado')
  }
}

// ─── Refresh Token (standard JWT for refresh, used in core-api) ──────────────

export function signRefreshToken(userId: string, jti: string): string {
  const days = parseInt(process.env.JWT_REFRESH_EXPIRES_DAYS ?? '7', 10)
  return jwt.sign(
    { sub: userId, jti, type: 'refresh' },
    env('JWT_REFRESH_SECRET'),
    { expiresIn: `${days}d` } as jwt.SignOptions
  )
}

// Legacy helper: verify access token for BU apps (same secret)
export function decodeAnyToken(token: string): Record<string, unknown> {
  const decoded = jwt.decode(token)
  if (!decoded || typeof decoded !== 'object') {
    throw new UnauthorizedError('Token inválido')
  }
  return decoded as Record<string, unknown>
}
