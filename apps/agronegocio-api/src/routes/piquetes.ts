import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import { PerfilAgro } from '@ederamgmt/shared-types'
import * as svc from '../services/piqueteService'

const router = Router()
const auth = authenticate('agronegocio')

// GET /piquetes
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      areaId:    z.string().optional(),
      fazendaId: z.string().optional(),
      ativo:     z.string().optional().transform(v => v === undefined ? undefined : v === 'true'),
      page:      z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:     z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:    z.string().optional(),
      sortOrder: z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listPiquetes(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /piquetes/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const piquete = await svc.getPiqueteById(req.params.id)
    res.json(piquete)
  } catch (err) { next(err) }
})

// POST /piquetes
router.post(
  '/',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        nome:       z.string().min(1).max(100),
        area:       z.string().min(1),
        tamanho:    z.number().positive().optional(),
        observacao: z.string().optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const piquete = await svc.createPiquete(parsed.data)
      res.status(201).json(piquete)
    } catch (err) { next(err) }
  }
)

// PATCH /piquetes/:id
router.patch(
  '/:id',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        nome:       z.string().min(1).max(100).optional(),
        area:       z.string().optional(),
        tamanho:    z.number().positive().optional(),
        observacao: z.string().optional(),
        ativo:      z.boolean().optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const piquete = await svc.updatePiquete(req.params.id, parsed.data)
      res.json(piquete)
    } catch (err) { next(err) }
  }
)

// DELETE /piquetes/:id
router.delete(
  '/:id',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      await svc.deletePiquete(req.params.id)
      res.status(204).end()
    } catch (err) { next(err) }
  }
)

export default router
