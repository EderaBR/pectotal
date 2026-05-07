import { Router, Request, Response, NextFunction } from 'express'
import { z } from 'zod'
import { authenticate, ValidationError } from '@ederamgmt/shared-auth'
import {
  getKpiAgroDashboard,
  getKpiOperacionalFazenda,
} from '../services/kpiAgronegocioService'

const router = Router()
const auth = authenticate('agronegocio')

router.use(auth)

// GET /kpi/agronegocio?fazendaId=&inicio=&fim=&areaHa=
router.get('/agronegocio', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const schema = z.object({
      fazendaId: z.string(),
      inicio:    z.string(),
      fim:       z.string(),
      areaHa:    z.string().optional().transform(v => v ? parseFloat(v) : undefined),
    })
    const { fazendaId, inicio, fim, areaHa } = schema.parse(req.query)
    const kpi = await getKpiAgroDashboard(fazendaId, new Date(inicio), new Date(fim), areaHa)
    res.json(kpi)
  } catch (err) { next(err) }
})

// GET /kpi/operacional?fazendaId=
router.get('/operacional', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { fazendaId } = req.query
    if (!fazendaId) return next(new ValidationError('fazendaId é obrigatório'))
    const kpi = await getKpiOperacionalFazenda(String(fazendaId))
    res.json(kpi)
  } catch (err) { next(err) }
})

export default router
