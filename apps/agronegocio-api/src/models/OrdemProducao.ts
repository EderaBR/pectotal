import { Schema, model, Document, Types } from 'mongoose'

export type StatusOrdemProducao = 'rascunho' | 'confirmada' | 'em_producao' | 'concluida' | 'cancelada'

export const VALID_OP_TRANSITIONS: Record<StatusOrdemProducao, StatusOrdemProducao[]> = {
  rascunho:    ['confirmada', 'cancelada'],
  confirmada:  ['em_producao', 'concluida', 'cancelada'],
  em_producao: ['concluida', 'cancelada'],
  concluida:   [],
  cancelada:   [],
}

export interface IOrdemProducao extends Document {
  fazenda: Types.ObjectId
  numero: string             // auto: OP-YYYY-NNNN
  formulacao: Types.ObjectId
  formulacaoNome: string     // denormalized

  quantidadePlanejadaKg: number
  quantidadeProduzidaKg?: number

  statusAtual: StatusOrdemProducao

  // ingredient snapshot at creation
  ingredientesSnapshot: Array<{
    estoqueItemId: Types.ObjectId
    nomeItem: string
    quantidadeNecessariaKg: number
    quantidadeReservadaKg?: number  // after confirmada
    custoUnitario?: number
  }>

  // cost
  custoTotalMateriaPrima?: number
  custoPorKg?: number

  dataPrevisaoProducao?: Date
  dataConclusao?: Date

  lotesAlimentados?: Types.ObjectId[]  // LoteGado refs
  despesaId?: Types.ObjectId

  observacoes?: string
  criadoPor: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const OrdemProducaoSchema = new Schema<IOrdemProducao>(
  {
    fazenda:    { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    numero:     { type: String, required: true, unique: true },
    formulacao: { type: Schema.Types.ObjectId, ref: 'Formulacao', required: true },
    formulacaoNome: { type: String, required: true },

    quantidadePlanejadaKg:  { type: Number, required: true, min: 1 },
    quantidadeProduzidaKg:  { type: Number },

    statusAtual: {
      type: String,
      enum: ['rascunho', 'confirmada', 'em_producao', 'concluida', 'cancelada'],
      default: 'rascunho',
    },

    ingredientesSnapshot: [
      {
        estoqueItemId:         { type: Schema.Types.ObjectId, ref: 'EstoqueItemAgro', required: true },
        nomeItem:              { type: String, required: true },
        quantidadeNecessariaKg: { type: Number, required: true },
        quantidadeReservadaKg: { type: Number },
        custoUnitario:         { type: Number },
        _id: false,
      },
    ],

    custoTotalMateriaPrima: { type: Number },
    custoPorKg:             { type: Number },

    dataPrevisaoProducao: { type: Date },
    dataConclusao:        { type: Date },

    lotesAlimentados: [{ type: Schema.Types.ObjectId, ref: 'LoteGado' }],
    despesaId:  { type: Schema.Types.ObjectId, ref: 'Despesa' },
    observacoes: { type: String },
    criadoPor:   { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
)

OrdemProducaoSchema.index({ fazenda: 1, statusAtual: 1 })
OrdemProducaoSchema.index({ fazenda: 1, numero: 1 })

export const OrdemProducao = model<IOrdemProducao>('OrdemProducao', OrdemProducaoSchema)
