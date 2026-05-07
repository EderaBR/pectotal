import { Schema, model, Document, Types } from 'mongoose'

export interface IEstoqueAgro extends Document {
  fazenda: Types.ObjectId
  natureza: 'farmacia' | 'nutricional' | 'reproducao'
  dataMovimentacao: Date
  tipoMovimentacao: 'entrada' | 'saida'
  nomeItem: string
  tipo?: string
  quantidade: number
  precoUnitario?: number
  precoTotal?: number
  descricao?: string
  localFisico?: string
  createdAt: Date
  updatedAt: Date
}

const EstoqueAgroSchema = new Schema<IEstoqueAgro>(
  {
    fazenda: { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    natureza: {
      type: String,
      enum: ['farmacia', 'nutricional', 'reproducao'],
      required: true,
    },
    dataMovimentacao: { type: Date, required: true },
    tipoMovimentacao: {
      type: String,
      enum: ['entrada', 'saida'],
      required: true,
    },
    nomeItem: { type: String, required: true, trim: true },
    tipo: { type: String },
    quantidade: { type: Number, required: true, min: 0 },
    precoUnitario: { type: Number },
    precoTotal: { type: Number },
    descricao: { type: String },
    localFisico: { type: String },
  },
  { timestamps: true }
)

EstoqueAgroSchema.index({ fazenda: 1, dataMovimentacao: -1 })

export const EstoqueAgro = model<IEstoqueAgro>('EstoqueAgro', EstoqueAgroSchema)
