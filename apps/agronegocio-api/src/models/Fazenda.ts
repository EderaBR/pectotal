import { Schema, model, Document, Types } from 'mongoose'

export interface IFazenda extends Document {
  nome: string
  grupoAgro: Types.ObjectId
  areaTotal?: number
  estado?: string
  cidade?: string
  epocasClimaticas?: {
    aguas: number[]              // months 1-12
    seca: number[]
    transicaoAguaSeca: number[]
    transicaoSecaAgua: number[]
  }
  ativo: boolean
  createdAt: Date
  updatedAt: Date
}

const FazendaSchema = new Schema<IFazenda>(
  {
    nome: { type: String, required: true, trim: true },
    grupoAgro: { type: Schema.Types.ObjectId, ref: 'GrupoAgro', required: true },
    areaTotal: { type: Number },
    estado: { type: String, trim: true, maxlength: 2 },
    cidade: { type: String, trim: true },
    epocasClimaticas: {
      aguas:             { type: [Number], default: undefined },
      seca:              { type: [Number], default: undefined },
      transicaoAguaSeca: { type: [Number], default: undefined },
      transicaoSecaAgua: { type: [Number], default: undefined },
    },
    ativo: { type: Boolean, default: true },
  },
  { timestamps: true }
)

FazendaSchema.index({ grupoAgro: 1, ativo: 1 })

export const Fazenda = model<IFazenda>('Fazenda', FazendaSchema)
