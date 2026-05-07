import { Schema, model, Document, Types } from 'mongoose'

export interface IAnimalAgro extends Document {
  fazenda: Types.ObjectId
  lote: Types.ObjectId
  sexo: 'macho' | 'femea'
  dataNascimento?: Date
  numeroControle?: string
  brincoEletronico?: string
  sisbov?: string
  raca: 'nelore' | 'anelorado' | 'outros'
  observacao?: string
  status: 'ativo' | 'morto' | 'vendido' | 'abatido'
  createdAt: Date
  updatedAt: Date
}

const AnimalAgroSchema = new Schema<IAnimalAgro>(
  {
    fazenda: { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    lote: { type: Schema.Types.ObjectId, ref: 'Lote', required: true },
    sexo: { type: String, enum: ['macho', 'femea'], required: true },
    dataNascimento: { type: Date },
    numeroControle: { type: String, trim: true },
    brincoEletronico: { type: String, trim: true },
    sisbov: { type: String, trim: true },
    raca: { type: String, enum: ['nelore', 'anelorado', 'outros'], required: true },
    observacao: { type: String },
    status: {
      type: String,
      enum: ['ativo', 'morto', 'vendido', 'abatido'],
      default: 'ativo',
    },
  },
  { timestamps: true }
)

AnimalAgroSchema.index({ fazenda: 1, status: 1 })
AnimalAgroSchema.index({ lote: 1, status: 1 })

// Model name is 'AnimalAgro' (NOT 'Animal') to avoid conflicts with LoteGado's Animal model
export const AnimalAgro = model<IAnimalAgro>('AnimalAgro', AnimalAgroSchema)
