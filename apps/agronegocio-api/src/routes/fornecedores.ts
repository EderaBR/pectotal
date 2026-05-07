import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError, NotFoundError } from '@ederamgmt/shared-auth'
import { Fornecedor } from '../models/Fornecedor'

const router = Router()
const auth = authenticate('agronegocio')

// GET /fornecedores?fazendaId=
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId: z.string().optional(),
      ativo:     z.string().optional().transform(v => v === undefined ? true : v === 'true'),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const filter: Record<string, unknown> = { ativo: parsed.data.ativo }
    if (parsed.data.fazendaId) filter.fazenda = parsed.data.fazendaId
    const items = await Fornecedor.find(filter).sort({ nome: 1 }).lean()
    res.json(items)
  } catch (err) { next(err) }
})

// POST /fornecedores
router.post('/', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazenda:  z.string().min(1),
      nome:     z.string().min(1),
      contato:  z.string().optional(),
      telefone: z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const fornecedor = await Fornecedor.create(parsed.data)
    res.status(201).json(fornecedor)
  } catch (err: any) {
    if (err.code === 11000) return next(new ValidationError('Já existe um fornecedor com esse nome nesta fazenda'))
    next(err)
  }
})

// PATCH /fornecedores/:id
router.patch('/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const schema = z.object({
      nome:     z.string().optional(),
      contato:  z.string().optional(),
      telefone: z.string().optional(),
      ativo:    z.boolean().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const item = await Fornecedor.findByIdAndUpdate(req.params.id, { $set: parsed.data }, { new: true })
    if (!item) return next(new NotFoundError('Fornecedor não encontrado'))
    res.json(item)
  } catch (err) { next(err) }
})

export default router
