import { Schema } from 'mongoose'
import { coreConnection } from '../db/coreConnection'

export interface ICoreUser {
  _id: unknown
  nome: string
  email: string
  senhaHash?: string
  isAdmin: boolean
  ativo: boolean
  deveAlterarSenha: boolean
  cpfCnpj?: string
  tipoPessoa?: string
  ddd?: string
  telefone?: string
  endereco?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: string
  cep?: string
  createdAt: Date
  updatedAt: Date
}

const CoreUserSchema = new Schema<ICoreUser>(
  {
    nome:             { type: String },
    email:            { type: String },
    senhaHash:        { type: String, select: false },
    isAdmin:          { type: Boolean, default: false },
    ativo:            { type: Boolean, default: true },
    deveAlterarSenha: { type: Boolean, default: false },
    cpfCnpj:          { type: String },
    tipoPessoa:       { type: String },
    ddd:              { type: String },
    telefone:         { type: String },
    endereco:         { type: String },
    numero:           { type: String },
    complemento:      { type: String },
    bairro:           { type: String },
    cidade:           { type: String },
    uf:               { type: String },
    cep:              { type: String },
  },
  { timestamps: true }
)

export const CoreUser = coreConnection.model<ICoreUser>('User', CoreUserSchema)
