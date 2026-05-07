import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/animalAgroService'

const router = Router()
const auth = authenticate('agronegocio')

const CategoriaEnum = z.enum(['bezerro', 'bezerra', 'garrote', 'novilho', 'novilha', 'touro', 'vaca', 'boi'])

// POST /animais-agro/importar-pesagem  ← must be declared BEFORE /:id routes
router.post('/importar-pesagem', auth, requirePerfil('proprietario', 'gestor', 'operacional', 'tecnico'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId:    z.string().min(1),
      csvContent:   z.string().min(1),
      dataPesagem:  z.string().transform(s => new Date(s)),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const result = await svc.importPesagemCSV(parsed.data.fazendaId, parsed.data.csvContent, parsed.data.dataPesagem)
    res.json(result)
  } catch (err) { next(err) }
})

// POST /animais-agro/importar  ← must be declared BEFORE /:id routes
router.post('/importar', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId:   z.string().min(1),
      csvContent:  z.string().min(1),
      loteMapping: z.record(z.string(), z.string()),   // csvLoteName → loteId | 'new'
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const result = await svc.importAnimaisCSV(
      parsed.data.fazendaId, parsed.data.csvContent, req.user!.id, parsed.data.loteMapping
    )
    res.json(result)
  } catch (err) { next(err) }
})

// GET /animais-agro
router.get('/', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId:  z.string().optional(),
      loteId:     z.string().optional(),
      status:     z.string().optional(),
      categoria:  z.string().optional(),
      page:       z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:      z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
      sortBy:     z.string().optional(),
      sortOrder:  z.enum(['asc', 'desc']).optional(),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listAnimais(parsed.data as any)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /animais-agro/:id
router.get('/:id', auth, async (req, res, next) => {
  try {
    const animal = await svc.getAnimalById(req.params.id)
    res.json(animal)
  } catch (err) { next(err) }
})

// POST /animais-agro
router.post('/', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      lote:             z.string().min(1),
      fazenda:          z.string().min(1),
      brinco:           z.number().int().positive(),
      brincoEletronico: z.string().optional(),
      nome:             z.string().optional(),
      sexo:             z.enum(['M', 'F']),
      raca:             z.string().min(1),
      categoria:        CategoriaEnum,
      dataNascimento:   z.string().optional().transform(v => v ? new Date(v) : undefined),
      dataEntrada:      z.string().transform(s => new Date(s)),
      pesoEntradaKg:           z.number().min(0).optional(),
      expectativaPesoCompraKg: z.number().min(0).optional(),
      valorAquisicao:          z.number().optional(),
      foto:             z.string().optional(),
      origem:           z.enum(['proprio', 'comprado', 'arrendado']).optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const animal = await svc.createAnimal({ ...parsed.data, criadoPor: req.user!.id })
    res.status(201).json(animal)
  } catch (err) { next(err) }
})

// POST /animais-agro/:id/pesagem
router.post('/:id/pesagem', auth, requirePerfil('proprietario', 'gestor', 'operacional', 'tecnico'), async (req, res, next) => {
  try {
    const schema = z.object({
      data:        z.string().transform(s => new Date(s)),
      pesoKg:      z.number().min(0),
      responsavel: z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const animal = await svc.addPesagem(req.params.id, parsed.data)
    res.json(animal)
  } catch (err) { next(err) }
})

// PATCH /animais-agro/:id
router.patch('/:id', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      lote:             z.string().optional(),
      brincoEletronico: z.string().optional(),
      nome:             z.string().optional(),
      raca:             z.string().optional(),
      categoria:        CategoriaEnum.optional(),
      dataNascimento:   z.string().optional().transform(v => v ? new Date(v) : undefined),
      pesoEntradaKg:    z.number().min(0).optional(),
      valorAquisicao:   z.number().optional(),
      foto:             z.string().optional(),
      status:           z.enum(['ativo', 'morto', 'vendido', 'abatido']).optional(),
      dataSaida:        z.string().optional().transform(v => v ? new Date(v) : undefined),
      pesoSaidaKg:      z.number().optional(),
      valorVenda:       z.number().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const animal = await svc.updateAnimal(req.params.id, parsed.data)
    res.json(animal)
  } catch (err) { next(err) }
})

// DELETE /animais-agro/:id
router.delete('/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    await svc.deleteAnimal(req.params.id)
    res.status(204).end()
  } catch (err) { next(err) }
})

export default router
