import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/culturaForragemService'

const router = Router()
const auth = authenticate('agronegocio')

const prodEpocaSchema = z.object({
  aguas:             z.number().min(0).optional(),
  seca:              z.number().min(0).optional(),
  transicaoAguaSeca: z.number().min(0).optional(),
  transicaoSecaAgua: z.number().min(0).optional(),
})

const bromatologiaSchema = z.object({
  proteinaBruta:          z.number().min(0),
  ndt:                    z.number().min(0),
  fdn:                    z.number().min(0).optional(),
  fda:                    z.number().min(0).optional(),
  energiaLiquidaLactacao: z.number().min(0).optional(),
})

// GET /culturas-forrageiras
router.get('/', auth, async (req, res, next) => {
  try {
    const all = req.query.all === 'true'
    res.json(await svc.listCulturas(!all))
  } catch (err) { next(err) }
})

// GET /culturas-forrageiras/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    res.json(await svc.getCulturaById(req.params.id))
  } catch (err) { next(err) }
})

// POST /culturas-forrageiras
router.post('/', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const schema = z.object({
      nome:             z.string().min(1),
      tipo:             z.enum(['milho', 'sorgo', 'capim_elefante', 'cana_acucar', 'braquiaria', 'panicum', 'leguminosa', 'outro']),
      produtividadeMV:  prodEpocaSchema,
      produtividadeMS:  prodEpocaSchema,
      densidadeSilagem: z.number().positive(),
      bromatologia:     bromatologiaSchema,
      observacoes:      z.string().optional(),
      fonte:            z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const c = await svc.createCultura(parsed.data as any)
    res.status(201).json(c)
  } catch (err) { next(err) }
})

// PATCH /culturas-forrageiras/:id
router.patch('/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const schema = z.object({
      nome:             z.string().min(1).optional(),
      tipo:             z.enum(['milho', 'sorgo', 'capim_elefante', 'cana_acucar', 'braquiaria', 'panicum', 'leguminosa', 'outro']).optional(),
      produtividadeMV:  prodEpocaSchema.optional(),
      produtividadeMS:  prodEpocaSchema.optional(),
      densidadeSilagem: z.number().positive().optional(),
      bromatologia:     bromatologiaSchema.optional(),
      observacoes:      z.string().optional(),
      fonte:            z.string().optional(),
      ativo:            z.boolean().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    res.json(await svc.updateCultura(req.params.id, parsed.data as any))
  } catch (err) { next(err) }
})

export default router
