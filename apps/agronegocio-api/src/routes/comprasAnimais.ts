import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/compraAnimalService'

const router = Router()
const auth = authenticate('agronegocio')

const AnimalInputSchema = z.object({
  animalId:     z.string().min(1),
  valorUnitario: z.number().min(0),
})

// GET /compras-animais
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId:  z.string().optional(),
      animalId:   z.string().optional(),
      dataInicio: z.string().optional(),
      dataFim:    z.string().optional(),
      page:       z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:      z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:     z.string().optional(),
      sortOrder:  z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listCompras(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /compras-animais/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const compra = await svc.getCompraById(req.params.id)
    res.json(compra)
  } catch (err) { next(err) }
})

// POST /compras-animais
router.post('/', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazenda:       z.string().min(1),
      data:          z.string().transform(v => new Date(v)),
      fazendaOrigem: z.string().optional(),
      fornecedor:    z.string().optional(),
      frete:         z.number().min(0).optional(),
      comissao:      z.number().min(0).optional(),
      extras:        z.number().min(0).optional(),
      campoPor:      z.enum(['cabeca', 'kg', 'arroba']),
      pesoTotalKg:   z.number().optional(),
      arrobasTotais: z.number().optional(),
      animais:       z.array(AnimalInputSchema).min(1),
      notaFiscal:    z.string().optional(),
      observacao:    z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const compra = await svc.createCompra({
      ...parsed.data,
      criadoPorId: req.user!.id,
      criadoPorPerfil: req.user!.perfil,
    })
    res.status(201).json(compra)
  } catch (err) { next(err) }
})

// DELETE /compras-animais/:id
router.delete('/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    await svc.deleteCompra(req.params.id)
    res.status(204).end()
  } catch (err) { next(err) }
})

export default router
