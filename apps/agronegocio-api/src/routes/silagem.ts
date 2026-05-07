import { Router } from 'express'
import { z } from 'zod'
import { authenticate, requirePerfil, ValidationError } from '@ederamgmt/shared-auth'
import * as svc from '../services/silagemService'

const router = Router()
const auth = authenticate('agronegocio')

// ─── Silos ──────────────────────────────────────────────────────────────────

// GET /silagem/silos?fazendaId=
router.get('/silos', auth, async (req, res, next) => {
  try {
    const { fazendaId } = req.query
    if (!fazendaId) return next(new ValidationError('fazendaId é obrigatório'))
    const silos = await svc.listSilos(String(fazendaId))
    res.json(silos)
  } catch (err) { next(err) }
})

// GET /silagem/silos/:id
router.get('/silos/:id', auth, async (req, res, next) => {
  try {
    const silo = await svc.getSiloById(req.params.id)
    res.json(silo)
  } catch (err) { next(err) }
})

// POST /silagem/silos
router.post('/silos', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazenda:       z.string().min(1),
      nome:          z.string().min(1),
      capacidadeTon: z.number().min(0).optional(),
      tipo:          z.enum(['trincheira', 'bag', 'torta', 'superficial']),
      largura:       z.number().min(0).optional(),
      alturaRebaixo: z.number().min(0).optional(),
      alturaCentro:  z.number().min(0).optional(),
      comprimento:   z.number().min(0).optional(),
      capacidadeM3:  z.number().min(0).optional(),
      observacoes:   z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const silo = await svc.createSilo(parsed.data)
    res.status(201).json(silo)
  } catch (err) { next(err) }
})

// PATCH /silagem/silos/:id
router.patch('/silos/:id', auth, requirePerfil('proprietario', 'gestor'), async (req, res, next) => {
  try {
    const schema = z.object({
      nome:          z.string().optional(),
      capacidadeTon: z.number().min(0).optional(),
      tipo:          z.enum(['trincheira', 'bag', 'torta', 'superficial']).optional(),
      largura:       z.number().min(0).optional(),
      alturaRebaixo: z.number().min(0).optional(),
      alturaCentro:  z.number().min(0).optional(),
      comprimento:   z.number().min(0).optional(),
      capacidadeM3:  z.number().min(0).optional(),
      observacoes:   z.string().optional(),
      ativo:         z.boolean().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const silo = await svc.updateSilo(req.params.id, parsed.data)
    res.json(silo)
  } catch (err) { next(err) }
})

// ─── Ciclos ──────────────────────────────────────────────────────────────────

// GET /silagem/ciclos
router.get('/ciclos', auth, async (req, res, next) => {
  try {
    const schema = z.object({
      fazendaId:   z.string().optional(),
      siloId:      z.string().optional(),
      statusAtual: z.string().optional(),
      page:        z.string().optional().transform(v => v ? parseInt(v, 10) : 1),
      limit:       z.string().optional().transform(v => v ? Math.min(parseInt(v, 10), 100) : 20),
    })
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Parâmetros inválidos'))
    const result = await svc.listCiclos(parsed.data)
    res.json(result)
  } catch (err) { next(err) }
})

// GET /silagem/ciclos/:id
router.get('/ciclos/:id', auth, async (req, res, next) => {
  try {
    const ciclo = await svc.getCicloById(req.params.id)
    res.json(ciclo)
  } catch (err) { next(err) }
})

// POST /silagem/ciclos
router.post('/ciclos', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      fazenda:              z.string().min(1),
      silo:                 z.string().min(1),
      nome:                 z.string().min(1),
      areaCapineira:        z.string().optional(),
      culturaCorte:         z.string().optional(),
      areaHaColhida:        z.number().optional(),
      producaoEstimadaTon:  z.number().optional(),
      culturaForrageira:    z.string().optional(),
      mesColheita:          z.number().int().min(1).max(12).optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const ciclo = await svc.createCiclo({ ...parsed.data, criadoPor: req.user!.id })
    res.status(201).json(ciclo)
  } catch (err) { next(err) }
})

// POST /silagem/ciclos/:id/avancar
router.post('/ciclos/:id/avancar', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      novoStatus: z.enum(['colheita', 'enchimento', 'vedacao', 'fermentacao', 'pronto', 'consumo', 'encerrado', 'cancelado']),
      dataInicioColheita:  z.string().optional().transform(v => v ? new Date(v) : undefined),
      dataFimColheita:     z.string().optional().transform(v => v ? new Date(v) : undefined),
      quantidadeEnsiladaKg: z.number().optional(),
      dataVedacao:         z.string().optional().transform(v => v ? new Date(v) : undefined),
      previsaoAberturaFermentacao: z.string().optional().transform(v => v ? new Date(v) : undefined),
      dataAbertura:        z.string().optional().transform(v => v ? new Date(v) : undefined),
      quantidadeDisponivelKg: z.number().optional(),
      custoPorTon:         z.number().optional(),
      custoTotal:          z.number().optional(),
      observacoes:         z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const { novoStatus, ...dadosAdicionais } = parsed.data
    const ciclo = await svc.avancarStatus(req.params.id, novoStatus as any, dadosAdicionais)
    res.json(ciclo)
  } catch (err) { next(err) }
})

// POST /silagem/ciclos/:id/retirada
router.post('/ciclos/:id/retirada', auth, requirePerfil('proprietario', 'gestor', 'operacional'), async (req, res, next) => {
  try {
    const schema = z.object({
      data:              z.string().transform(s => new Date(s)),
      quantidadeKg:      z.number().positive(),
      lotesAlimentados:  z.array(z.string()).optional(),
      responsavel:       z.string().optional(),
      observacao:        z.string().optional(),
    })
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) return next(new ValidationError(parsed.error.issues[0]?.message ?? 'Dados inválidos'))
    const ciclo = await svc.registrarRetirada(req.params.id, parsed.data)
    res.json(ciclo)
  } catch (err) { next(err) }
})

// GET /silagem/calcular-area?uaTotal=&meses=&producaoTonHaAno=
router.get('/calcular-area', auth, async (req, res, next) => {
  try {
    const uaTotal = parseFloat(String(req.query.uaTotal ?? '0'))
    const meses = parseInt(String(req.query.meses ?? '6'), 10)
    const producaoTonHaAno = parseFloat(String(req.query.producaoTonHaAno ?? '30'))
    const result = await svc.calcularAreaCapineiraNecessaria(uaTotal, 5, meses, producaoTonHaAno)
    res.json(result)
  } catch (err) { next(err) }
})

export default router
