import { Schema, model, Document, Types } from 'mongoose'

export type DespesaStatusAprovacao = 'pendente' | 'aprovado' | 'rejeitado'
export type DespesaFormaPagamento = 'pix' | 'cartao_corporativo' | 'cartao_pessoal' | 'dinheiro' | 'outro'
export type CentroCustoTipo = 'proprietario' | 'fazenda' | 'lote'

export interface ICentroCusto {
  tipo: CentroCustoTipo
  entidadeId: Types.ObjectId
}

export interface IItemEstoqueDespesa {
  estoqueItemId: Types.ObjectId
  estoqueItemNome: string
  quantidade: number
  custoUnitario: number
  custoTotal: number
}

export interface IDespesa extends Document {
  usuarioResponsavel: Types.ObjectId
  centroCusto?: ICentroCusto
  centroCustoId?: string
  centroCustoNome?: string
  aprovadoPor?: Types.ObjectId
  statusAprovacao: DespesaStatusAprovacao
  dataTransacao: Date
  categoriaId: Types.ObjectId
  categoriaNome: string
  fornecedor?: string
  valorTotal: number
  descricao: string
  formaPagamento: DespesaFormaPagamento
  anexoUrl?: string
  dataSubmissao: Date
  observacaoRejeicao?: string
  arquivado: boolean
  idempotencyHash?: string
  transacaoBancoId?: string
  unidadeNegocio: 'agronegocio'
  itensEstoque: IItemEstoqueDespesa[]
  estoqueProcessado: boolean
  createdAt: Date
  updatedAt: Date
}

const CentroCustoSchema = new Schema<ICentroCusto>(
  {
    tipo: { type: String, enum: ['proprietario', 'fazenda', 'lote'], required: true },
    entidadeId: { type: Schema.Types.ObjectId, required: true },
  },
  { _id: false }
)

const ItemEstoqueSchema = new Schema<IItemEstoqueDespesa>(
  {
    estoqueItemId: { type: Schema.Types.ObjectId, ref: 'EstoqueItemAgro', required: true },
    estoqueItemNome: { type: String, required: true },
    quantidade:    { type: Number, required: true, min: 0 },
    custoUnitario: { type: Number, required: true, min: 0 },
    custoTotal:    { type: Number, required: true, min: 0 },
  },
  { _id: false }
)

const DespesaSchema = new Schema<IDespesa>(
  {
    usuarioResponsavel: { type: Schema.Types.ObjectId, required: true },
    centroCusto: { type: CentroCustoSchema, required: false },
    aprovadoPor: { type: Schema.Types.ObjectId, required: false },
    statusAprovacao: {
      type: String,
      enum: ['pendente', 'aprovado', 'rejeitado'],
      default: 'pendente',
    },
    dataTransacao: { type: Date, required: true },
    categoriaId: { type: Schema.Types.ObjectId, ref: 'CategoriaDespesa', required: true },
    categoriaNome: { type: String, required: true, trim: true },
    fornecedor: { type: String, trim: true },
    valorTotal: { type: Number, required: true, min: 0.01 },
    descricao: { type: String, default: '', trim: true },
    formaPagamento: {
      type: String,
      enum: ['pix', 'cartao_corporativo', 'cartao_pessoal', 'dinheiro', 'outro'],
      required: true,
    },
    anexoUrl: { type: String, trim: true },
    dataSubmissao: { type: Date, default: () => new Date() },
    observacaoRejeicao: { type: String, trim: true },
    arquivado: { type: Boolean, default: false },
    idempotencyHash: { type: String, sparse: true, index: true },
    centroCustoId:   { type: String },
    centroCustoNome: { type: String, trim: true },
    transacaoBancoId: { type: String, sparse: true, unique: true },
    unidadeNegocio: {
      type: String,
      enum: ['agronegocio'],
      default: 'agronegocio',
    },
    itensEstoque:      { type: [ItemEstoqueSchema], default: [] },
    estoqueProcessado: { type: Boolean, default: false },
  },
  { timestamps: true }
)

DespesaSchema.index({ statusAprovacao: 1, dataTransacao: -1 })
DespesaSchema.index({ 'centroCusto.tipo': 1, 'centroCusto.entidadeId': 1 })

export const Despesa = model<IDespesa>('Despesa', DespesaSchema)
