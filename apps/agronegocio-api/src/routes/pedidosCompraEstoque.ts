import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/pedidoCompraEstoqueService'

const router = Router()
const auth = authenticate('agronegocio')

const ItemPedidoSchema = z.object({
  estoqueItemId:         z.string().min(1),
  quantidadeSolicitada:  z.number().positive(),
  custoUnitarioEsperado: z.number().min(0),
})

const ItemRecebidoSchema = z.object({
  estoqueItemId:      z.string().min(1),
  quantidadeRecebida: z.number().positive(),
  custoUnitarioReal:  z.number().min(0),
})

// GET /pedidos-compra-estoque
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId:  z.string().optional(),
      status:     z.enum(['pendente', 'recebido', 'cancelado']).optional(),
      dataInicio: z.string().optional(),
      dataFim:    z.string().optional(),
      page:       z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:      z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:     z.string().optional(),
      sortOrder:  z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listPedidos(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /pedidos-compra-estoque/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const pedido = await svc.getPedidoById(req.params.id)
    res.json(pedido)
  } catch (err) { next(err) }
})

// POST /pedidos-compra-estoque — Etapa 1: registra o pedido (não mexe no estoque ainda)
router.post('/', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazenda:    z.string().min(1),
      data:       z.string().transform(v => new Date(v)),
      fornecedor: z.string().optional(),
      itens:      z.array(ItemPedidoSchema).min(1),
      frete:      z.number().min(0).optional(),
      extras:     z.number().min(0).optional(),
      notaFiscal: z.string().optional(),
      observacao: z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const pedido = await svc.createPedido({
      ...parsed.data,
      criadoPorId: req.user!.id,
      criadoPorPerfil: req.user!.perfil,
    })
    res.status(201).json(pedido)
  } catch (err) { next(err) }
})

// POST /pedidos-compra-estoque/:id/confirmar-recebimento — Etapa 2: aqui o
// estoque é de fato incrementado, com quantidade/custo reais recebidos.
router.post('/:id/confirmar-recebimento', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      itens:           z.array(ItemRecebidoSchema).min(1),
      dataRecebimento: z.string().optional().transform(v => v ? new Date(v) : undefined),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const pedido = await svc.confirmarRecebimento(
      req.params.id,
      parsed.data.itens,
      req.user!.id,
      parsed.data.dataRecebimento
    )
    res.json(pedido)
  } catch (err) { next(err) }
})

// POST /pedidos-compra-estoque/:id/cancelar
router.post('/:id/cancelar', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const pedido = await svc.cancelarPedido(req.params.id)
    res.json(pedido)
  } catch (err) { next(err) }
})

// DELETE /pedidos-compra-estoque/:id
router.delete('/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    await svc.deletePedido(req.params.id)
    res.status(204).end()
  } catch (err) { next(err) }
})

export default router
