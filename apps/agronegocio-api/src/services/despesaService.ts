import { Despesa, IDespesa, DespesaStatusAprovacao } from '../models/Despesa'
import { CategoriaDespesa, ICategoriaDespesa } from '../models/CategoriaDespesa'
import { EstoqueItemAgro } from '../models/EstoqueItemAgro'
import { MovimentacaoEstoqueAgro } from '../models/MovimentacaoEstoqueAgro'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'
import { log } from './historicoService'
import { registrarEntrada } from './estoqueItemAgroService'
import { CreateDespesaFromImportDto } from '@ederamgmt/shared-types'

export interface ItemEstoqueInput {
  estoqueItemId: string
  quantidade: number
  custoUnitario: number
}

export interface CreateDespesaData {
  centroCusto?: { tipo: 'proprietario' | 'fazenda' | 'lote'; entidadeId: string }
  dataTransacao: string
  categoriaId: string
  fornecedor?: string
  valorTotal: number
  descricao: string
  formaPagamento: 'pix' | 'cartao_corporativo' | 'cartao_pessoal' | 'dinheiro' | 'outro'
  anexoUrl?: string
  usuarioResponsavelId: string
  /** PerfilAgro values: proprietario=auto-approve */
  usuarioPerfil?: string
  itensEstoque?: ItemEstoqueInput[]
}

export interface UpdateDespesaData {
  dataTransacao?: string
  categoriaId?: string
  fornecedor?: string
  valorTotal?: number
  descricao?: string
  formaPagamento?: 'pix' | 'cartao_corporativo' | 'cartao_pessoal' | 'dinheiro' | 'outro'
  anexoUrl?: string
  centroCusto?: { tipo: 'proprietario' | 'fazenda' | 'lote'; entidadeId: string }
  itensEstoque?: ItemEstoqueInput[]
}

export interface ListDespesasFilters {
  statusAprovacao?: DespesaStatusAprovacao
  categoriaId?: string
  fornecedor?: string
  descricao?: string
  from?: string
  to?: string
  centroCustoTipo?: string
  centroCustoEntidadeId?: string
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
  page?: number
  limit?: number
}

const DESPESA_SORT_WHITELIST = ['dataTransacao', 'valorTotal', 'categoriaNome', 'fornecedor', 'statusAprovacao', 'createdAt']

/** Resolves itensEstoque inputs into denormalized snapshot + calls registrarEntrada for each. */
async function processarItensEstoque(
  despesaId: string,
  itens: ItemEstoqueInput[],
  criadoPorId: string,
): Promise<void> {
  const snapshot = []
  for (const item of itens) {
    const estoqueItem = await EstoqueItemAgro.findById(item.estoqueItemId).lean()
    if (!estoqueItem) throw new NotFoundError(`Item de estoque não encontrado: ${item.estoqueItemId}`)
    snapshot.push({
      estoqueItemId: estoqueItem._id,
      estoqueItemNome: estoqueItem.nome,
      quantidade: item.quantidade,
      custoUnitario: item.custoUnitario,
      custoTotal: item.quantidade * item.custoUnitario,
    })
    await registrarEntrada(item.estoqueItemId, item.quantidade, item.custoUnitario, despesaId, criadoPorId)
  }
  await Despesa.findByIdAndUpdate(despesaId, {
    $set: { itensEstoque: snapshot, estoqueProcessado: true },
  })
}

export async function createDespesa(data: CreateDespesaData): Promise<IDespesa> {
  const categoria = await CategoriaDespesa.findById(data.categoriaId)
  if (!categoria || !categoria.ativo) throw new NotFoundError('Categoria não encontrada')

  // proprietario perfil auto-approves
  const isProprietario = data.usuarioPerfil === 'proprietario'
  const statusAprovacao: DespesaStatusAprovacao = isProprietario ? 'aprovado' : 'pendente'

  const despesa = await Despesa.create({
    usuarioResponsavel: data.usuarioResponsavelId,
    centroCusto: data.centroCusto,
    aprovadoPor: isProprietario ? data.usuarioResponsavelId : undefined,
    statusAprovacao,
    dataTransacao: new Date(data.dataTransacao),
    categoriaId: data.categoriaId,
    categoriaNome: categoria.nome,
    fornecedor: data.fornecedor,
    valorTotal: data.valorTotal,
    descricao: data.descricao,
    formaPagamento: data.formaPagamento,
    anexoUrl: data.anexoUrl,
    unidadeNegocio: 'agronegocio',
  })

  await log({
    entidade: 'despesa',
    entidadeId: String(despesa._id),
    acao: 'criada',
    descricao: `Despesa criada: ${data.fornecedor ?? data.descricao} — R$ ${data.valorTotal.toFixed(2)}`,
    usuario: data.usuarioResponsavelId,
  })

  if (data.itensEstoque && data.itensEstoque.length > 0) {
    await processarItensEstoque(String(despesa._id), data.itensEstoque, data.usuarioResponsavelId)
  }

  return Despesa.findById(despesa._id).lean() as unknown as IDespesa
}

export async function createDespesaFromImport(dto: CreateDespesaFromImportDto): Promise<IDespesa> {
  // Find or use a default category
  let categoriaId: string
  let categoriaNome: string

  const resolvedCat = dto.categoriaId
    ? await CategoriaDespesa.findOne({ _id: dto.categoriaId, ativo: { $ne: false } })
    : null

  if (resolvedCat) {
    categoriaId = String(resolvedCat._id)
    categoriaNome = resolvedCat.nome
  } else {
    // Fall back to default import category (also handles stale/cross-BU categoriaId)
    let defaultCat = await CategoriaDespesa.findOne({ nome: 'Importação Extrato', unidadeNegocio: 'agronegocio' })
    if (!defaultCat) {
      defaultCat = await CategoriaDespesa.create({
        nome: 'Importação Extrato',
        unidadeNegocio: 'agronegocio',
      })
    }
    categoriaId = String(defaultCat._id)
    categoriaNome = defaultCat.nome
  }

  const despesa = await Despesa.create({
    usuarioResponsavel: dto.userId,
    aprovadoPor: dto.userId,
    statusAprovacao: 'aprovado',
    dataTransacao: new Date(dto.dataTransacao),
    categoriaId,
    categoriaNome,
    fornecedor: dto.fornecedor,
    valorTotal: dto.valorTotal,
    descricao: dto.descricao,
    formaPagamento: (dto.formaPagamento as IDespesa['formaPagamento']) ?? 'outro',
    transacaoBancoId: dto.contaBancoTransacaoId,
    unidadeNegocio: 'agronegocio',
    ...(dto.centroCustoId ? { centroCustoId: dto.centroCustoId, centroCustoNome: dto.centroCustoNome ?? '' } : {}),
  })

  await log({
    entidade: 'despesa',
    entidadeId: String(despesa._id),
    acao: 'importada',
    descricao: `Despesa importada via extrato: ${dto.descricao} — R$ ${dto.valorTotal.toFixed(2)}`,
    usuario: dto.userId,
  })

  return despesa
}

export async function listDespesas(filters: ListDespesasFilters = {}): Promise<{
  data: IDespesa[]
  total: number
  totalValor: number
  page: number
  limit: number
}> {
  const {
    statusAprovacao, categoriaId, fornecedor, descricao, from, to,
    centroCustoTipo, centroCustoEntidadeId,
    sortBy = 'dataTransacao', sortOrder = 'desc', page = 1, limit = 20,
  } = filters

  const query: Record<string, unknown> = { arquivado: { $ne: true }, unidadeNegocio: 'agronegocio' }
  if (statusAprovacao) query.statusAprovacao = statusAprovacao
  if (categoriaId) query.categoriaId = categoriaId
  if (fornecedor) query.fornecedor = { $regex: fornecedor, $options: 'i' }
  if (descricao) query.descricao = { $regex: descricao, $options: 'i' }
  if (centroCustoTipo) query['centroCusto.tipo'] = centroCustoTipo
  if (centroCustoEntidadeId) query['centroCusto.entidadeId'] = centroCustoEntidadeId
  if (from || to) {
    const dateRange: Record<string, Date> = {}
    if (from) dateRange.$gte = new Date(from)
    if (to) dateRange.$lte = new Date(to + 'T23:59:59.999Z')
    query.dataTransacao = dateRange
  }

  const sortField = DESPESA_SORT_WHITELIST.includes(sortBy) ? sortBy : 'dataTransacao'
  const sortDir = sortOrder === 'asc' ? 1 : -1

  const excludedCats = await CategoriaDespesa.find({ excluirDeRelatorios: true, unidadeNegocio: 'agronegocio' }).select('_id').lean()
  const excludedIds = excludedCats.map(c => c._id)
  const totalValorQuery = excludedIds.length ? { $and: [query, { categoriaId: { $nin: excludedIds } }] } : query

  const [data, total, agg] = await Promise.all([
    Despesa.find(query)
      .populate('categoriaId', 'nome')
      .skip((page - 1) * limit)
      .limit(limit)
      .sort({ [sortField]: sortDir })
      .lean() as unknown as Promise<IDespesa[]>,
    Despesa.countDocuments(query),
    Despesa.aggregate([{ $match: totalValorQuery }, { $group: { _id: null, totalValor: { $sum: '$valorTotal' } } }]),
  ])

  return { data, total, totalValor: agg[0]?.totalValor ?? 0, page, limit }
}

export async function getDespesaById(id: string): Promise<IDespesa> {
  const despesa = await Despesa.findById(id)
    .populate('categoriaId', 'nome')
    .lean() as unknown as IDespesa | null
  if (!despesa) throw new NotFoundError('Despesa não encontrada')
  return despesa
}

export async function updateDespesa(id: string, data: UpdateDespesaData, userId: string, userPerfil?: string): Promise<IDespesa> {
  const despesa = await Despesa.findById(id)
  if (!despesa) throw new NotFoundError('Despesa não encontrada')
  const canEditApproved = userPerfil === 'proprietario' || userPerfil === 'gestor'
  if (despesa.statusAprovacao === 'aprovado' && !canEditApproved) {
    throw new ValidationError('Despesa aprovada não pode ser editada', 'CANNOT_EDIT_APPROVED')
  }

  const update: Record<string, unknown> = {}
  if (data.dataTransacao) update.dataTransacao = new Date(data.dataTransacao)
  if (data.categoriaId) {
    const categoria = await CategoriaDespesa.findById(data.categoriaId)
    if (!categoria || !categoria.ativo) throw new NotFoundError('Categoria não encontrada')
    update.categoriaId = data.categoriaId
    update.categoriaNome = categoria.nome
  }
  if (data.fornecedor !== undefined) update.fornecedor = data.fornecedor
  if (data.valorTotal !== undefined) update.valorTotal = data.valorTotal
  if (data.descricao !== undefined) update.descricao = data.descricao
  if (data.formaPagamento !== undefined) update.formaPagamento = data.formaPagamento
  if (data.anexoUrl !== undefined) update.anexoUrl = data.anexoUrl
  if (data.centroCusto) update.centroCusto = data.centroCusto

  const updated = await Despesa.findByIdAndUpdate(id, { $set: update }, { new: true, runValidators: true })
  if (!updated) throw new NotFoundError('Despesa não encontrada')

  // Process stock items if provided and not yet processed
  if (data.itensEstoque && data.itensEstoque.length > 0 && !despesa.estoqueProcessado) {
    await processarItensEstoque(id, data.itensEstoque, userId)
  }

  await log({
    entidade: 'despesa',
    entidadeId: id,
    acao: 'atualizada',
    descricao: `Despesa atualizada`,
    usuario: userId,
  })

  return Despesa.findById(id).lean() as unknown as IDespesa
}

export async function aprovarDespesa(id: string, userId: string): Promise<IDespesa> {
  const despesa = await Despesa.findById(id)
  if (!despesa) throw new NotFoundError('Despesa não encontrada')
  if (despesa.statusAprovacao === 'aprovado') return despesa

  despesa.statusAprovacao = 'aprovado'
  despesa.aprovadoPor = userId as any
  despesa.observacaoRejeicao = undefined
  await despesa.save()

  await log({
    entidade: 'despesa',
    entidadeId: id,
    acao: 'aprovada',
    descricao: `Despesa aprovada`,
    usuario: userId,
  })

  return despesa
}

export async function rejeitarDespesa(id: string, userId: string, observacao?: string): Promise<IDespesa> {
  const despesa = await Despesa.findById(id)
  if (!despesa) throw new NotFoundError('Despesa não encontrada')
  if (despesa.statusAprovacao === 'rejeitado') return despesa

  despesa.statusAprovacao = 'rejeitado'
  despesa.observacaoRejeicao = observacao
  await despesa.save()

  await log({
    entidade: 'despesa',
    entidadeId: id,
    acao: 'rejeitada',
    descricao: `Despesa rejeitada${observacao ? `: ${observacao}` : ''}`,
    usuario: userId,
  })

  return despesa
}

export async function deleteDespesa(id: string, userPerfil?: string): Promise<void> {
  const despesa = await Despesa.findById(id)
  if (!despesa) throw new NotFoundError('Despesa não encontrada')
  const isProprietario = userPerfil === 'proprietario'
  if (despesa.statusAprovacao === 'aprovado' && !isProprietario) {
    throw new ValidationError('Despesa aprovada não pode ser excluída', 'CANNOT_DELETE_APPROVED')
  }
  await despesa.deleteOne()
}

// ─── CategoriaDespesa CRUD ───────────────────────────────────────────────────

export async function listCategorias(): Promise<ICategoriaDespesa[]> {
  return CategoriaDespesa.find({ unidadeNegocio: 'agronegocio' })
    .sort({ nome: 1 })
    .lean() as unknown as ICategoriaDespesa[]
}

export async function createCategoria(nome: string): Promise<ICategoriaDespesa> {
  const existing = await CategoriaDespesa.findOne({
    nome: { $regex: `^${nome}$`, $options: 'i' },
    unidadeNegocio: 'agronegocio',
  })
  if (existing) throw new ValidationError('Categoria já existe', 'CATEGORIA_DUPLICATE')
  return CategoriaDespesa.create({ nome, unidadeNegocio: 'agronegocio' })
}

export async function updateCategoria(id: string, data: { nome: string; excluirDeRelatorios?: boolean }): Promise<ICategoriaDespesa> {
  const categoria = await CategoriaDespesa.findById(id)
  if (!categoria) throw new NotFoundError('Categoria não encontrada')

  const oldNome = categoria.nome
  categoria.nome = data.nome
  if (data.excluirDeRelatorios !== undefined) {
    categoria.excluirDeRelatorios = data.excluirDeRelatorios
  }
  await categoria.save()

  // Update all despesas with this category name
  if (oldNome !== data.nome) {
    await Despesa.updateMany({ categoriaId: id }, { $set: { categoriaNome: data.nome } })
  }

  return categoria
}

/**
 * Estorna o vínculo de uma despesa ao estoque.
 * Recalcula quantidadeAtual e custoMedioUnitario de cada item afetado
 * via replay de todos os movimentos restantes (excluindo os desta despesa).
 */
export async function estornarItensEstoque(despesaId: string): Promise<IDespesa> {
  const despesa = await Despesa.findById(despesaId)
  if (!despesa) throw new NotFoundError('Despesa não encontrada')
  if (!despesa.estoqueProcessado) throw new ValidationError('Esta despesa não possui estoque vinculado')

  // Find all movements originating from this despesa
  const despesaMovs = await MovimentacaoEstoqueAgro.find({ origemId: despesaId }).lean()
  if (despesaMovs.length === 0) {
    // Nothing to reverse — just reset the flag
    return Despesa.findByIdAndUpdate(despesaId, { $set: { estoqueProcessado: false, itensEstoque: [] } }, { new: true }) as Promise<IDespesa>
  }

  const itemIds = [...new Set(despesaMovs.map(m => String(m.item)))]

  for (const itemId of itemIds) {
    const item = await EstoqueItemAgro.findById(itemId)
    if (!item) continue

    const despesaMovIds = new Set(
      despesaMovs.filter(m => String(m.item) === itemId).map(m => String(m._id))
    )

    // Replay all movements for this item excluding the despesa's, in order
    const allMovs = await MovimentacaoEstoqueAgro.find({ item: itemId })
      .sort({ createdAt: 1 })
      .lean()

    let replayQty = 0
    let replayCost = 0

    for (const mov of allMovs) {
      if (despesaMovIds.has(String(mov._id))) continue

      if (mov.tipoMovimentacao === 'entrada') {
        const newQty = replayQty + mov.quantidade
        replayCost = newQty > 0
          ? (replayQty * replayCost + mov.quantidade * (mov.custoUnitario ?? 0)) / newQty
          : (mov.custoUnitario ?? 0)
        replayQty = newQty
      } else if (mov.tipoMovimentacao === 'saida') {
        replayQty = Math.max(0, replayQty - mov.quantidade)
        // custoMedio unchanged on saida
      }
    }

    // Validate — cannot leave stock below reserved amount
    if (replayQty < item.quantidadeReservada) {
      throw new ValidationError(
        `Não é possível estornar: ${item.nome} ficaria com saldo ${replayQty.toFixed(2)} abaixo do reservado (${item.quantidadeReservada.toFixed(2)})`
      )
    }

    item.quantidadeAtual = +replayQty.toFixed(6)
    item.custoMedioUnitario = +replayCost.toFixed(6)
    await item.save()
  }

  // Delete movements originating from this despesa
  await MovimentacaoEstoqueAgro.deleteMany({ origemId: despesaId })

  // Reset the despesa
  const updated = await Despesa.findByIdAndUpdate(
    despesaId,
    { $set: { estoqueProcessado: false, itensEstoque: [] } },
    { new: true }
  )
  return updated as IDespesa
}

export async function deleteCategoria(id: string): Promise<void> {
  const categoria = await CategoriaDespesa.findById(id)
  if (!categoria) throw new NotFoundError('Categoria não encontrada')

  const inUse = await Despesa.exists({ categoriaId: id })
  if (inUse) {
    categoria.ativo = false
    await categoria.save()
    return
  }

  await categoria.deleteOne()
}
