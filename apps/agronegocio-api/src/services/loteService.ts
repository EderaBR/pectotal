import { LoteGado, ILoteGado, Animal } from '../models/LoteGado'
import { Fazenda } from '../models/Fazenda'
import { AreaAgro } from '../models/AreaAgro'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'

export interface CreateLoteData {
  nome: string
  fazenda: string
  area?: string
  fase: 'cria' | 'recria' | 'engorda' | 'terminacao' | 'reproducao'
  categoria: 'bezerro' | 'bezerra' | 'garrote' | 'novilho' | 'novilha' | 'touro' | 'vaca' | 'boi'
  dataEntrada: Date
  quantidadeEntrada: number
  pesoEntradaTotalKg: number
  observacao?: string
  criadoPor: string
}

export interface UpdateLoteData {
  nome?: string
  area?: string | null
  fase?: 'cria' | 'recria' | 'engorda' | 'terminacao' | 'reproducao'
  categoria?: 'bezerro' | 'bezerra' | 'garrote' | 'novilho' | 'novilha' | 'touro' | 'vaca' | 'boi'
  status?: 'ativo' | 'finalizado' | 'abatido' | 'vendido'
  pesoAtualTotalKg?: number
  observacao?: string
  ativo?: boolean
}

export interface ListLoteFilters {
  fazendaId?: string
  fase?: string
  status?: string
  ativo?: boolean
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['nome', 'fase', 'categoria', 'dataEntrada', 'createdAt']

export async function createLote(data: CreateLoteData): Promise<ILoteGado> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  if (data.area) {
    const area = await AreaAgro.findById(data.area).lean()
    if (!area) throw new NotFoundError('Área não encontrada')
  }

  const loteData: Record<string, unknown> = {
    ...data,
    quantidadeAtual: data.quantidadeEntrada,
    historicoPosicao: data.area
      ? [{ area: data.area, dataEntrada: data.dataEntrada }]
      : [],
  }

  return LoteGado.create(loteData)
}

export async function listLotes(filters: ListLoteFilters = {}) {
  const { fazendaId, fase, status, ativo, page = 1, limit = 20, sortBy = 'createdAt', sortOrder = 'desc' } = filters
  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (fase) query.fase = fase
  if (status) query.status = status
  if (ativo !== undefined) query.ativo = ativo

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'createdAt'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    LoteGado.find(query)
      .populate('fazenda', 'nome')
      .populate('area', 'nome tipo')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    LoteGado.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getLoteById(id: string) {
  const lote = await LoteGado.findById(id)
    .populate('fazenda', 'nome')
    .populate('area', 'nome tipo')
    .lean()
  if (!lote) throw new NotFoundError('Lote não encontrado')
  return lote
}

export async function updateLote(id: string, data: UpdateLoteData) {
  if (data.area) {
    const area = await AreaAgro.findById(data.area).lean()
    if (!area) throw new NotFoundError('Área não encontrada')
  }

  const lote = await LoteGado.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true }
  )
    .populate('fazenda', 'nome')
    .populate('area', 'nome tipo')
  if (!lote) throw new NotFoundError('Lote não encontrado')
  return lote
}

export async function movimentarArea(id: string, novaAreaId: string | null): Promise<ILoteGado> {
  const lote = await LoteGado.findById(id)
  if (!lote) throw new NotFoundError('Lote não encontrado')
  if (lote.status !== 'ativo') throw new ValidationError('Lote não está ativo', 'LOTE_NAO_ATIVO')

  const now = new Date()

  // Close current area in history
  if (lote.area) {
    const last = lote.historicoPosicao[lote.historicoPosicao.length - 1]
    if (last && !last.dataSaida) {
      last.dataSaida = now
    }
  }

  if (novaAreaId) {
    const area = await AreaAgro.findById(novaAreaId).lean()
    if (!area) throw new NotFoundError('Área não encontrada')
    lote.area = new (require('mongoose').Types.ObjectId)(novaAreaId)
    lote.historicoPosicao.push({ area: lote.area, dataEntrada: now } as any)
  } else {
    lote.area = undefined
  }

  await lote.save()
  return lote.populate('fazenda', 'nome')
}

export async function getPesagensAgregadas(loteId: string) {
  const lote = await LoteGado.findById(loteId).lean()
  if (!lote) throw new NotFoundError('Lote não encontrado')

  const rows = await Animal.aggregate([
    { $match: { lote: lote._id } },
    { $unwind: '$pesagens' },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m-%d', date: '$pesagens.data' } },
        pesoMedioKg:  { $avg: '$pesagens.pesoKg' },
        gmdMedio:     { $avg: '$pesagens.gmdDesdeAnterior' },
        totalAnimais: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ])

  return rows.map(r => ({
    data:         r._id as string,
    pesoMedioKg:  +(r.pesoMedioKg as number).toFixed(2),
    gmdMedio:     r.gmdMedio != null ? +(r.gmdMedio as number).toFixed(4) : null,
    totalAnimais: r.totalAnimais as number,
  }))
}

export async function deleteLote(id: string): Promise<void> {
  const lote = await LoteGado.findById(id)
  if (!lote) throw new NotFoundError('Lote não encontrado')

  const { Animal } = require('../models/LoteGado')
  const animaisCount = await Animal.countDocuments({ lote: id })
  if (animaisCount > 0) {
    throw new ValidationError(
      `Não é possível excluir: lote possui ${animaisCount} animal(is) vinculado(s)`,
      'LOTE_HAS_ANIMAIS'
    )
  }

  await lote.deleteOne()
}
