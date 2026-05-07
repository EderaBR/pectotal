import { Schema, model, Document, Types } from 'mongoose'

export type StatusSilo = 'disponivel' | 'em_enchimento' | 'em_fermentacao' | 'disponivel_consumo' | 'vazio'

export interface ISilo extends Document {
  fazenda: Types.ObjectId
  nome: string
  capacidadeTon?: number
  tipo: 'trincheira' | 'bag' | 'torta' | 'superficial'
  // Dimensões físicas (usado para tipo = superficial, fórmula: V = C × L × (Hr + 2/3 × Hc))
  largura?: number
  alturaRebaixo?: number
  alturaCentro?: number
  comprimento?: number
  capacidadeM3?: number
  statusAtual: StatusSilo
  cicloAtualId?: Types.ObjectId  // ref CicloSilagem
  observacoes?: string
  ativo: boolean
  createdAt: Date
  updatedAt: Date
}

const SiloSchema = new Schema<ISilo>(
  {
    fazenda:      { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    nome:         { type: String, required: true, trim: true },
    capacidadeTon: { type: Number, min: 0 },
    tipo: {
      type: String,
      enum: ['trincheira', 'bag', 'torta', 'superficial'],
      required: true,
    },
    statusAtual: {
      type: String,
      enum: ['disponivel', 'em_enchimento', 'em_fermentacao', 'disponivel_consumo', 'vazio'],
      default: 'disponivel',
    },
    largura:       { type: Number, min: 0 },
    alturaRebaixo: { type: Number, min: 0 },
    alturaCentro:  { type: Number, min: 0 },
    comprimento:   { type: Number, min: 0 },
    capacidadeM3:  { type: Number, min: 0 },
    cicloAtualId: { type: Schema.Types.ObjectId, ref: 'CicloSilagem' },
    observacoes:  { type: String },
    ativo:        { type: Boolean, default: true },
  },
  { timestamps: true }
)

SiloSchema.index({ fazenda: 1, statusAtual: 1 })

export const Silo = model<ISilo>('Silo', SiloSchema)
