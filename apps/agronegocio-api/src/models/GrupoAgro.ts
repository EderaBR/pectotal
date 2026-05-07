import { Schema, model, Document, Types } from 'mongoose'

export interface IGrupoAgro extends Document {
  nome: string
  proprietario: Types.ObjectId
  ativo: boolean
  createdAt: Date
  updatedAt: Date
}

const GrupoAgroSchema = new Schema<IGrupoAgro>(
  {
    nome: { type: String, required: true, trim: true },
    proprietario: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    ativo: { type: Boolean, default: true },
  },
  { timestamps: true }
)

GrupoAgroSchema.index({ proprietario: 1, ativo: 1 })

export const GrupoAgro = model<IGrupoAgro>('GrupoAgro', GrupoAgroSchema)
