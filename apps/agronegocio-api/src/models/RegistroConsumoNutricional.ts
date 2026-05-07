import { Schema, model, Document, Types } from 'mongoose'

export interface IInsumoConsumido {
  tipoFonte: 'estoque' | 'silagem'
  estoqueItemId?: Types.ObjectId
  cicloSilagemId?: Types.ObjectId
  nomeItem: string
  quantidadeKg: number
  custoUnitario: number
  custoTotal: number
}

export interface IRegistroConsumoNutricional extends Document {
  plano: Types.ObjectId
  faseOrdem: number         // which phase this consumption belongs to
  fazenda: Types.ObjectId
  lote: Types.ObjectId
  data: Date                // the date the consumption occurred (may be historical)
  numeroCabecasReal: number // lote.quantidadeAtual on that day
  insumos: IInsumoConsumido[]
  custoTotalDia: number
  origem: 'scheduler' | 'retroativo' | 'manual'
  criadoPor?: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const InsumoConsumidoSchema = new Schema<IInsumoConsumido>(
  {
    tipoFonte:      { type: String, enum: ['estoque', 'silagem'], required: true },
    estoqueItemId:  { type: Schema.Types.ObjectId, ref: 'EstoqueItemAgro' },
    cicloSilagemId: { type: Schema.Types.ObjectId, ref: 'CicloSilagem' },
    nomeItem:       { type: String, required: true },
    quantidadeKg:   { type: Number, required: true },
    custoUnitario:  { type: Number, required: true },
    custoTotal:     { type: Number, required: true },
  },
  { _id: false }
)

const RegistroConsumoNutricionalSchema = new Schema<IRegistroConsumoNutricional>(
  {
    plano:             { type: Schema.Types.ObjectId, ref: 'PlanoNutricional', required: true },
    faseOrdem:         { type: Number, required: true },
    fazenda:           { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    lote:              { type: Schema.Types.ObjectId, ref: 'LoteGado', required: true },
    data:              { type: Date, required: true },
    numeroCabecasReal: { type: Number, required: true },
    insumos:           [InsumoConsumidoSchema],
    custoTotalDia:     { type: Number, required: true, default: 0 },
    origem:            { type: String, enum: ['scheduler', 'retroativo', 'manual'], required: true },
    criadoPor:         { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
)

RegistroConsumoNutricionalSchema.index({ plano: 1, data: -1 })
RegistroConsumoNutricionalSchema.index({ fazenda: 1, data: -1 })
RegistroConsumoNutricionalSchema.index({ lote: 1, data: -1 })
// Prevent duplicate daily records per plano
RegistroConsumoNutricionalSchema.index({ plano: 1, data: 1 }, { unique: true })

export const RegistroConsumoNutricional = model<IRegistroConsumoNutricional>(
  'RegistroConsumoNutricional',
  RegistroConsumoNutricionalSchema
)
