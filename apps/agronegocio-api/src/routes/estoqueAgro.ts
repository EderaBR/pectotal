import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/estoqueItemAgroService'

const router = Router()
const auth = authenticate('agronegocio')

// GET /estoque-agro  — catalog items
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId: z.string().optional(),
      natureza:  z.string().optional(),
      ativo:     z.string().optional().transform(v => v === undefined ? undefined : v === 'true'),
      search:    z.string().optional(),
      page:      z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:     z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:    z.string().optional(),
      sortOrder: z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listEstoqueItens(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /estoque-agro/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const item = await svc.getEstoqueItemById(req.params.id)
    res.json(item)
  } catch (err) { next(err) }
})

// GET /estoque-agro/:id/movimentacoes
router.get('/:id/movimentacoes', auth, async (req, res, next) => {
  try {
    const page = parseInt(String(req.query.page ?? '1'), 10)
    const limit = parseInt(String(req.query.limit ?? '30'), 10)
    const result = await svc.listMovimentacoes(req.params.id, page, limit)
    res.json(result)
  } catch (err) { next(err) }
})

// POST /estoque-agro  — create catalog item
router.post('/', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazenda:       z.string().min(1),
      nome:          z.string().min(1),
      natureza:      z.enum(['farmacia', 'nutricional', 'nutricional_acabado', 'reproducao', 'outro']),
      unidade:       z.enum(['kg', 'g', 'L', 'mL', 'un', 'dose', 'saco']),
      descricao:     z.string().optional(),
      fabricante:    z.string().optional(),
      codigoInterno: z.string().optional(),
      estoqueMinimo: z.number().nullish(),
      custoEstimado: z.number().min(0).nullish(),
      dataValidade:  z.string().optional().transform(v => v ? new Date(v) : undefined),
      modoDosagem:   z.enum(['total', 'por_animal', 'por_kg']).optional(),
      dosePadrao:    z.number().min(0).nullish(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const item = await svc.createEstoqueItem(parsed.data)
    res.status(201).json(item)
  } catch (err) { next(err) }
})

// POST /estoque-agro/:id/entrada
router.post('/:id/entrada', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      quantidade:    z.number().positive(),
      custoUnitario: z.number().min(0),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const item = await svc.registrarEntrada(
      req.params.id,
      parsed.data.quantidade,
      parsed.data.custoUnitario,
      undefined,
      req.user!.id
    )
    res.json(item)
  } catch (err) { next(err) }
})

// POST /estoque-agro/:id/saida
router.post('/:id/saida', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      quantidade: z.number().positive(),
      origem: z.enum(['manejo', 'ordem_producao', 'ajuste_inventario', 'outro']).optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const item = await svc.registrarSaida(
      req.params.id,
      parsed.data.quantidade,
      undefined,
      parsed.data.origem ?? 'ajuste_inventario',
      req.user!.id
    )
    res.json(item)
  } catch (err) { next(err) }
})

// PATCH /estoque-agro/:id
router.patch('/:id', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      nome:          z.string().optional(),
      natureza:      z.enum(['farmacia', 'nutricional', 'nutricional_acabado', 'reproducao', 'outro']).optional(),
      unidade:       z.enum(['kg', 'g', 'L', 'mL', 'un', 'dose', 'saco']).optional(),
      descricao:     z.string().optional(),
      fabricante:    z.string().optional(),
      codigoInterno: z.string().optional(),
      estoqueMinimo: z.number().nullish(),
      custoEstimado: z.number().min(0).nullish(),
      dataValidade:  z.string().optional().transform(v => v ? new Date(v) : undefined),
      modoDosagem:   z.enum(['total', 'por_animal', 'por_kg']).optional(),
      dosePadrao:    z.number().min(0).nullish(),
      ativo:         z.boolean().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const item = await svc.updateEstoqueItem(req.params.id, parsed.data)
    res.json(item)
  } catch (err) { next(err) }
})

// DELETE /estoque-agro/:id
router.delete('/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    await svc.deleteEstoqueItem(req.params.id)
    res.status(204).end()
  } catch (err) { next(err) }
})

export default router
