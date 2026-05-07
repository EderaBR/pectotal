import { Schema, model, Document, Types } from 'mongoose'

export interface IIngrediente {
  estoqueItemId: Types.ObjectId
  nomeItem: string
  percentual: number    // % in the formula (should sum to 100)
  quantidadePor100kg: number  // kg per 100kg of final product
}

export interface IIngredienteSilagem {
  cicloSilagemId: Types.ObjectId
  nomeCiclo: string
  percentual: number           // % in the formula
  quantidadePor100kg: number  // kg per 100kg of final product
}

export interface IFormulacao extends Document {
  fazenda: Types.ObjectId
  nome: string
  descricao?: string
  tipoRacao: 'volumoso' | 'concentrado' | 'nucleo' | 'mistura_total' | 'proteinado' | 'insumo_processado'
  ingredientes: IIngrediente[]
  ingredientesSilagem: IIngredienteSilagem[]

  // nutritional profile (optional, informational)
  perfilNutricional?: {
    proteina?: number    // %
    energiaMcalKg?: number
    fibra?: number       // %
    gordura?: number     // %
    minerais?: string
  }

  nivelFornecimentoPV?: number  // % of body weight
  custoEstimadoPorTon?: number  // calculated from ingredientes x custoMedio
  produtoFinalItemId?: Types.ObjectId  // linked EstoqueItemAgro (nutricional_acabado)

  ativo: boolean
  criadoPor: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const IngredienteSchema = new Schema<IIngrediente>(
  {
    estoqueItemId:    { type: Schema.Types.ObjectId, ref: 'EstoqueItemAgro', required: true },
    nomeItem:         { type: String, required: true },
    percentual:       { type: Number, required: true, min: 0, max: 100 },
    quantidadePor100kg: { type: Number, required: true, min: 0 },
  },
  { _id: false }
)

const IngredienteSilagemSchema = new Schema<IIngredienteSilagem>(
  {
    cicloSilagemId:   { type: Schema.Types.ObjectId, ref: 'CicloSilagem', required: true },
    nomeCiclo:        { type: String, required: true },
    percentual:       { type: Number, required: true, min: 0, max: 100 },
    quantidadePor100kg: { type: Number, required: true, min: 0 },
  },
  { _id: false }
)

const FormulacaoSchema = new Schema<IFormulacao>(
  {
    fazenda:  { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    nome:     { type: String, required: true, trim: true },
    descricao: { type: String },
    tipoRacao: {
      type: String,
      enum: ['volumoso', 'concentrado', 'nucleo', 'mistura_total', 'proteinado', 'insumo_processado'],
      required: true,
    },
    ingredientes:         [IngredienteSchema],
    ingredientesSilagem:  { type: [IngredienteSilagemSchema], default: [] },
    perfilNutricional: {
      proteina:      { type: Number },
      energiaMcalKg: { type: Number },
      fibra:         { type: Number },
      gordura:       { type: Number },
      minerais:      { type: String },
    },
    nivelFornecimentoPV:  { type: Number },
    custoEstimadoPorTon:  { type: Number },
    produtoFinalItemId:   { type: Schema.Types.ObjectId, ref: 'EstoqueItemAgro' },
    ativo:    { type: Boolean, default: true },
    criadoPor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
)

FormulacaoSchema.index({ fazenda: 1, ativo: 1 })

export const Formulacao = model<IFormulacao>('Formulacao', FormulacaoSchema)
