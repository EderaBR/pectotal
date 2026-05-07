import { Schema, Types } from 'mongoose'
import { coreConnection } from '../db/coreConnection'

export interface ICoreMembro {
  _id: unknown
  userId: Types.ObjectId
  bu: string
  perfil: string
  ativo: boolean
  nome: string
  email: string
  createdAt: Date
  updatedAt: Date
}

const CoreMembroSchema = new Schema<ICoreMembro>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    bu:     { type: String, required: true },
    perfil: { type: String, required: true },
    ativo:  { type: Boolean, default: true },
    nome:   { type: String, required: true },
    email:  { type: String, required: true },
  },
  { timestamps: true }
)

export const CoreMembro = coreConnection.model<ICoreMembro>('Membro', CoreMembroSchema)
