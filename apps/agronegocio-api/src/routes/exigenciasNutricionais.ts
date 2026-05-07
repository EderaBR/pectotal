import { Router } from 'express'
import { z } from 'zod'
import { authenticate, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/exigenciaNutricionalService'

const router = Router()
const auth = authenticate('agronegocio')

// GET /dimensoes — distinct values for dropdowns
router.get('/dimensoes', auth, async (_req, res, next) => {
  try {
    const result = await svc.getDimensoes()
    res.json(result)
  } catch (err) { next(err) }
})

// GET /consulta — single row lookup
router.get('/consulta', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      sistemaProducao: z.string(),
      grupoGenetico:   z.string(),
      classeSexual:    z.string(),
      pesoCorpKg:      z.string().transform(v => parseFloat(v)),
      gmd:             z.string().transform(v => parseFloat(v)),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const { sistemaProducao, grupoGenetico, classeSexual, pesoCorpKg, gmd } = parsed.data
    const result = await svc.consultarExigencia(sistemaProducao, grupoGenetico, classeSexual, pesoCorpKg, gmd)
    res.json(result ?? null)
  } catch (err) { next(err) }
})

// GET / — list by combination
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      sistemaProducao: z.string().optional(),
      grupoGenetico:   z.string().optional(),
      classeSexual:    z.string().optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listExigencias(parsed.data)
    res.json(result)
  } catch (err) { next(err) }
})

export default router
