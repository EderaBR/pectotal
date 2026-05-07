import { Schema, model, Document, Types } from 'mongoose'

export interface IAnimaisSnapshotCompra {
  animalId: Types.ObjectId
  brinco: number | string
  nome?: string
  raca?: string
  categoria?: string
  valorUnitario: number
  custoTotal: number
}

export interface ICompraAnimal extends Document {
  fazenda: Types.ObjectId
  data: Date
  fazendaOrigem?: Types.ObjectId
  fornecedor?: Types.ObjectId
  frete: number
  comissao: number
  extras: number
  freteUnitario?: number
  campoPor: 'cabeca' | 'kg' | 'arroba'
  pesoTotalKg?: number
  arrobasTotais?: number
  animaisSnapshot: IAnimaisSnapshotCompra[]
  valorTotal: number
  notaFiscal?: string
  observacao?: string
  despesaId?: Types.ObjectId
  criadoPor: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const AnimaisSnapshotSchema = new Schema<IAnimaisSnapshotCompra>(
  {
    animalId:     { type: Schema.Types.ObjectId, ref: 'Animal', required: true },
    brinco:       { type: Schema.Types.Mixed, required: true },
    nome:         { type: String },
    raca:         { type: String },
    categoria:    { type: String },
    valorUnitario: { type: Number, required: true, min: 0 },
    custoTotal:    { type: Number, required: true, min: 0 },
  },
  { _id: false }
)

const CompraAnimalSchema = new Schema<ICompraAnimal>(
  {
    fazenda:      { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    data:         { type: Date, required: true },
    fazendaOrigem: { type: Schema.Types.ObjectId, ref: 'Fazenda' },
    fornecedor:    { type: Schema.Types.ObjectId, ref: 'Fornecedor' },
    frete:        { type: Number, default: 0, min: 0 },
    comissao:     { type: Number, default: 0, min: 0 },
    extras:       { type: Number, default: 0, min: 0 },
    freteUnitario: { type: Number },
    campoPor: {
      type: String,
      enum: ['cabeca', 'kg', 'arroba'],
      required: true,
    },
    pesoTotalKg:   { type: Number },
    arrobasTotais: { type: Number },
    animaisSnapshot: { type: [AnimaisSnapshotSchema], default: [] },
    valorTotal:    { type: Number, required: true, min: 0 },
    notaFiscal:    { type: String, trim: true },
    observacao:    { type: String },
    despesaId:     { type: Schema.Types.ObjectId, ref: 'Despesa' },
    criadoPor:     { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true }
)

CompraAnimalSchema.index({ fazenda: 1, data: -1 })

export const CompraAnimal = model<ICompraAnimal>('CompraAnimal', CompraAnimalSchema)
