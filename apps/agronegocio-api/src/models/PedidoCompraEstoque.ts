import { Schema, model, Document, Types } from 'mongoose'

export type StatusPedidoCompra = 'pendente' | 'recebido' | 'cancelado'

export interface IItemPedidoCompra {
  estoqueItemId: Types.ObjectId
  estoqueItemNome: string   // snapshot — preserva o nome mesmo se o item for renomeado depois
  unidade: string           // snapshot
  quantidadeSolicitada: number
  custoUnitarioEsperado: number
  // Preenchidos só na confirmação de recebimento (podem diferir do pedido —
  // entrega parcial, reajuste de preço do fornecedor, etc.)
  quantidadeRecebida?: number
  custoUnitarioReal?: number
}

export interface IPedidoCompraEstoque extends Document {
  fazenda: Types.ObjectId
  data: Date                 // data do pedido
  dataRecebimento?: Date     // data da confirmação de recebimento
  fornecedor?: Types.ObjectId
  itens: IItemPedidoCompra[]
  frete: number
  extras: number
  valorTotal: number         // estimado no pedido; reconciliado com o real na confirmação
  status: StatusPedidoCompra
  notaFiscal?: string
  observacao?: string
  despesaId?: Types.ObjectId // lançada já no pedido (o compromisso financeiro é imediato)
  criadoPor: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const ItemPedidoCompraSchema = new Schema<IItemPedidoCompra>(
  {
    estoqueItemId:  { type: Schema.Types.ObjectId, ref: 'EstoqueItemAgro', required: true },
    estoqueItemNome: { type: String, required: true },
    unidade:         { type: String, required: true },
    quantidadeSolicitada:  { type: Number, required: true, min: 0 },
    custoUnitarioEsperado: { type: Number, required: true, min: 0 },
    quantidadeRecebida:    { type: Number, min: 0 },
    custoUnitarioReal:     { type: Number, min: 0 },
  },
  { _id: false }
)

const PedidoCompraEstoqueSchema = new Schema<IPedidoCompraEstoque>(
  {
    fazenda:        { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    data:           { type: Date, required: true },
    dataRecebimento: { type: Date },
    fornecedor:     { type: Schema.Types.ObjectId, ref: 'Fornecedor' },
    itens:          { type: [ItemPedidoCompraSchema], default: [] },
    frete:          { type: Number, default: 0, min: 0 },
    extras:         { type: Number, default: 0, min: 0 },
    valorTotal:     { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['pendente', 'recebido', 'cancelado'],
      default: 'pendente',
    },
    notaFiscal:  { type: String, trim: true },
    observacao:  { type: String },
    despesaId:   { type: Schema.Types.ObjectId, ref: 'Despesa' },
    criadoPor:   { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true }
)

PedidoCompraEstoqueSchema.index({ fazenda: 1, data: -1 })
PedidoCompraEstoqueSchema.index({ fazenda: 1, status: 1 })

export const PedidoCompraEstoque = model<IPedidoCompraEstoque>('PedidoCompraEstoque', PedidoCompraEstoqueSchema)
