import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/fabricaService'

const router = Router()
const auth = authenticate('agronegocio')

// ─── Formulações ─────────────────────────────────────────────────────────────

// GET /fabrica/formulacoes?fazendaId=
router.get('/formulacoes', auth, async (req, res, next) => {
  try {
    const { fazendaId, ativo } = req.query
    if (!fazendaId) return next(new ValidationError('fazendaId é obrigatório'))
    const formulacoes = await svc.listFormulacoes(String(fazendaId), ativo !== 'false')
    res.json(formulacoes)
  } catch (err) { next(err) }
})

// GET /fabrica/formulacoes/:id
router.get('/formulacoes/:id', auth, async (req, res, next) => {
  try {
    const f = await svc.getFormulacaoById(req.params.id)
    res.json(f)
  } catch (err) { next(err) }
})

// POST /fabrica/formulacoes
router.post('/formulacoes', auth, requirePerfil('proprietario', 'gestor', 'tecnico'), async (req, res, next) => {
  try {
    const IngredienteSchema = z.object({
      estoqueItemId:      z.string().min(1),
      percentual:         z.number().min(0).max(100),
      quantidadePor100kg: z.number().min(0),
    })
    const schema = z.object({
      fazenda:           z.string().min(1),
      nome:              z.string().min(1),
      descricao:         z.string().optional(),
      tipoRacao:         z.enum(['volumoso', 'concentrado', 'nucleo', 'mistura_total', 'proteinado', 'insumo_processado']),
      ingredientes:      z.array(IngredienteSchema).min(1),
      perfilNutricional: z.record(z.union([z.number(), z.string()])).optional(),
      nivelFornecimentoPV: z.number().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const f = await svc.createFormulacao({ ...parsed.data, criadoPor: req.user!.id })
    res.status(201).json(f)
  } catch (err) { next(err) }
})

// PATCH /fabrica/formulacoes/:id
router.patch('/formulacoes/:id', auth, requirePerfil('proprietario', 'gestor', 'tecnico'), async (req, res, next) => {
  try {
    const IngredienteSchema = z.object({
      estoqueItemId:      z.string().min(1),
      percentual:         z.number().min(0).max(100),
      quantidadePor100kg: z.number().min(0),
    })
    const schema = z.object({
      nome:              z.string().optional(),
      descricao:         z.string().optional(),
      tipoRacao:         z.enum(['volumoso', 'concentrado', 'nucleo', 'mistura_total', 'proteinado', 'insumo_processado']).optional(),
      perfilNutricional: z.record(z.union([z.number(), z.string()])).optional(),
      nivelFornecimentoPV: z.number().optional(),
      ingredientes:      z.array(IngredienteSchema).min(1).optional(),
      ativo:             z.boolean().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const f = await svc.updateFormulacao(req.params.id, parsed.data)
    res.json(f)
  } catch (err) { next(err) }
})

// GET /fabrica/formulacoes/:id/necessidade?quantidadeKg=
router.get('/formulacoes/:id/necessidade', auth, async (req, res, next) => {
  try {
    const quantidadeKg = parseFloat(String(req.query.quantidadeKg ?? '0'))
    if (quantidadeKg <= 0) return next(new ValidationError('quantidadeKg deve ser positivo'))
    const resultado = await svc.calcularNecessidadeEstoque(req.params.id, quantidadeKg)
    res.json(resultado)
  } catch (err) { next(err) }
})

// ─── Ordens de Produção ───────────────────────────────────────────────────────

// GET /fabrica/ordens
router.get('/ordens', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId:   z.string().optional(),
      statusAtual: z.string().optional(),
      page:        z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:       z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listOrdensProducao(parsed.data)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /fabrica/ordens/:id
router.get('/ordens/:id', auth, async (req, res, next) => {
  try {
    const op = await svc.getOrdemProducaoById(req.params.id)
    res.json(op)
  } catch (err) { next(err) }
})

// POST /fabrica/ordens
router.post('/ordens', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazenda:               z.string().min(1),
      formulacaoId:          z.string().min(1),
      quantidadePlanejadaKg: z.number().positive(),
      dataPrevisaoProducao:  z.string().optional().transform(v => v ? new Date(v) : undefined),
      lotesAlimentados:      z.array(z.string()).optional(),
      observacoes:           z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const op = await svc.createOrdemProducao({ ...parsed.data, criadoPor: req.user!.id })
    res.status(201).json(op)
  } catch (err) { next(err) }
})

// POST /fabrica/ordens/:id/confirmar
router.post('/ordens/:id/confirmar', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const op = await svc.confirmarOP(req.params.id)
    res.json(op)
  } catch (err) { next(err) }
})

// POST /fabrica/ordens/:id/iniciar
router.post('/ordens/:id/iniciar', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const op = await svc.iniciarOP(req.params.id)
    res.json(op)
  } catch (err) { next(err) }
})

// POST /fabrica/ordens/:id/concluir
router.post('/ordens/:id/concluir', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      quantidadeProduzidaKg: z.number().positive(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const op = await svc.concluirOP(
      req.params.id,
      parsed.data.quantidadeProduzidaKg,
      req.user!.id,
      req.user!.perfil
    )
    res.json(op)
  } catch (err) { next(err) }
})

// POST /fabrica/ordens/:id/cancelar
router.post('/ordens/:id/cancelar', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const op = await svc.cancelarOP(req.params.id)
    res.json(op)
  } catch (err) { next(err) }
})

export default router
