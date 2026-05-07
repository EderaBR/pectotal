import { ExigenciaNutricional } from '../models/ExigenciaNutricional'

export interface ListExigenciasFilters {
  sistemaProducao?: string
  grupoGenetico?: string
  classeSexual?: string
}

export async function listExigencias(filters: ListExigenciasFilters) {
  const query: Record<string, unknown> = {}
  if (filters.sistemaProducao) query.sistemaProducao = filters.sistemaProducao
  if (filters.grupoGenetico)   query.grupoGenetico   = filters.grupoGenetico
  if (filters.classeSexual)    query.classeSexual    = filters.classeSexual

  return ExigenciaNutricional.find(query)
    .sort({ pesoCorpKg: 1, gmd: 1 })
    .lean()
}

export async function consultarExigencia(
  sistemaProducao: string,
  grupoGenetico: string,
  classeSexual: string,
  pesoCorpKg: number,
  gmd: number,
) {
  return ExigenciaNutricional.findOne({ sistemaProducao, grupoGenetico, classeSexual, pesoCorpKg, gmd }).lean()
}

export async function getDimensoes() {
  const [sistemas, grupos, sexos, pesos, gmds] = await Promise.all([
    ExigenciaNutricional.distinct('sistemaProducao'),
    ExigenciaNutricional.distinct('grupoGenetico'),
    ExigenciaNutricional.distinct('classeSexual'),
    ExigenciaNutricional.distinct('pesoCorpKg'),
    ExigenciaNutricional.distinct('gmd'),
  ])
  return {
    sistemas: sistemas.sort(),
    grupos: grupos.sort(),
    sexos: sexos.sort(),
    pesos: (pesos as number[]).sort((a, b) => a - b),
    gmds: (gmds as number[]).sort((a, b) => a - b),
  }
}
