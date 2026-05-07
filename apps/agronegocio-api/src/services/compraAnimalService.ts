import { Types } from 'mongoose'
import { CompraAnimal, ICompraAnimal } from '../models/CompraAnimal'
import { Animal } from '../models/LoteGado'
import { Fazenda } from '../models/Fazenda'
import { Despesa } from '../models/Despesa'
import { CategoriaDespesa } from '../models/CategoriaDespesa'
import { NotFoundError } from '@ederamgmt/shared-auth'

export interface AnimalInputCompra {
  animalId: string
  valorUnitario: number
  destino?: string
}

export interface CreateCompraData {
  fazenda: string
  data: Date
  fazendaOrigem?: string
  fornecedor?: string
  frete?: number
  comissao?: number
  extras?: number
  campoPor: 'cabeca' | 'kg' | 'arroba'
  pesoTotalKg?: number
  arrobasTotais?: number
  animais: AnimalInputCompra[]
  notaFiscal?: string
  observacao?: string
  criadoPorId: string
  criadoPorPerfil?: string
}

export interface ListComprasFilters {
  fazendaId?: string
  animalId?: string
  dataInicio?: string
  dataFim?: string
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

const SORT_WHITELIST = ['data', 'valorTotal', 'createdAt']

export async function createCompra(data: CreateCompraData): Promise<ICompraAnimal> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  if (data.fazendaOrigem) {
    const fo = await Fazenda.findById(data.fazendaOrigem).lean()
    if (!fo) throw new NotFoundError('Fazenda de origem não encontrada')
  }

  // Build animaisSnapshot
  const animaisSnapshot: ICompraAnimal['animaisSnapshot'] = []
  let valorTotal = 0

  for (const ai of data.animais) {
    const animal = await Animal.findById(ai.animalId).lean()
    if (!animal) throw new NotFoundError(`Animal não encontrado: ${ai.animalId}`)

    let custoTotal: number
    if (data.campoPor === 'cabeca') {
      custoTotal = ai.valorUnitario
    } else if (data.campoPor === 'kg') {
      custoTotal = ai.valorUnitario * (animal.pesoEntradaKg ?? 0)
    } else {
      // arroba
      const arrobas = (animal.pesoEntradaKg ?? 0) / 30
      custoTotal = ai.valorUnitario * arrobas
    }

    valorTotal += custoTotal
    animaisSnapshot.push({
      animalId: animal._id,
      brinco: animal.brinco,
      nome: animal.nome,
      raca: animal.raca,
      categoria: animal.categoria,
      valorUnitario: ai.valorUnitario,
      custoTotal,
    })
  }

  const qtd = animaisSnapshot.length
  const frete = data.frete ?? 0
  const comissao = data.comissao ?? 0
  const extras = data.extras ?? 0
  const freteUnitario = qtd > 0 ? frete / qtd : 0
  const rateioUnitario = qtd > 0 ? (frete + comissao + extras) / qtd : 0

  // Add rateio to each animal's custoTotal so valorAquisicao reflects the true all-in cost
  for (const snap of animaisSnapshot) {
    snap.custoTotal = +(snap.custoTotal + rateioUnitario).toFixed(2)
  }

  const compra = await CompraAnimal.create({
    fazenda: data.fazenda,
    data: data.data,
    fazendaOrigem: data.fazendaOrigem,
    fornecedor: data.fornecedor,
    frete,
    comissao,
    extras,
    freteUnitario,
    campoPor: data.campoPor,
    pesoTotalKg: data.pesoTotalKg,
    arrobasTotais: data.arrobasTotais,
    animaisSnapshot,
    valorTotal: valorTotal + frete + comissao + extras,
    notaFiscal: data.notaFiscal,
    observacao: data.observacao,
    criadoPor: data.criadoPorId,
  })

  // Best-effort: update each animal's valorAquisicao with the per-animal cost
  if (animaisSnapshot.length > 0) {
    try {
      for (const snap of animaisSnapshot) {
        await Animal.findByIdAndUpdate(snap.animalId, {
          $set: { valorAquisicao: snap.custoTotal, dataCompra: compra.data },
        })
      }
    } catch (_) { /* best-effort */ }
  }

  // Best-effort: auto-create Despesa
  try {
    let categoria = await CategoriaDespesa.findOne({ nome: 'Compra de Animais', ativo: true })
    if (!categoria) categoria = await CategoriaDespesa.findOne({ ativo: true })

    if (categoria && compra.valorTotal > 0) {
      const despesa = await Despesa.create({
        centroCusto: { tipo: 'fazenda', entidadeId: data.fazenda },
        dataTransacao: data.data,
        categoriaId: categoria._id,
        categoriaNome: categoria.nome,
        descricao: `Compra de animais — ${qtd} cabeça(s)${data.notaFiscal ? ' NF: ' + data.notaFiscal : ''}`,
        valorTotal: compra.valorTotal,
        formaPagamento: 'outro',
        usuarioResponsavel: data.criadoPorId,
        statusAprovacao: data.criadoPorPerfil === 'proprietario' ? 'aprovado' : 'pendente',
      })
      await CompraAnimal.findByIdAndUpdate(compra._id, { despesaId: despesa._id })
    }
  } catch (_) { /* best-effort */ }

  return compra
}

export async function listCompras(filters: ListComprasFilters = {}) {
  const {
    fazendaId, animalId, dataInicio, dataFim,
    page = 1, limit = 20, sortBy = 'data', sortOrder = 'desc',
  } = filters

  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (animalId && Types.ObjectId.isValid(animalId)) query['animaisSnapshot.animalId'] = new Types.ObjectId(animalId)
  if (dataInicio || dataFim) {
    const dateFilter: Record<string, Date> = {}
    if (dataInicio) dateFilter.$gte = new Date(dataInicio)
    if (dataFim)    dateFilter.$lte = new Date(dataFim)
    query.data = dateFilter
  }

  const sortField = SORT_WHITELIST.includes(sortBy) ? sortBy : 'data'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const [data, total] = await Promise.all([
    CompraAnimal.find(query)
      .populate('fazenda', 'nome')
      .populate('fazendaOrigem', 'nome')
      .populate('fornecedor', 'nome')
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    CompraAnimal.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getCompraById(id: string) {
  const compra = await CompraAnimal.findById(id)
    .populate('fazenda', 'nome')
    .populate('fazendaOrigem', 'nome')
    .populate('fornecedor', 'nome')
    .lean()
  if (!compra) throw new NotFoundError('Compra não encontrada')
  return compra
}

export async function deleteCompra(id: string): Promise<void> {
  const compra = await CompraAnimal.findById(id)
  if (!compra) throw new NotFoundError('Compra não encontrada')
  await compra.deleteOne()
}
