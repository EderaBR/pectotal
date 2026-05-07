import { Schema, model, Document, Types } from 'mongoose'

export interface IPiquete extends Document {
  nome: string
  area: Types.ObjectId
  fazenda: Types.ObjectId
  tamanho?: number
  observacao?: string
  ativo: boolean
  createdAt: Date
  updatedAt: Date
}

const PiqueteSchema = new Schema<IPiquete>(
  {
    nome: { type: String, required: true, trim: true },
    area: { type: Schema.Types.ObjectId, ref: 'AreaAgro', required: true },
    fazenda: { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    tamanho: { type: Number },
    observacao: { type: String },
    ativo: { type: Boolean, default: true },
  },
  { timestamps: true }
)

PiqueteSchema.index({ area: 1, ativo: 1 })

export const Piquete = model<IPiquete>('Piquete', PiqueteSchema)
