import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import { PerfilAgro } from '@ederamgmt/shared-types'
import * as svc from '../services/fazendaService'

const router = Router()
const auth = authenticate('agronegocio')

// GET /fazendas
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      grupoAgro: z.string().optional(),
      ativo:     z.string().optional().transform(v => v === undefined ? undefined : v === 'true'),
      page:      z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:     z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:    z.string().optional(),
      sortOrder: z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listFazendas(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /fazendas/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const fazenda = await svc.getFazendaById(req.params.id)
    res.json(fazenda)
  } catch (err) { next(err) }
})

// POST /fazendas
router.post(
  '/',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        nome:      z.string().min(1).max(100),
        grupoAgro: z.string().min(1),
        areaTotal: z.number().positive().optional(),
        estado:    z.string().length(2).optional(),
        cidade:    z.string().max(100).optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const fazenda = await svc.createFazenda(parsed.data)
      res.status(201).json(fazenda)
    } catch (err) { next(err) }
  }
)

// PATCH /fazendas/:id
router.patch(
  '/:id',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        nome:      z.string().min(1).max(100).optional(),
        areaTotal: z.number().positive().optional(),
        estado:    z.string().length(2).optional(),
        cidade:    z.string().max(100).optional(),
        ativo:     z.boolean().optional(),
        epocasClimaticas: z.object({
          aguas:             z.array(z.number().int().min(1).max(12)).optional(),
          seca:              z.array(z.number().int().min(1).max(12)).optional(),
          transicaoAguaSeca: z.array(z.number().int().min(1).max(12)).optional(),
          transicaoSecaAgua: z.array(z.number().int().min(1).max(12)).optional(),
        }).optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const fazenda = await svc.updateFazenda(req.params.id, parsed.data)
      res.json(fazenda)
    } catch (err) { next(err) }
  }
)

// DELETE /fazendas/:id
router.delete(
  '/:id',
  auth,
  requirePerfil('proprietario'),
  async (req, res, next) => {
    try {
      await svc.deleteFazenda(req.params.id)
      res.status(204).end()
    } catch (err) { next(err) }
  }
)

export default router
