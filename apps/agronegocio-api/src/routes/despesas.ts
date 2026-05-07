import { Router } from 'express'
import { z } from 'zod'
import { authenticate, authenticateService, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import { PerfilAgro } from '@ederamgmt/shared-types'
import * as svc from '../services/despesaService'

const router = Router()
const auth = authenticate('agronegocio')

// ─── Categorias (must come before /:id routes) ────────────────────────────────

// GET /despesas/categorias
router.get('/categorias', auth, async (_req, res, next) => {
  try {
    const cats = await svc.listCategorias()
    res.json(cats)
  } catch (err) { next(err) }
})

// POST /despesas/categorias
router.post(
  '/categorias',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        nome: z.string().min(1).max(100),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const cat = await svc.createCategoria(parsed.data.nome)
      res.status(201).json(cat)
    } catch (err) { next(err) }
  }
)

// PUT /despesas/categorias/:id
router.put(
  '/categorias/:id',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        nome:                z.string().min(1).max(100),
        excluirDeRelatorios: z.boolean().optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const cat = await svc.updateCategoria(req.params.id, parsed.data)
      res.json(cat)
    } catch (err) { next(err) }
  }
)

// DELETE /despesas/categorias/:id
router.delete(
  '/categorias/:id',
  auth,
  requirePerfil('proprietario'),
  async (req, res, next) => {
    try {
      await svc.deleteCategoria(req.params.id)
      res.status(204).end()
    } catch (err) { next(err) }
  }
)

// ─── Service-to-service import endpoint ──────────────────────────────────────

// POST /despesas/from-import  (called by contabilidade-api with service token)
router.post('/from-import', authenticateService, async (req, res, next) => {
  try {
    const schema = z.object({
      userId:               z.string().min(1),
      dataTransacao:        z.string(),
      descricao:            z.string(),
      valorTotal:           z.number().positive(),
      formaPagamento:       z.string().optional(),
      fornecedor:           z.string().optional(),
      categoriaId:          z.string().optional(),
      centroCustoId:        z.string().optional(),
      contaBancoTransacaoId: z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const despesa = await svc.createDespesaFromImport(parsed.data)
    res.status(201).json(despesa)
  } catch (err) { next(err) }
})

// ─── Despesas CRUD ────────────────────────────────────────────────────────────

// GET /despesas
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      statusAprovacao:       z.enum(['pendente', 'aprovado', 'rejeitado']).optional(),
      categoriaId:           z.string().optional(),
      fornecedor:            z.string().optional(),
      descricao:             z.string().optional(),
      from:                  z.string().optional(),
      to:                    z.string().optional(),
      centroCustoTipo:       z.string().optional(),
      centroCustoEntidadeId: z.string().optional(),
      sortBy:                z.string().optional(),
      sortOrder:             z.enum(['asc', 'desc']).optional(),
      page:                  z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:                 z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listDespesas(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /despesas/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const despesa = await svc.getDespesaById(req.params.id)
    res.json(despesa)
  } catch (err) { next(err) }
})

// POST /despesas
router.post(
  '/',
  auth,
  requirePerfil('proprietario', 'gestor', 'operacional'),
  async (req, res, next) => {
    try {
      const ItemEstoqueSchema = z.object({
        estoqueItemId: z.string().min(1),
        quantidade:    z.number().positive(),
        custoUnitario: z.number().min(0),
      })
      const schema = z.object({
        centroCusto: z.object({
          tipo:       z.enum(['proprietario', 'fazenda', 'lote']),
          entidadeId: z.string().min(1),
        }).optional(),
        dataTransacao:  z.string(),
        categoriaId:    z.string().min(1),
        fornecedor:     z.string().optional(),
        valorTotal:     z.number().positive(),
        descricao:      z.string().default(''),
        formaPagamento: z.enum(['pix', 'cartao_corporativo', 'cartao_pessoal', 'dinheiro', 'outro']),
        anexoUrl:       z.string().url().optional(),
        itensEstoque:   z.array(ItemEstoqueSchema).optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const user = req.user!
      const despesa = await svc.createDespesa({
        ...parsed.data,
        usuarioResponsavelId: user.id,
        usuarioPerfil: user.perfil,
      })
      res.status(201).json(despesa)
    } catch (err) { next(err) }
  }
)

// PATCH /despesas/:id
router.patch(
  '/:id',
  auth,
  requirePerfil('proprietario', 'gestor', 'operacional'),
  async (req, res, next) => {
    try {
      const ItemEstoqueSchema = z.object({
        estoqueItemId: z.string().min(1),
        quantidade:    z.number().positive(),
        custoUnitario: z.number().min(0),
      })
      const schema = z.object({
        centroCusto: z.object({
          tipo:       z.enum(['proprietario', 'fazenda', 'lote']),
          entidadeId: z.string().min(1),
        }).optional(),
        dataTransacao:  z.string().optional(),
        categoriaId:    z.string().optional(),
        fornecedor:     z.string().optional(),
        valorTotal:     z.number().positive().optional(),
        descricao:      z.string().optional(),
        formaPagamento: z.enum(['pix', 'cartao_corporativo', 'cartao_pessoal', 'dinheiro', 'outro']).optional(),
        anexoUrl:       z.string().url().optional(),
        itensEstoque:   z.array(ItemEstoqueSchema).optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const user = req.user!
      const despesa = await svc.updateDespesa(req.params.id, parsed.data, user.id, user.perfil)
      res.json(despesa)
    } catch (err) { next(err) }
  }
)

// POST /despesas/:id/estornar-estoque
router.post(
  '/:id/estornar-estoque',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const despesa = await svc.estornarItensEstoque(req.params.id)
      res.json(despesa)
    } catch (err) { next(err) }
  }
)

// POST /despesas/:id/aprovar
router.post(
  '/:id/aprovar',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const despesa = await svc.aprovarDespesa(req.params.id, req.user!.id)
      res.json(despesa)
    } catch (err) { next(err) }
  }
)

// POST /despesas/:id/rejeitar
router.post(
  '/:id/rejeitar',
  auth,
  requirePerfil('proprietario', 'gestor'),
  async (req, res, next) => {
    try {
      const schema = z.object({
        observacao: z.string().optional(),
      })
      const parsed = schema.safeParse(req.body)
      if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
      const despesa = await svc.rejeitarDespesa(req.params.id, req.user!.id, parsed.data.observacao)
      res.json(despesa)
    } catch (err) { next(err) }
  }
)

// DELETE /despesas/:id
router.delete(
  '/:id',
  auth,
  requirePerfil('proprietario'),
  async (req, res, next) => {
    try {
      await svc.deleteDespesa(req.params.id, req.user!.perfil)
      res.status(204).end()
    } catch (err) { next(err) }
  }
)

export default router
