import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import { PerfilAgro } from '@ederamgmt/shared-types'
import * as svc from '../services/grupoAgroService'

const router = Router()
const auth = authenticate('agronegocio')

// GET /grupos-agro
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      proprietario: z.string().optional(),
      ativo:        z.string().optional().transform(v => v === undefined ? undefined : v === 'true'),
      page:         z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:        z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:       z.string().optional(),
      sortOrder:    z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listGruposAgro(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /grupos-agro/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const grupo = await svc.getGrupoAgroById(req.params.id)
    res.json(grupo)
  } catch (err) { next(err) }
})

// POST /grupos-agro
router.post(
  '/',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        nome:         z.string().min(1).max(100),
        proprietario: z.string().min(1),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const grupo = await svc.createGrupoAgro(parsed.data)
      res.status(201).json(grupo)
    } catch (err) { next(err) }
  }
)

// PATCH /grupos-agro/:id
router.patch(
  '/:id',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        nome:  z.string().min(1).max(100).optional(),
        ativo: z.boolean().optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const grupo = await svc.updateGrupoAgro(req.params.id, parsed.data)
      res.json(grupo)
    } catch (err) { next(err) }
  }
)

// DELETE /grupos-agro/:id
router.delete(
  '/:id',
  auth,
  requirePerfil('proprietario'),
  async (req, res, next) => {
    try {
      await svc.deleteGrupoAgro(req.params.id)
      res.status(204).end()
    } catch (err) { next(err) }
  }
)

export default router
