import { Router, Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/buUserService'

const router = Router()
const auth = authenticate('agronegocio')
const adminOnly = requirePerfil('proprietario', 'gestor')

const UF_VALUES = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'] as const

const perfilSchema = z.enum(['proprietario', 'gestor', 'operacional', 'tecnico'])

// GET /users
router.get('/', auth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = z.object({
      search:    z.string().optional(),
      ativo:     z.enum(['true', 'false']).transform(v => v === 'true').optional(),
      perfil:    z.string().optional(),
      sortBy:    z.string().optional(),
      sortOrder: z.enum(['asc', 'desc']).optional(),
      page:      z.string().transform(Number).optional(),
      limit:     z.string().transform(Number).optional(),
    }).parse(req.query)
    res.json(await svc.listBuUsers(q as any))
  } catch (err) {
    if (err instanceof z.ZodError) return next(new ValidationError(err.errors[0].message))
    next(err)
  }
})

// GET /users/:userId
router.get('/:userId', auth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.json(await svc.getBuUser(req.params.userId))
  } catch (err) { next(err) }
})

// POST /users  — create new user or enroll existing user in this BU
router.post('/', auth, adminOnly, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = z.object({
      nome:        z.string().min(2),
      email:       z.string().email(),
      senha:       z.string().min(6).optional(),
      perfil:      perfilSchema,
      cpfCnpj:     z.string().optional(),
      tipoPessoa:  z.enum(['FISICA', 'JURIDICA']).optional(),
      ddd:         z.string().max(2).optional(),
      telefone:    z.string().max(9).optional(),
      endereco:    z.string().max(100).optional(),
      numero:      z.string().max(10).optional(),
      complemento: z.string().max(30).optional(),
      bairro:      z.string().max(60).optional(),
      cidade:      z.string().max(60).optional(),
      uf:          z.enum(UF_VALUES).optional(),
      cep:         z.string().max(8).optional(),
    }).parse(req.body)
    res.status(201).json(await svc.createBuUser(body as any))
  } catch (err) {
    if (err instanceof z.ZodError) return next(new ValidationError(err.errors[0].message))
    next(err)
  }
})

// PATCH /users/:userId
router.patch('/:userId', auth, adminOnly, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = z.object({
      nome:        z.string().min(2).optional(),
      perfil:      perfilSchema.optional(),
      ativo:       z.boolean().optional(),
      cpfCnpj:     z.string().optional(),
      tipoPessoa:  z.enum(['FISICA', 'JURIDICA']).optional(),
      ddd:         z.string().max(2).optional(),
      telefone:    z.string().max(9).optional(),
      endereco:    z.string().max(100).optional(),
      numero:      z.string().max(10).optional(),
      complemento: z.string().max(30).optional(),
      bairro:      z.string().max(60).optional(),
      cidade:      z.string().max(60).optional(),
      uf:          z.enum(UF_VALUES).optional(),
      cep:         z.string().max(8).optional(),
    }).parse(req.body)
    res.json(await svc.updateBuUser(req.params.userId, body as any))
  } catch (err) {
    if (err instanceof z.ZodError) return next(new ValidationError(err.errors[0].message))
    next(err)
  }
})

// DELETE /users/:userId  — remove from this BU
router.delete('/:userId', auth, requirePerfil('proprietario'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    await svc.removeBuUser(req.params.userId)
    res.status(204).end()
  } catch (err) { next(err) }
})

export default router
