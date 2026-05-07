import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import { PerfilAgro } from '@ederamgmt/shared-types'
import * as svc from '../services/areaAgroService'

const router = Router()
const auth = authenticate('agronegocio')

const CaracteristicasSchema = z.object({
  tamanho:       z.number().positive().optional(),
  lotacaoMaxima: z.number().positive().optional(),
  tipoForrageira: z.string().optional(),
}).optional()

const PastejoSchema = z.object({
  alturaEntrada: z.number().positive().optional(),
  alturaSaida:   z.number().positive().optional(),
}).optional()

// GET /areas-agro
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId: z.string().optional(),
      ativo:     z.string().optional().transform(v => v === undefined ? undefined : v === 'true'),
      page:      z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:     z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:    z.string().optional(),
      sortOrder: z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listAreasAgro(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /areas-agro/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const area = await svc.getAreaAgroById(req.params.id)
    res.json(area)
  } catch (err) { next(err) }
})

// POST /areas-agro
router.post(
  '/',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        nome:                   z.string().min(1).max(100),
        fazenda:                z.string().min(1),
        tipo: z.enum(['pastagem', 'pastagem_rotacionada', 'capineira', 'ARL', 'APP', 'confinamento', 'semi-confinamento']),
        caracteristicasFisicas: CaracteristicasSchema,
        pastejoRotacionado:     PastejoSchema,
        capacidadeUA:           z.number().positive().optional(),
        observacoes:            z.string().optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const area = await svc.createAreaAgro(parsed.data)
      res.status(201).json(area)
    } catch (err) { next(err) }
  }
)

// PATCH /areas-agro/:id
router.patch(
  '/:id',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        nome:                   z.string().min(1).max(100).optional(),
        tipo: z.enum(['pastagem', 'pastagem_rotacionada', 'capineira', 'ARL', 'APP', 'confinamento', 'semi-confinamento']).optional(),
        caracteristicasFisicas: CaracteristicasSchema,
        pastejoRotacionado:     PastejoSchema,
        capacidadeUA:           z.number().positive().optional(),
        observacoes:            z.string().optional(),
        ativo:                  z.boolean().optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const area = await svc.updateAreaAgro(req.params.id, parsed.data)
      res.json(area)
    } catch (err) { next(err) }
  }
)

// DELETE /areas-agro/:id
router.delete(
  '/:id',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      await svc.deleteAreaAgro(req.params.id)
      res.status(204).end()
    } catch (err) { next(err) }
  }
)

export default router
