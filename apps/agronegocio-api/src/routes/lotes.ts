import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/loteService'

const router = Router()
const auth = authenticate('agronegocio')

const FaseEnum = z.enum(['cria', 'recria', 'engorda', 'terminacao', 'reproducao'])
const CategoriaEnum = z.enum(['bezerro', 'bezerra', 'garrote', 'novilho', 'novilha', 'touro', 'vaca', 'boi'])

// GET /lotes
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId: z.string().optional(),
      fase:      z.string().optional(),
      status:    z.string().optional(),
      ativo:     z.string().optional().transform(v => v === undefined ? undefined : v === 'true'),
      page:      z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:     z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:    z.string().optional(),
      sortOrder: z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listLotes(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /lotes/:id/pesagens-agregadas  ← before /:id
router.get('/:id/pesagens-agregadas', auth, async (req, res, next) => {
  try {
    const result = await svc.getPesagensAgregadas(req.params.id)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /lotes/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const lote = await svc.getLoteById(req.params.id)
    res.json(lote)
  } catch (err) { next(err) }
})

// POST /lotes
router.post('/', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      nome:              z.string().min(1).max(100),
      fazenda:           z.string().min(1),
      area:              z.string().optional(),
      // Não exigidos — derivados automaticamente dos animais atribuídos ao
      // lote (ver loteService.recalcularClassificacaoLote)
      fase:              FaseEnum.optional(),
      categoria:         CategoriaEnum.optional(),
      dataEntrada:       z.string().transform(s => new Date(s)),
      quantidadeEntrada: z.number().int().min(0).optional(),
      pesoEntradaTotalKg: z.number().min(0).optional(),
      observacao:        z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const lote = await svc.createLote({ ...parsed.data, criadoPor: req.user!.id })
    res.status(201).json(lote)
  } catch (err) { next(err) }
})

// PATCH /lotes/:id
router.patch('/:id', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      nome:              z.string().min(1).max(100).optional(),
      area:              z.string().nullable().optional(),
      fase:              FaseEnum.optional(),
      categoria:         CategoriaEnum.optional(),
      status:            z.enum(['ativo', 'finalizado', 'abatido', 'vendido']).optional(),
      pesoAtualTotalKg:  z.number().min(0).optional(),
      observacao:        z.string().optional(),
      ativo:             z.boolean().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const lote = await svc.updateLote(req.params.id, parsed.data)
    res.json(lote)
  } catch (err) { next(err) }
})

// POST /lotes/:id/mover-area
router.post('/:id/mover-area', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      areaId:    z.string().nullable(),
      piqueteId: z.string().nullable().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const lote = await svc.movimentarArea(req.params.id, parsed.data.areaId, parsed.data.piqueteId ?? null)
    res.json(lote)
  } catch (err) { next(err) }
})

// DELETE /lotes/:id
router.delete('/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    await svc.deleteLote(req.params.id)
    res.status(204).end()
  } catch (err) { next(err) }
})

export default router
