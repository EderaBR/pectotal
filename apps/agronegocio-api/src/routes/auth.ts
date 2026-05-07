import { Router, Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { authenticate, ValidationError, UnauthorizedError } from '@ederamgmt/shared-auth'
import * as authService from '../services/authService'

const router = Router()

// POST /auth/login
router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, senha } = z.object({
      email: z.string().trim().email('E-mail inválido'),
      senha: z.string().min(1, 'Senha obrigatória'),
    }).parse(req.body)

    const { accessToken, refreshRaw, user, cookieOpts, cookieName } = await authService.login(email, senha)

    res.cookie(cookieName, refreshRaw, cookieOpts)
    res.json(authService.buildAuthResponse(accessToken, user as any))
  } catch (err) {
    if (err instanceof z.ZodError) return next(new ValidationError(err.errors[0].message))
    next(err)
  }
})

// POST /auth/refresh  — uses rtk httpOnly cookie
router.post('/refresh', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rtk = req.cookies?.rtk as string | undefined
    const { accessToken, refreshRaw, user, cookieOpts, cookieName } = await authService.refresh(rtk)

    res.cookie(cookieName, refreshRaw, cookieOpts)
    res.json(authService.buildAuthResponse(accessToken, user as any))
  } catch (err) {
    res.clearCookie('rtk', { httpOnly: true, sameSite: 'strict', path: '/' })
    next(new UnauthorizedError('Sessão expirada'))
  }
})

// POST /auth/logout
router.post('/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rtk = req.cookies?.rtk as string | undefined
    await authService.logout(rtk)
    res.clearCookie('rtk', { httpOnly: true, sameSite: 'strict', path: '/' })
    res.status(204).end()
  } catch (err) {
    next(err)
  }
})

// GET /auth/me
router.get('/me', authenticate('agronegocio'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await authService.getMe(req.user!.id))
  } catch (err) { next(err) }
})

// PATCH /auth/me/preferencias
router.patch('/me/preferencias', authenticate('agronegocio'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = z.object({
      navStyle: z.enum(['sidebar', 'topbar']).optional(),
    }).parse(req.body)
    await authService.updatePreferencias(req.user!.id, data)
    res.status(204).end()
  } catch (err) {
    if (err instanceof z.ZodError) return next(new ValidationError(err.errors[0].message))
    next(err)
  }
})

// POST /auth/change-password
router.post('/change-password', authenticate('agronegocio'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { senhaAtual, novaSenha } = z.object({
      senhaAtual: z.string().min(1),
      novaSenha:  z.string().min(6),
    }).parse(req.body)
    await authService.changePassword(req.user!.id, senhaAtual, novaSenha)
    res.status(204).end()
  } catch (err) {
    if (err instanceof z.ZodError) return next(new ValidationError(err.errors[0].message))
    next(err)
  }
})

export default router
