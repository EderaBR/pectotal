/**
 * EstoqueItemAgro — catalog item with current balance and weighted average cost.
 * Replaces the old movement-log-only EstoqueAgro model as the canonical stock item.
 */
import { Schema, model, Document, Types, Model } from 'mongoose'

export type NaturezaEstoque = 'farmacia' | 'nutricional' | 'nutricional_acabado' | 'reproducao' | 'outro'
export type UnidadeEstoque = 'kg' | 'g' | 'L' | 'mL' | 'un' | 'dose' | 'saco'
export type ModoDosagem = 'total' | 'por_animal' | 'por_kg'

export interface IEstoqueItemAgro extends Document {
  codigoNumerico: number
  fazenda: Types.ObjectId
  nome: string
  natureza: NaturezaEstoque
  unidade: UnidadeEstoque
  descricao?: string
  fabricante?: string
  codigoInterno?: string

  // current stock
  quantidadeAtual: number
  quantidadeReservada: number  // reserved by pending OPs
  custoMedioUnitario: number   // weighted average cost
  custoEstimado?: number       // user-defined reference price (used as fallback when custoMedio = 0)

  estoqueMinimo?: number
  dataValidade?: Date
  modoDosagem: ModoDosagem   // how quantity is calculated in manejos
  dosePadrao?: number        // default dose (units/animal or units/kg)

  ativo: boolean
  createdAt: Date
  updatedAt: Date
}

const EstoqueItemAgroSchema = new Schema<IEstoqueItemAgro>(
  {
    codigoNumerico: { type: Number, unique: true },
    fazenda:      { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    nome:         { type: String, required: true, trim: true },
    natureza: {
      type: String,
      enum: ['farmacia', 'nutricional', 'nutricional_acabado', 'reproducao', 'outro'],
      required: true,
    },
    unidade: {
      type: String,
      enum: ['kg', 'g', 'L', 'mL', 'un', 'dose', 'saco'],
      required: true,
    },
    descricao:       { type: String },
    fabricante:      { type: String },
    codigoInterno:   { type: String },
    quantidadeAtual:     { type: Number, default: 0, min: 0 },
    quantidadeReservada: { type: Number, default: 0, min: 0 },
    custoMedioUnitario:  { type: Number, default: 0, min: 0 },
    custoEstimado:       { type: Number, min: 0 },
    estoqueMinimo:  { type: Number },
    dataValidade:   { type: Date },
    modoDosagem:    { type: String, enum: ['total', 'por_animal', 'por_kg'], default: 'total' },
    dosePadrao:     { type: Number, min: 0 },
    ativo:          { type: Boolean, default: true },
  },
  { timestamps: true }
)

EstoqueItemAgroSchema.index({ fazenda: 1, natureza: 1, ativo: 1 })
EstoqueItemAgroSchema.index({ fazenda: 1, nome: 1 }, { unique: true })

EstoqueItemAgroSchema.pre('save', async function (next) {
  if (this.isNew && this.codigoNumerico == null) {
    const Model = this.constructor as Model<IEstoqueItemAgro>
    const last = await Model.findOne({}, { codigoNumerico: 1 }).sort({ codigoNumerico: -1 }).lean()
    this.codigoNumerico = ((last as any)?.codigoNumerico ?? 0) + 1
  }
  next()
})

export const EstoqueItemAgro = model<IEstoqueItemAgro>('EstoqueItemAgro', EstoqueItemAgroSchema)
