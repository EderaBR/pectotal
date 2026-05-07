import { Schema, model, Document, Types } from 'mongoose'

export interface IFornecedor extends Document {
  fazenda: Types.ObjectId
  nome: string
  contato?: string
  telefone?: string
  ativo: boolean
  createdAt: Date
  updatedAt: Date
}

const FornecedorSchema = new Schema<IFornecedor>(
  {
    fazenda:  { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    nome:     { type: String, required: true, trim: true },
    contato:  { type: String },
    telefone: { type: String },
    ativo:    { type: Boolean, default: true },
  },
  { timestamps: true }
)

FornecedorSchema.index({ fazenda: 1, nome: 1 }, { unique: true })

export const Fornecedor = model<IFornecedor>('Fornecedor', FornecedorSchema)
