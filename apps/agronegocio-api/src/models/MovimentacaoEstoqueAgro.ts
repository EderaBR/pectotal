/**
 * MovimentacaoEstoqueAgro — movement history for stock items.
 */
import { Schema, model, Document, Types } from 'mongoose'

export type TipoMovimentacao = 'entrada' | 'saida' | 'reserva' | 'liberacao_reserva' | 'ajuste'
export type OrigemMovimentacao = 'compra' | 'manejo' | 'ordem_producao' | 'ajuste_inventario' | 'outro'

export interface IMovimentacaoEstoqueAgro extends Document {
  fazenda: Types.ObjectId
  item: Types.ObjectId          // ref EstoqueItemAgro
  tipoMovimentacao: TipoMovimentacao
  origem: OrigemMovimentacao
  origemId?: Types.ObjectId     // ref to ManejoAgro / OrdemProducao / etc.

  quantidade: number
  custoUnitario?: number
  custoTotal?: number

  saldoApos: number             // snapshot of quantidadeAtual after this movement
  observacao?: string
  criadoPor?: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const MovimentacaoEstoqueAgroSchema = new Schema<IMovimentacaoEstoqueAgro>(
  {
    fazenda:  { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    item:     { type: Schema.Types.ObjectId, ref: 'EstoqueItemAgro', required: true },
    tipoMovimentacao: {
      type: String,
      enum: ['entrada', 'saida', 'reserva', 'liberacao_reserva', 'ajuste'],
      required: true,
    },
    origem: {
      type: String,
      enum: ['compra', 'manejo', 'ordem_producao', 'ajuste_inventario', 'outro'],
      required: true,
    },
    origemId:     { type: Schema.Types.ObjectId },
    quantidade:   { type: Number, required: true },
    custoUnitario: { type: Number },
    custoTotal:    { type: Number },
    saldoApos:     { type: Number, required: true },
    observacao:    { type: String },
    criadoPor:     { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
)

MovimentacaoEstoqueAgroSchema.index({ fazenda: 1, createdAt: -1 })
MovimentacaoEstoqueAgroSchema.index({ item: 1, createdAt: -1 })

export const MovimentacaoEstoqueAgro = model<IMovimentacaoEstoqueAgro>(
  'MovimentacaoEstoqueAgro',
  MovimentacaoEstoqueAgroSchema
)
