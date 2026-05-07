import { Request, Response, NextFunction } from 'express'
import { verifyBUAccessToken, verifyServiceToken } from './jwt'
import { UnauthorizedError, ForbiddenError } from './errors'
import { AuthenticatedUser, BusinessUnit, PerfilBU } from '@ederamgmt/shared-types'

// Augment Express Request
declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser
      service?: string
    }
  }
}

/**
 * Validates BU access token from Authorization: Bearer <token>.
 * Populates req.user with the authenticated user context.
 */
export function authenticate(bu: BusinessUnit) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization
    if (!header?.startsWith('Bearer ')) {
      return next(new UnauthorizedError('Token de autenticação não fornecido'))
    }
    const token = header.slice(7)
    try {
      const payload = verifyBUAccessToken(token)
      // Admins can access any BU; regular users must match
      if (!payload.isAdmin && payload.bu !== bu) {
        return next(new ForbiddenError(`Token não é válido para a BU ${bu}`))
      }
      req.user = {
        id: payload.sub,
        bu: payload.bu,
        perfil: payload.perfil,
        nome: payload.nome,
        email: payload.email,
        isAdmin: payload.isAdmin,
      }
      next()
    } catch (err) {
      next(err)
    }
  }
}

/**
 * Validates an inter-service token (JWT_SERVICE_SECRET).
 * Used on endpoints that are called internally by other APIs.
 */
export function authenticateService(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Service token não fornecido'))
  }
  const token = header.slice(7)
  try {
    const payload = verifyServiceToken(token)
    req.service = payload.service
    next()
  } catch (err) {
    next(err)
  }
}

/**
 * Requires req.user to have one of the given perfis (or isAdmin).
 */
export function requirePerfil(...perfis: PerfilBU[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const user = req.user
    if (!user) return next(new UnauthorizedError())
    if (user.isAdmin) return next()
    if (!perfis.includes(user.perfil)) {
      return next(new ForbiddenError('Perfil sem permissão para esta operação'))
    }
    next()
  }
}

/**
 * Requires isAdmin = true on the token.
 */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user?.isAdmin) {
    return next(new ForbiddenError('Operação restrita a administradores'))
  }
  next()
}
