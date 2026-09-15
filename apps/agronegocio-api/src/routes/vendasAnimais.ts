import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/vendaAnimalService'

const router = Router()
const auth = authenticate('agronegocio')

const AnimalInputSchema = z.object({
  animalId: z.string().min(1),
  destino:  z.string().optional(),
})

// GET /vendas-animais
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId:  z.string().optional(),
      dataInicio: z.string().optional(),
      dataFim:    z.string().optional(),
      page:       z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:      z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:     z.string().optional(),
      sortOrder:  z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listVendas(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /vendas-animais/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const venda = await svc.getVendaById(req.params.id)
    res.json(venda)
  } catch (err) { next(err) }
})

// POST /vendas-animais
router.post('/', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazenda:               z.string().min(1),
      data:                  z.string().transform(v => new Date(v)),
      comprador:             z.string().optional(),
      tipoVenda:             z.enum(['frigorifico', 'terminador', 'outro']).optional(),
      vendaEm:               z.enum(['cabeca', 'kg', 'arroba']),
      pesoTotalKg:           z.number().optional(),
      arrobasTotais:         z.number().optional(),
      valorPorUnidade:       z.number().min(0),
      valorTotal:            z.number().min(0),
      frete:                 z.number().min(0).optional(),
      fretePagoPeloComprador: z.boolean().optional(),
      aplicarMarkup:         z.boolean().optional(),
      animais:               z.array(AnimalInputSchema).min(1),
      notaFiscal:            z.string().optional(),
      observacao:            z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const venda = await svc.createVenda({
      ...parsed.data,
      criadoPorId: req.user!.id,
    })
    res.status(201).json(venda)
  } catch (err) { next(err) }
})

// PATCH /vendas-animais/:id/rendimento — registra a apuração de rendimento de
// carcaça (romaneio do frigorífico) e recalcula arrobas/valor final da venda.
router.patch('/:id/rendimento', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      pesoCarcacaTotalKg:   z.number().min(0).optional(),
      percentualRendimento: z.number().min(0).max(100).optional(),
      romaneio:             z.string().optional(),
      observacao:           z.string().optional(),
      dataApuracao:         z.string().optional().transform(v => v ? new Date(v) : undefined),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const venda = await svc.registrarRendimentoCarcaca(req.params.id, {
      ...parsed.data,
      apuradoPorId: req.user!.id,
    })
    res.json(venda)
  } catch (err) { next(err) }
})

// DELETE /vendas-animais/:id
router.delete('/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    await svc.deleteVenda(req.params.id)
    res.status(204).end()
  } catch (err) { next(err) }
})

export default router
