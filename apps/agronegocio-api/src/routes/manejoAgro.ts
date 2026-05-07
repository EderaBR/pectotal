import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/manejoAgroService'

const router = Router()
const auth = authenticate('agronegocio')

const TipoManejoEnum = z.enum([
  'vacinacao', 'vermifugacao', 'carrapaticida', 'exame_sanitario', 'tratamento',
  'inseminacao', 'diagnostico_gestacao', 'parto', 'desmama', 'monta_natural',
  'suplementacao', 'mineralizacao', 'troca_pasto',
  'pesagem',
  'entrada_lote', 'saida_abate', 'saida_venda', 'transferencia_area', 'mortalidade',
  'outro',
])

// GET /manejo-agro
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId:  z.string().optional(),
      loteId:     z.string().optional(),
      animalId:   z.string().optional(),
      tipoManejo: z.string().optional(),
      dataInicio: z.string().optional(),
      dataFim:    z.string().optional(),
      page:       z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:      z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:     z.string().optional(),
      sortOrder:  z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listManejoAgro(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /manejo-agro/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const manejo = await svc.getManejoAgroById(req.params.id)
    res.json(manejo)
  } catch (err) { next(err) }
})

// POST /manejo-agro
router.post('/', auth, requirePerfil('proprietario', 'gestor', 'operacional', 'tecnico'), async (req, res, next) => {
  try {
    const InsumoUsadoSchema = z.object({
      estoqueItemId: z.string().min(1),
      quantidade:    z.number().positive(),
      custoUnitario: z.number().optional(),
    })

    const schema = z.object({
      fazenda:      z.string().min(1),
      lote:         z.string().optional(),
      animaisAlvo:  z.array(z.string()).optional(),
      data:         z.string().transform(v => new Date(v)),
      tipoManejo:   TipoManejoEnum,
      insumosUsados: z.array(InsumoUsadoSchema).optional(),
      dadosVenda: z.object({
        compradorNome:    z.string().optional(),
        quantidadeAnimais: z.number().int().positive(),
        pesoTotalKg:      z.number().positive(),
        arrobasTotais:    z.number().optional(),
        valorPorArroba:   z.number().optional(),
        valorTotal:       z.number().min(0),
        notaFiscal:       z.string().optional(),
        destino:          z.string().optional(),
      }).optional(),
      dadosEntrada: z.object({
        fornecedorNome:    z.string().optional(),
        quantidadeAnimais: z.number().int().positive(),
        pesoTotalKg:       z.number().positive(),
        valorTotal:        z.number().min(0),
        origemLocal:       z.string().optional(),
        notaFiscal:        z.string().optional(),
      }).optional(),
      dadosPesagem: z.object({
        quantidadeAnimais: z.number().int().positive(),
        pesoTotalKg:       z.number().positive(),
        pesagens:          z.array(z.object({ brinco: z.string(), pesoKg: z.number() })).optional(),
      }).optional(),
      responsavel:  z.string().optional(),
      observacao:   z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const manejo = await svc.createManejoAgro({
      ...parsed.data,
      criadoPorId: req.user!.id,
      criadoPorPerfil: req.user!.perfil,
    })
    res.status(201).json(manejo)
  } catch (err) { next(err) }
})

// PATCH /manejo-agro/:id
router.patch('/:id', auth, requirePerfil('proprietario', 'gestor', 'operacional', 'tecnico'), async (req, res, next) => {
  try {
    const schema = z.object({
      data:        z.string().optional().transform(v => v ? new Date(v) : undefined),
      animaisAlvo: z.array(z.string()).optional(),
      responsavel: z.string().optional(),
      observacao:  z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const manejo = await svc.updateManejoAgro(req.params.id, parsed.data as any)
    res.json(manejo)
  } catch (err) { next(err) }
})

// DELETE /manejo-agro/:id
router.delete('/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    await svc.deleteManejoAgro(req.params.id)
    res.status(204).end()
  } catch (err) { next(err) }
})

export default router
