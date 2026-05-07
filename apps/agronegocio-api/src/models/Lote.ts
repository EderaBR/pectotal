import { Schema, model, Document, Types } from 'mongoose'

export interface ILote extends Document {
  nome: string
  fazenda: Types.ObjectId
  area?: Types.ObjectId
  categoria: 'cria' | 'recria' | 'engorda' | 'leite'
  sistemaCriacao: 'extensivo' | 'intensivo' | 'semi-intensivo'
  aptidao: 'corte' | 'leite' | 'ambas'
  observacao?: string
  ativo: boolean
  createdAt: Date
  updatedAt: Date
}

const LoteSchema = new Schema<ILote>(
  {
    nome: { type: String, required: true, trim: true },
    fazenda: { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    area: { type: Schema.Types.ObjectId, ref: 'AreaAgro' },
    categoria: {
      type: String,
      enum: ['cria', 'recria', 'engorda', 'leite'],
      required: true,
    },
    sistemaCriacao: {
      type: String,
      enum: ['extensivo', 'intensivo', 'semi-intensivo'],
      required: true,
    },
    aptidao: {
      type: String,
      enum: ['corte', 'leite', 'ambas'],
      required: true,
    },
    observacao: { type: String },
    ativo: { type: Boolean, default: true },
  },
  { timestamps: true }
)

LoteSchema.index({ fazenda: 1, ativo: 1 })

export const Lote = model<ILote>('Lote', LoteSchema)
