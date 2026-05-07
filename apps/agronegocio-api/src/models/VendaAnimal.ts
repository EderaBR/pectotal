import { Schema, model, Document, Types } from 'mongoose'

export interface IAnimaisSnapshotVenda {
  animalId: Types.ObjectId
  brinco: number | string
  nome?: string
  raca?: string
  categoria?: string
  pesoKg?: number
  destino?: string
}

export interface IVendaAnimal extends Document {
  fazenda: Types.ObjectId
  data: Date
  comprador?: string
  vendaEm: 'cabeca' | 'kg' | 'arroba'
  pesoTotalKg?: number
  arrobasTotais?: number
  valorPorUnidade: number
  valorTotal: number
  frete: number
  fretePagoPeloComprador: boolean
  aplicarMarkup: boolean
  animaisSnapshot: IAnimaisSnapshotVenda[]
  notaFiscal?: string
  observacao?: string
  criadoPor: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const AnimaisSnapshotVendaSchema = new Schema<IAnimaisSnapshotVenda>(
  {
    animalId:  { type: Schema.Types.ObjectId, ref: 'Animal', required: true },
    brinco:    { type: Schema.Types.Mixed, required: true },
    nome:      { type: String },
    raca:      { type: String },
    categoria: { type: String },
    pesoKg:    { type: Number },
    destino:   { type: String },
  },
  { _id: false }
)

const VendaAnimalSchema = new Schema<IVendaAnimal>(
  {
    fazenda:   { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    data:      { type: Date, required: true },
    comprador: { type: String, trim: true },
    vendaEm: {
      type: String,
      enum: ['cabeca', 'kg', 'arroba'],
      required: true,
    },
    pesoTotalKg:    { type: Number },
    arrobasTotais:  { type: Number },
    valorPorUnidade: { type: Number, required: true, min: 0 },
    valorTotal:      { type: Number, required: true, min: 0 },
    frete:           { type: Number, default: 0, min: 0 },
    fretePagoPeloComprador: { type: Boolean, default: false },
    aplicarMarkup:          { type: Boolean, default: false },
    animaisSnapshot: { type: [AnimaisSnapshotVendaSchema], default: [] },
    notaFiscal:  { type: String, trim: true },
    observacao:  { type: String },
    criadoPor:   { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true }
)

VendaAnimalSchema.index({ fazenda: 1, data: -1 })

export const VendaAnimal = model<IVendaAnimal>('VendaAnimal', VendaAnimalSchema)
