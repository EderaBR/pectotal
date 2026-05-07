import { Schema, model, Document } from 'mongoose'

export interface ICategoriaDespesa extends Document {
  nome: string
  unidadeNegocio: 'agronegocio'
  ativo: boolean
  excluirDeRelatorios: boolean
  createdAt: Date
  updatedAt: Date
}

const CategoriaDespesaSchema = new Schema<ICategoriaDespesa>(
  {
    nome: { type: String, required: true, trim: true },
    unidadeNegocio: {
      type: String,
      enum: ['agronegocio'],
      default: 'agronegocio',
      required: true,
    },
    ativo: { type: Boolean, default: true },
    excluirDeRelatorios: { type: Boolean, default: false },
  },
  { timestamps: true }
)

CategoriaDespesaSchema.index({ nome: 1, unidadeNegocio: 1 }, { unique: true })

export const CategoriaDespesa = model<ICategoriaDespesa>('CategoriaDespesa', CategoriaDespesaSchema)
