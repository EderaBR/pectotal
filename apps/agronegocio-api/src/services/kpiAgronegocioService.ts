/**
 * KPI Engine — Agronegócio
 * Calculates cattle production KPIs per fazenda.
 */
import { LoteGado, Animal } from '../models/LoteGado'

// UA factor by category
const UA_FACTOR: Record<string, number> = {
  boi: 1.0, vaca: 0.9, novilho: 0.75, novilha: 0.75,
  garrote: 0.6, touro: 1.2, bezerro: 0.25, bezerra: 0.25,
}

// ── Cria KPIs ──────────────────────────────────────────────────────────────

export interface KpiCria {
  taxaPrenhez: number
  taxaDesmame: number
  pesoMedioDesmame: number
  intervaloEntrePartos: number
  kgBezerroPorVacaExposta: number
}

export async function calcKpiCria(fazendaId: string): Promise<KpiCria> {
  const lotesReproducao = await LoteGado.find({
    fazenda: fazendaId,
    fase: { $in: ['cria', 'reproducao'] },
    status: 'ativo',
  }).lean()

  const totalVacasExpostas = lotesReproducao.reduce((s, l) => s + l.quantidadeAtual, 0)

  const femeasComParto = await Animal.find({
    fazenda: fazendaId,
    partos: { $exists: true, $not: { $size: 0 } },
    categoria: { $in: ['vaca', 'novilha'] },
  }).lean()

  const taxaPrenhez = totalVacasExpostas > 0
    ? (femeasComParto.length / totalVacasExpostas) * 100
    : 0

  const agora = new Date()
  const limiteDesmame = new Date(agora)
  limiteDesmame.setMonth(limiteDesmame.getMonth() - 6)

  const bezerrosDesmamados = await Animal.find({
    fazenda: fazendaId,
    categoria: { $in: ['bezerro', 'bezerra'] },
    status: { $in: ['ativo', 'vendido'] },
    pesagens: { $elemMatch: { data: { $gte: limiteDesmame } } },
  }).lean()

  const taxaDesmame = totalVacasExpostas > 0
    ? (bezerrosDesmamados.length / totalVacasExpostas) * 100
    : 0

  const pesosDesmame = bezerrosDesmamados.map(b => {
    const ps = b.pesagens.filter(p => new Date(p.data) >= limiteDesmame)
    return ps.length ? ps[ps.length - 1].pesoKg : 0
  }).filter(p => p > 0)

  const pesoMedioDesmame = pesosDesmame.length
    ? pesosDesmame.reduce((s, p) => s + p, 0) / pesosDesmame.length
    : 0

  const ieps: number[] = []
  for (const f of femeasComParto) {
    const partos = f.partos.map(p => new Date(p.data)).sort((a, b) => a.getTime() - b.getTime())
    for (let i = 1; i < partos.length; i++) {
      ieps.push((partos[i].getTime() - partos[i - 1].getTime()) / (1000 * 86400))
    }
  }
  const intervaloEntrePartos = ieps.length
    ? ieps.reduce((s, v) => s + v, 0) / ieps.length
    : 0

  const kgTotalBezerros = pesosDesmame.reduce((s, p) => s + p, 0)
  const kgBezerroPorVacaExposta = totalVacasExpostas > 0
    ? kgTotalBezerros / totalVacasExpostas
    : 0

  return {
    taxaPrenhez:             +taxaPrenhez.toFixed(2),
    taxaDesmame:             +taxaDesmame.toFixed(2),
    pesoMedioDesmame:        +pesoMedioDesmame.toFixed(2),
    intervaloEntrePartos:    +intervaloEntrePartos.toFixed(1),
    kgBezerroPorVacaExposta: +kgBezerroPorVacaExposta.toFixed(2),
  }
}

// ── Recria / Engorda KPIs ──────────────────────────────────────────────────

export interface KpiEngorda {
  gmdMedioGDia: number           // g/dia
  taxaLotacaoUAHa: number        // UA/ha
  arrProduzidoHaAno: number      // @/ha/ano
  custoArroba: number            // R$/@
  desembolsoCabecaMes: number    // R$/cabeça/mês
  taxaMortalidade: number        // %
}

export async function calcKpiEngorda(
  fazendaId: string,
  inicio: Date,
  fim: Date,
  areaHa?: number
): Promise<KpiEngorda> {
  // GMD from pesagens
  const animaisComPesagem = await Animal.find({
    fazenda: fazendaId,
    status: 'ativo',
    pesagens: { $exists: true, $not: { $size: 0 } },
  }).lean()

  const gmds: number[] = []
  for (const a of animaisComPesagem) {
    for (const p of a.pesagens) {
      if (p.gmdDesdeAnterior) gmds.push(p.gmdDesdeAnterior * 1000) // kg/day → g/day
    }
  }
  const gmdMedioGDia = gmds.length
    ? gmds.reduce((s, v) => s + v, 0) / gmds.length
    : 0

  // UA total / area
  const animaisAtivos = await Animal.find({ fazenda: fazendaId, status: 'ativo' }).lean()
  const uaTotal = animaisAtivos.reduce((s, a) => s + (UA_FACTOR[a.categoria] ?? 1.0), 0)
  const area = areaHa ?? 0
  const taxaLotacaoUAHa = area > 0 ? uaTotal / area : 0

  // Lotes finalizados no período
  const lotesFinalizados = await LoteGado.find({
    fazenda: fazendaId,
    fase: { $in: ['engorda', 'terminacao'] },
    status: { $in: ['abatido', 'vendido'] },
    dataSaida: { $gte: inicio, $lte: fim },
  }).lean()

  const meses = (fim.getTime() - inicio.getTime()) / (1000 * 86400 * 30.44)
  const anos = meses / 12

  const kgSaidaTotal = lotesFinalizados.reduce((s, l) => s + (l.pesoSaidaTotalKg ?? 0), 0)
  const arrTotais = kgSaidaTotal / 30  // 1@ = 30kg PV (live weight basis)
  const arrProduzidoHaAno = area > 0 && anos > 0 ? arrTotais / area / anos : 0

  const custoTotal = lotesFinalizados.reduce((s, l) => s + (l.custoTotalAcumulado ?? 0), 0)
  const custoArroba = arrTotais > 0 ? custoTotal / arrTotais : 0

  const totalCabecas = lotesFinalizados.reduce((s, l) => s + l.quantidadeEntrada, 0)
  const desembolsoCabecaMes = totalCabecas > 0 && meses > 0
    ? custoTotal / totalCabecas / meses
    : 0

  // Mortalidade no período
  const totalAnimais = await Animal.countDocuments({ fazenda: fazendaId })
  const mortos = await Animal.countDocuments({
    fazenda: fazendaId,
    status: 'morto',
    dataSaida: { $gte: inicio, $lte: fim },
  })
  const taxaMortalidade = totalAnimais > 0 ? (mortos / totalAnimais) * 100 : 0

  return {
    gmdMedioGDia:       +gmdMedioGDia.toFixed(0),
    taxaLotacaoUAHa:    +taxaLotacaoUAHa.toFixed(2),
    arrProduzidoHaAno:  +arrProduzidoHaAno.toFixed(2),
    custoArroba:        +custoArroba.toFixed(2),
    desembolsoCabecaMes: +desembolsoCabecaMes.toFixed(2),
    taxaMortalidade:    +taxaMortalidade.toFixed(2),
  }
}

// ── Operacional Fazenda KPI ─────────────────────────────────────────────────

export interface KpiOperacionalFazenda {
  totalAnimaisAtivos: number
  totalUAAtivos: number
  pesoMedioAtualKg: number
  totalLotesAtivos: number
  resumoPorFase: Array<{ fase: string; qtd: number; pesoTotal: number }>
}

export async function getKpiOperacionalFazenda(fazendaId: string): Promise<KpiOperacionalFazenda> {
  const [animais, lotes] = await Promise.all([
    Animal.find({ fazenda: fazendaId, status: 'ativo' }).lean(),
    LoteGado.find({ fazenda: fazendaId, status: 'ativo' }).lean(),
  ])

  const totalUAAtivos = animais.reduce((s, a) => s + (UA_FACTOR[a.categoria] ?? 1.0), 0)

  const pesosEntrada = animais.map(a => {
    const ultima = a.pesagens.length ? a.pesagens[a.pesagens.length - 1].pesoKg : a.pesoEntradaKg
    return ultima
  })
  const pesoMedioAtualKg = pesosEntrada.length
    ? (pesosEntrada as number[]).reduce((s, p) => s + p, 0) / pesosEntrada.length
    : 0

  const faseMap: Record<string, { qtd: number; pesoTotal: number }> = {}
  for (const l of lotes) {
    // Lote recém-criado, ainda sem animais atribuídos, pode não ter fase
    // classificada ainda (ver loteService.recalcularClassificacaoLote)
    const fase = l.fase ?? 'sem_classificacao'
    if (!faseMap[fase]) faseMap[fase] = { qtd: 0, pesoTotal: 0 }
    faseMap[fase].qtd += l.quantidadeAtual
    faseMap[fase].pesoTotal += l.pesoAtualTotalKg ?? l.pesoEntradaTotalKg
  }

  return {
    totalAnimaisAtivos: animais.length,
    totalUAAtivos:      +totalUAAtivos.toFixed(1),
    pesoMedioAtualKg:   +pesoMedioAtualKg.toFixed(1),
    totalLotesAtivos:   lotes.length,
    resumoPorFase:      Object.entries(faseMap).map(([fase, v]) => ({ fase, ...v })),
  }
}

// ── Full Dashboard ─────────────────────────────────────────────────────────

export async function getKpiAgroDashboard(
  fazendaId: string,
  inicio: Date,
  fim: Date,
  areaHa?: number
) {
  const [cria, engorda, operacional] = await Promise.all([
    calcKpiCria(fazendaId).catch(() => null),
    calcKpiEngorda(fazendaId, inicio, fim, areaHa).catch(() => null),
    getKpiOperacionalFazenda(fazendaId).catch(() => null),
  ])
  return { cria, engorda, operacional }
}
