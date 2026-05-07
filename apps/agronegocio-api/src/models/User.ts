import { Schema, model, Document, Types } from 'mongoose'

const UF_VALUES = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'] as const
export type UF = typeof UF_VALUES[number]

export type PerfilAgro = 'proprietario' | 'gestor' | 'operacional' | 'tecnico'

export interface IUser extends Document {
  nome: string
  email: string
  senhaHash: string
  perfil: PerfilAgro
  isAdmin: boolean
  ativo: boolean
  deveAlterarSenha: boolean
  resetToken?: string
  resetTokenExpiresAt?: Date
  preferencias?: { navStyle?: 'sidebar' | 'topbar' }
  cpfCnpj?: string
  tipoPessoa?: 'FISICA' | 'JURIDICA'
  ddd?: string
  telefone?: string
  endereco?: string
  numero?: string
  complemento?: string
  bairro?: string
  cidade?: string
  uf?: UF
  cep?: string
  createdBy?: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const UserSchema = new Schema<IUser>(
  {
    nome:                { type: String, required: true, trim: true },
    email:               { type: String, required: true, unique: true, lowercase: true, trim: true },
    senhaHash:           { type: String, required: true, select: false },
    perfil:              { type: String, enum: ['proprietario','gestor','operacional','tecnico'], required: true },
    isAdmin:             { type: Boolean, default: false },
    ativo:               { type: Boolean, default: true },
    deveAlterarSenha:    { type: Boolean, default: false },
    resetToken:          { type: String, select: false },
    resetTokenExpiresAt: { type: Date, select: false },
    preferencias:        { type: Schema.Types.Mixed, default: {} },
    cpfCnpj:             { type: String, trim: true, sparse: true, unique: true },
    tipoPessoa:          { type: String, enum: ['FISICA', 'JURIDICA'] },
    ddd:                 { type: String, trim: true, maxlength: 2 },
    telefone:            { type: String, trim: true, maxlength: 9 },
    endereco:            { type: String, trim: true, maxlength: 100 },
    numero:              { type: String, trim: true, maxlength: 10 },
    complemento:         { type: String, trim: true, maxlength: 30 },
    bairro:              { type: String, trim: true, maxlength: 60 },
    cidade:              { type: String, trim: true, maxlength: 60 },
    uf:                  { type: String, enum: UF_VALUES },
    cep:                 { type: String, trim: true, maxlength: 8 },
    createdBy:           { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
)

export const User = model<IUser>('User', UserSchema)
