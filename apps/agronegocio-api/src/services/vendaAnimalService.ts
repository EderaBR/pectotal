import { VendaAnimal, IVendaAnimal } from '../models/VendaAnimal'
import { Animal } from '../models/LoteGado'
import { Fazenda } from '../models/Fazenda'
import { NotFoundError } from '@ederamgmt/shared-auth'

export interface AnimalInputVenda {
  animalId: string
  destino?: string
}

export interface CreateVendaData {
  fazenda: string
  data: Date
  comprador?: string
  vendaEm: 'cabeca' | 'kg' | 'arroba'
  pesoTotalKg?: number
  arrobasTotais?: number
  valorPorUnidade: number
  valorTotal: number
  frete?: number
  fretePagoPeloComprador?: boolean
  aplicarMarkup?: boolean
  animais: AnimalInputVenda[]
  notaFiscal?: string
  observacao?: string
  criadoPorId: string
}

export interface ListVendasFilters {
  fazendaId?: string
  dataInicio?: string
  dataFim?: string
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['data', 'valorTotal', 'createdAt']

export async function createVenda(data: CreateVendaData): Promise<IVendaAnimal> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  // Build animaisSnapshot
  const animaisSnapshot: IVendaAnimal['animaisSnapshot'] = []

  for (const ai of data.animais) {
    const animal = await Animal.findById(ai.animalId).lean()
    if (!animal) throw new NotFoundError(`Animal não encontrado: ${ai.animalId}`)

    animaisSnapshot.push({
      animalId: animal._id,
      brinco: animal.brinco,
      nome: animal.nome,
      raca: animal.raca,
      categoria: animal.categoria,
      pesoKg: animal.pesagens.length
        ? animal.pesagens[animal.pesagens.length - 1].pesoKg
        : animal.pesoEntradaKg,
      destino: ai.destino,
    })
  }

  const venda = await VendaAnimal.create({
    fazenda: data.fazenda,
    data: data.data,
    comprador: data.comprador,
    vendaEm: data.vendaEm,
    pesoTotalKg: data.pesoTotalKg,
    arrobasTotais: data.arrobasTotais,
    valorPorUnidade: data.valorPorUnidade,
    valorTotal: data.valorTotal,
    frete: data.frete ?? 0,
    fretePagoPeloComprador: data.fretePagoPeloComprador ?? false,
    aplicarMarkup: data.aplicarMarkup ?? false,
    animaisSnapshot,
    notaFiscal: data.notaFiscal,
    observacao: data.observacao,
    criadoPor: data.criadoPorId,
  })

  // Best-effort: update each animal's valorVenda, status, dataSaida
  if (animaisSnapshot.length > 0) {
    try {
      const valorVendaUnit = data.animais.length > 0
        ? data.valorTotal / data.animais.length
        : data.valorTotal

      for (const snap of animaisSnapshot) {
        await Animal.findByIdAndUpdate(snap.animalId, {
          $set: {
            valorVenda: valorVendaUnit,
            status: 'vendido',
            dataSaida: data.data,
          },
        })
      }
    } catch (_) { /* best-effort */ }
  }

  return venda
}

export async function listVendas(filters: ListVendasFilters = {}) {
  const {
    fazendaId, dataInicio, dataFim,
    page = 1, limit = 20, sortBy = 'data', sortOrder = 'desc',
  } = filters

  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (dataInicio || dataFim) {
    const dateFilter: Record<string, Date> = {}
    if (dataInicio) dateFilter.$gte = new Date(dataInicio)
    if (dataFim)    dateFilter.$lte = new Date(dataFim)
    query.data = dateFilter
  }

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'data'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    VendaAnimal.find(query)
      .populate('fazenda', 'nome')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    VendaAnimal.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getVendaById(id: string) {
  const venda = await VendaAnimal.findById(id)
    .populate('fazenda', 'nome')
    .lean()
  if (!venda) throw new NotFoundError('Venda não encontrada')
  return venda
}

export async function deleteVenda(id: string): Promise<void> {
  const venda = await VendaAnimal.findById(id)
  if (!venda) throw new NotFoundError('Venda não encontrada')
  await venda.deleteOne()
}
