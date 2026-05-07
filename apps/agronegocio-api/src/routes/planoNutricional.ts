import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/planoNutricionalService'

const router = Router()
const auth = authenticate('agronegocio')

const FaseSchema = z.object({
  nome:                   z.string().min(1),
  ordem:                  z.number().int().min(1),
  dataInicio:             z.string().min(1),
  dataFim:                z.string().min(1),
  formulacaoId:           z.string().min(1),
  numeroCabecasProjetado: z.number().int().positive(),
  pesoMedioInicialKg:     z.number().positive().optional(),
})

// GET /planos-nutricionais
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId: z.string().optional(),
      loteId:    z.string().optional(),
      status:    z.string().optional(),
      page:      z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:     z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    res.json(await svc.listPlanos(parsed.data as any))
  } catch (err) { next(err) }
})

// GET /planos-nutricionais/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    res.json(await svc.getPlanoById(req.params.id))
  } catch (err) { next(err) }
})

// POST /planos-nutricionais
router.post('/', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazenda:   z.string().min(1),
      lote:      z.string().min(1),
      nome:      z.string().min(1),
      descricao: z.string().optional(),
      fases:     z.array(FaseSchema).min(1),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const plano = await svc.createPlano({ ...parsed.data, criadoPor: req.user!.id })
    res.status(201).json(plano)
  } catch (err) { next(err) }
})

// PATCH /planos-nutricionais/:id
router.patch('/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const schema = z.object({
      nome:      z.string().optional(),
      descricao: z.string().optional(),
      fases:     z.array(FaseSchema).min(1).optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    res.json(await svc.updatePlano(req.params.id, parsed.data as any))
  } catch (err) { next(err) }
})

// POST /planos-nutricionais/:id/simular
router.post('/:id/simular', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    res.json(await svc.simularPlano(req.params.id))
  } catch (err) { next(err) }
})

// POST /planos-nutricionais/:id/aprovar
router.post('/:id/aprovar', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    res.json(await svc.aprovarPlano(req.params.id))
  } catch (err) { next(err) }
})

// POST /planos-nutricionais/:id/ativar
router.post('/:id/ativar', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    res.json(await svc.ativarPlano(req.params.id, req.user!.id, req.user!.perfil))
  } catch (err) { next(err) }
})

// POST /planos-nutricionais/:id/cancelar
router.post('/:id/cancelar', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    res.json(await svc.cancelarPlano(req.params.id))
  } catch (err) { next(err) }
})

// GET /planos-nutricionais/:id/consumo
router.get('/:id/consumo', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      dataInicio:  z.string().min(1),
      dataFim:     z.string().min(1),
      agruparPor:  z.enum(['semana', 'mes']).default('mes'),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    res.json(await svc.getConsumoHistorico({
      planoId: req.params.id,
      dataInicio: new Date(parsed.data.dataInicio),
      dataFim: new Date(parsed.data.dataFim),
      agruparPor: parsed.data.agruparPor,
    }))
  } catch (err) { next(err) }
})

export default router
