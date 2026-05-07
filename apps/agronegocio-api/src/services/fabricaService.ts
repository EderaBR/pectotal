import { Formulacao, IFormulacao } from '../models/Formulacao'
import { OrdemProducao, IOrdemProducao, VALID_OP_TRANSITIONS, StatusOrdemProducao } from '../models/OrdemProducao'
import { EstoqueItemAgro } from '../models/EstoqueItemAgro'
import { MovimentacaoEstoqueAgro } from '../models/MovimentacaoEstoqueAgro'
import { Fazenda } from '../models/Fazenda'
import { NotFoundError, ValidationError } from '@ederamgmt/shared-auth'

// ─── Auto-number helper ──────────────────────────────────────────────────────

async function gerarNumeroOP(fazendaId: string): Promise<string> {
  const ano = new Date().getFullYear()
  const last = await OrdemProducao.findOne({ fazenda: fazendaId, numero: new RegExp(`^OP-${ano}-`) })
    .sort({ numero: -1 })
    .lean()
  let seq = 1
  if (last?.numero) {
    const parts = last.numero.split('-')
    seq = (parseInt(parts[2] ?? '0', 10) || 0) + 1
  }
  return `OP-${ano}-${String(seq).padStart(4, '0')}`
}

// ─── Formulacao CRUD ─────────────────────────────────────────────────────────

export async function createFormulacao(data: {
  fazenda: string
  nome: string
  descricao?: string
  tipoRacao: 'volumoso' | 'concentrado' | 'nucleo' | 'mistura_total' | 'proteinado' | 'insumo_processado'
  categoriaDestino?: string
  ingredientes: Array<{
    estoqueItemId: string
    percentual: number
    quantidadePor100kg: number
  }>
  perfilNutricional?: Record<string, number | string>
  nivelFornecimentoPV?: number
  criadoPor: string
}): Promise<IFormulacao> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  // Validate ingredientes and enrich with names
  const ingredientesEnriquecidos = []
  let custoEstimadoPorTon = 0

  for (const ing of data.ingredientes) {
    const item = await EstoqueItemAgro.findById(ing.estoqueItemId).lean()
    if (!item) throw new NotFoundError(`Item de estoque não encontrado: ${ing.estoqueItemId}`)
    ingredientesEnriquecidos.push({
      estoqueItemId: ing.estoqueItemId,
      nomeItem: item.nome,
      percentual: ing.percentual,
      quantidadePor100kg: ing.quantidadePor100kg,
    })
    // Cost per ton = (kg per 100kg) * 10 * cost per kg
    custoEstimadoPorTon += ing.quantidadePor100kg * 10 * item.custoMedioUnitario
  }

  const formulacao = await Formulacao.create({
    ...data,
    ingredientes: ingredientesEnriquecidos,
    custoEstimadoPorTon: +custoEstimadoPorTon.toFixed(2),
  })

  // Create (or find) the finished-product estoque item for this formulação
  const produtoFinal = await findOrCreateProdutoFinal(String(data.fazenda), formulacao.nome, String(formulacao._id))
  formulacao.produtoFinalItemId = produtoFinal._id as any
  await formulacao.save()

  return formulacao
}

/** Find-or-create the nutricional_acabado estoque item linked to a formulação.
 *  Searches by name only (unique index is {fazenda, nome}) to avoid duplicate-key
 *  errors when an item with the same name already exists under a different natureza. */
async function findOrCreateProdutoFinal(fazendaId: string, nome: string, _formulacaoId: string) {
  let item = await EstoqueItemAgro.findOne({ fazenda: fazendaId, nome })
  if (!item) {
    item = await EstoqueItemAgro.create({
      fazenda: fazendaId,
      nome,
      natureza: 'nutricional_acabado',
      unidade: 'kg',
      modoDosagem: 'total',
    })
  }
  return item
}

export async function listFormulacoes(fazendaId: string, ativo = true) {
  const formulacoes = await Formulacao.find({ fazenda: fazendaId, ativo })
    .sort({ nome: 1 })
    .lean()

  // Always recalculate custoEstimadoPorTon from live estoque costs
  // (stored value goes stale whenever an insumo receives a new entrada)
  if (formulacoes.length > 0) {
    const allItemIds = [...new Set(formulacoes.flatMap(f => f.ingredientes.map(i => String(i.estoqueItemId))))]
    if (allItemIds.length > 0) {
      const items = await EstoqueItemAgro.find({ _id: { $in: allItemIds } }).lean()
      const itemMap = new Map(items.map(i => [String(i._id), i]))
      for (const f of formulacoes) {
        if (f.ingredientes.length === 0) continue
        let custo = 0
        for (const ing of f.ingredientes) {
          const item = itemMap.get(String(ing.estoqueItemId))
          const custoRef = item && item.custoMedioUnitario > 0 ? item.custoMedioUnitario : (item?.custoEstimado ?? 0)
          custo += ing.quantidadePor100kg * 10 * custoRef
        }
        f.custoEstimadoPorTon = +custo.toFixed(2)
        // Persist so ORDER confirmations and other reads see fresh cost too
        await Formulacao.updateOne({ _id: f._id }, { $set: { custoEstimadoPorTon: f.custoEstimadoPorTon } })
      }
    }
  }

  return formulacoes
}

export async function getFormulacaoById(id: string) {
  const f = await Formulacao.findById(id).lean()
  if (!f) throw new NotFoundError('Formulação não encontrada')
  return f
}

export async function updateFormulacao(id: string, data: Partial<{
  nome: string
  descricao: string
  tipoRacao: string
  perfilNutricional: Record<string, number | string>
  nivelFornecimentoPV: number
  ativo: boolean
  ingredientes: Array<{ estoqueItemId: string; percentual: number; quantidadePor100kg: number }>
}>) {
  const update: Record<string, unknown> = { ...data }

  if (data.ingredientes) {
    const ingredientesEnriquecidos = []
    let custoEstimadoPorTon = 0
    for (const ing of data.ingredientes) {
      const item = await EstoqueItemAgro.findById(ing.estoqueItemId).lean()
      if (!item) throw new NotFoundError(`Item de estoque não encontrado: ${ing.estoqueItemId}`)
      ingredientesEnriquecidos.push({
        estoqueItemId: ing.estoqueItemId,
        nomeItem: item.nome,
        percentual: ing.percentual,
        quantidadePor100kg: ing.quantidadePor100kg,
      })
      const custoRef = item.custoMedioUnitario > 0 ? item.custoMedioUnitario : (item.custoEstimado ?? 0)
      custoEstimadoPorTon += ing.quantidadePor100kg * 10 * custoRef
    }
    update.ingredientes = ingredientesEnriquecidos
    update.custoEstimadoPorTon = +custoEstimadoPorTon.toFixed(2)
  }

  const f = await Formulacao.findByIdAndUpdate(id, { $set: update }, { new: true, runValidators: true })
  if (!f) throw new NotFoundError('Formulação não encontrada')

  // Sync product item name if nome changed, or backfill if missing
  if (data.nome || !f.produtoFinalItemId) {
    const produtoFinal = await findOrCreateProdutoFinal(String(f.fazenda), f.nome, String(f._id))
    if (data.nome) {
      await EstoqueItemAgro.updateOne({ _id: produtoFinal._id }, { $set: { nome: f.nome } })
    }
    if (!f.produtoFinalItemId) {
      await Formulacao.updateOne({ _id: f._id }, { $set: { produtoFinalItemId: produtoFinal._id } })
    }
  }

  return f
}

// ─── Ordem de Produção ───────────────────────────────────────────────────────

export async function createOrdemProducao(data: {
  fazenda: string
  formulacaoId: string
  quantidadePlanejadaKg: number
  dataPrevisaoProducao?: Date
  lotesAlimentados?: string[]
  observacoes?: string
  criadoPor: string
}): Promise<IOrdemProducao> {
  const fazenda = await Fazenda.findById(data.fazenda).lean()
  if (!fazenda) throw new NotFoundError('Fazenda não encontrada')

  const formulacao = await Formulacao.findById(data.formulacaoId).lean()
  if (!formulacao) throw new NotFoundError('Formulação não encontrada')

  const numero = await gerarNumeroOP(data.fazenda)
  const fator = data.quantidadePlanejadaKg / 100

  const ingredientesSnapshot = formulacao.ingredientes.map(ing => ({
    estoqueItemId: ing.estoqueItemId,
    nomeItem: ing.nomeItem,
    quantidadeNecessariaKg: +(ing.quantidadePor100kg * fator).toFixed(3),
  }))

  return OrdemProducao.create({
    fazenda: data.fazenda,
    numero,
    formulacao: data.formulacaoId,
    formulacaoNome: formulacao.nome,
    quantidadePlanejadaKg: data.quantidadePlanejadaKg,
    statusAtual: 'rascunho',
    ingredientesSnapshot,
    dataPrevisaoProducao: data.dataPrevisaoProducao,
    lotesAlimentados: data.lotesAlimentados,
    observacoes: data.observacoes,
    criadoPor: data.criadoPor,
  })
}

export async function listOrdensProducao(filters: {
  fazendaId?: string
  statusAtual?: string
  page?: number
  limit?: number
}) {
  const { fazendaId, statusAtual, page = 1, limit = 20 } = filters
  const query: Record<string, unknown> = {}
  if (fazendaId) query.fazenda = fazendaId
  if (statusAtual) query.statusAtual = statusAtual

  const [data, total] = await Promise.all([
    OrdemProducao.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    OrdemProducao.countDocuments(query),
  ])

  return { data, total, page, limit }
}

export async function getOrdemProducaoById(id: string) {
  const op = await OrdemProducao.findById(id).lean()
  if (!op) throw new NotFoundError('Ordem de produção não encontrada')
  return op
}

export async function confirmarOP(opId: string): Promise<IOrdemProducao> {
  const op = await OrdemProducao.findById(opId)
  if (!op) throw new NotFoundError('Ordem de produção não encontrada')

  if (!VALID_OP_TRANSITIONS[op.statusAtual].includes('confirmada')) {
    throw new ValidationError('OP não pode ser confirmada no status atual', 'TRANSICAO_INVALIDA')
  }

  // Reserve stock for each ingredient
  let custoTotal = 0
  for (const ing of op.ingredientesSnapshot) {
    const item = await EstoqueItemAgro.findById(ing.estoqueItemId)
    if (!item) throw new NotFoundError(`Item não encontrado: ${ing.nomeItem}`)

    const disponivel = item.quantidadeAtual - item.quantidadeReservada
    if (disponivel < ing.quantidadeNecessariaKg) {
      throw new ValidationError(
        `Estoque insuficiente para ${ing.nomeItem}: disponível ${disponivel.toFixed(2)} kg, necessário ${ing.quantidadeNecessariaKg} kg`,
        'ESTOQUE_INSUFICIENTE'
      )
    }

    item.quantidadeReservada += ing.quantidadeNecessariaKg
    await item.save()

    await MovimentacaoEstoqueAgro.create({
      fazenda: op.fazenda,
      item: item._id,
      tipoMovimentacao: 'reserva',
      origem: 'ordem_producao',
      origemId: op._id,
      quantidade: ing.quantidadeNecessariaKg,
      saldoApos: item.quantidadeAtual,
    })

    ing.quantidadeReservadaKg = ing.quantidadeNecessariaKg
    ing.custoUnitario = item.custoMedioUnitario
    custoTotal += ing.quantidadeNecessariaKg * item.custoMedioUnitario
  }

  op.statusAtual = 'confirmada'
  op.custoTotalMateriaPrima = +custoTotal.toFixed(2)
  op.custoPorKg = op.quantidadePlanejadaKg > 0
    ? +(custoTotal / op.quantidadePlanejadaKg).toFixed(4)
    : 0

  await op.save()
  return op
}

export async function iniciarOP(opId: string): Promise<IOrdemProducao> {
  const op = await OrdemProducao.findById(opId)
  if (!op) throw new NotFoundError('Ordem de produção não encontrada')
  if (!VALID_OP_TRANSITIONS[op.statusAtual].includes('em_producao')) {
    throw new ValidationError('OP não pode ser iniciada no status atual', 'TRANSICAO_INVALIDA')
  }
  op.statusAtual = 'em_producao'
  await op.save()
  return op
}

export async function concluirOP(
  opId: string,
  quantidadeProduzidaKg: number,
  criadoPorId: string,
  criadoPorPerfil?: string
): Promise<IOrdemProducao> {
  const op = await OrdemProducao.findById(opId)
  if (!op) throw new NotFoundError('Ordem de produção não encontrada')

  const permitido = VALID_OP_TRANSITIONS[op.statusAtual]
  if (!permitido.includes('concluida')) {
    throw new ValidationError('OP não pode ser concluída no status atual', 'TRANSICAO_INVALIDA')
  }

  // Resolve finished-product item BEFORE debiting, so any failure aborts cleanly
  const formulacao = await Formulacao.findById(op.formulacao)
  if (!formulacao) throw new NotFoundError('Formulação da OP não encontrada')

  if (!formulacao.produtoFinalItemId) {
    const prodItem = await findOrCreateProdutoFinal(String(op.fazenda), formulacao.nome, String(formulacao._id))
    formulacao.produtoFinalItemId = prodItem._id as any
    await formulacao.save()
  }

  const produtoItem = await EstoqueItemAgro.findById(formulacao.produtoFinalItemId)
  if (!produtoItem) throw new NotFoundError('Item de estoque do produto acabado não encontrado')

  // Debit actual materials used (proportional if quantity differs)
  const fatorReal = quantidadeProduzidaKg / op.quantidadePlanejadaKg
  let custoReal = 0

  for (const ing of op.ingredientesSnapshot) {
    const item = await EstoqueItemAgro.findById(ing.estoqueItemId)
    if (!item) continue

    const qtdReal = +(ing.quantidadeNecessariaKg * fatorReal).toFixed(3)

    item.quantidadeReservada = Math.max(0, item.quantidadeReservada - (ing.quantidadeReservadaKg ?? ing.quantidadeNecessariaKg))
    item.quantidadeAtual = Math.max(0, item.quantidadeAtual - qtdReal)
    await item.save()

    await MovimentacaoEstoqueAgro.create({
      fazenda: op.fazenda,
      item: item._id,
      tipoMovimentacao: 'saida',
      origem: 'ordem_producao',
      origemId: op._id,
      quantidade: qtdReal,
      custoUnitario: item.custoMedioUnitario,
      custoTotal: qtdReal * item.custoMedioUnitario,
      saldoApos: item.quantidadeAtual,
      criadoPor: criadoPorId,
    })

    custoReal += qtdReal * item.custoMedioUnitario
  }

  const custoPorKg = quantidadeProduzidaKg > 0 ? +(custoReal / quantidadeProduzidaKg).toFixed(4) : 0

  // Credit finished product to estoque
  const totalAtualValue = produtoItem.quantidadeAtual * produtoItem.custoMedioUnitario
  const novaQtd = produtoItem.quantidadeAtual + quantidadeProduzidaKg
  produtoItem.custoMedioUnitario = novaQtd > 0
    ? (totalAtualValue + quantidadeProduzidaKg * +custoPorKg) / novaQtd
    : +custoPorKg
  produtoItem.quantidadeAtual = novaQtd
  await produtoItem.save()

  await MovimentacaoEstoqueAgro.create({
    fazenda: op.fazenda,
    item: produtoItem._id,
    tipoMovimentacao: 'entrada',
    origem: 'ordem_producao',
    origemId: op._id,
    quantidade: quantidadeProduzidaKg,
    custoUnitario: +custoPorKg,
    custoTotal: quantidadeProduzidaKg * +custoPorKg,
    saldoApos: produtoItem.quantidadeAtual,
    criadoPor: criadoPorId,
  })

  op.statusAtual = 'concluida'
  op.quantidadeProduzidaKg = quantidadeProduzidaKg
  op.dataConclusao = new Date()
  op.custoTotalMateriaPrima = +custoReal.toFixed(2)
  op.custoPorKg = +custoPorKg
  await op.save()

  return op
}

export async function cancelarOP(opId: string): Promise<IOrdemProducao> {
  const op = await OrdemProducao.findById(opId)
  if (!op) throw new NotFoundError('Ordem de produção não encontrada')

  if (!VALID_OP_TRANSITIONS[op.statusAtual].includes('cancelada')) {
    throw new ValidationError('OP não pode ser cancelada no status atual', 'TRANSICAO_INVALIDA')
  }

  // Release any reservations
  if (op.statusAtual === 'confirmada') {
    for (const ing of op.ingredientesSnapshot) {
      const item = await EstoqueItemAgro.findById(ing.estoqueItemId)
      if (item && ing.quantidadeReservadaKg) {
        item.quantidadeReservada = Math.max(0, item.quantidadeReservada - ing.quantidadeReservadaKg)
        await item.save()
      }
    }
  }

  op.statusAtual = 'cancelada'
  await op.save()
  return op
}

export async function calcularNecessidadeEstoque(formulacaoId: string, quantidadeKg: number) {
  const formulacao = await Formulacao.findById(formulacaoId).lean()
  if (!formulacao) throw new NotFoundError('Formulação não encontrada')

  const fator = quantidadeKg / 100
  const resultado = []

  for (const ing of formulacao.ingredientes) {
    const item = await EstoqueItemAgro.findById(ing.estoqueItemId).lean()
    const necessario = +(ing.quantidadePor100kg * fator).toFixed(3)
    const disponivel = item ? item.quantidadeAtual - item.quantidadeReservada : 0
    resultado.push({
      nomeItem: ing.nomeItem,
      estoqueItemId: ing.estoqueItemId,
      necessario,
      disponivel: +disponivel.toFixed(3),
      suficiente: disponivel >= necessario,
      faltante: Math.max(0, +(necessario - disponivel).toFixed(3)),
    })
  }

  return resultado
}
