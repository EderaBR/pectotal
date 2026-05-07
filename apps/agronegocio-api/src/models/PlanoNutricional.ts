import { Schema, model, Document, Types } from 'mongoose'

export type StatusPlanoNutricional =
  | 'rascunho'
  | 'simulado'
  | 'aprovado'
  | 'ativo'
  | 'concluido'
  | 'cancelado'

export const VALID_PLANO_TRANSITIONS: Record<StatusPlanoNutricional, StatusPlanoNutricional[]> = {
  rascunho:  ['simulado', 'cancelado'],
  simulado:  ['aprovado', 'rascunho', 'cancelado'],
  aprovado:  ['ativo', 'cancelado'],
  ativo:     ['concluido', 'cancelado'],
  concluido: [],
  cancelado: [],
}

export interface IFasePlano {
  nome: string
  ordem: number
  dataInicio: Date
  dataFim: Date
  formulacaoId: Types.ObjectId
  formulacaoNome: string      // snapshot
  numeroCabecasProjetado: number
  pesoMedioInicialKg?: number
}

export interface ISimulacaoInsumo {
  nomeItem: string
  tipoFonte: 'estoque' | 'silagem'
  estoqueItemId?: Types.ObjectId
  cicloSilagemId?: Types.ObjectId
  totalKgNecessario: number
  disponivelAtual: number     // at time of simulation
  deficit: number             // max(0, totalKgNecessario - disponivelAtual)
  acaoSugerida: 'ok' | 'criar_op' | 'comprar' | 'insuficiente_silagem'
}

export interface IPlanoNutricional extends Document {
  fazenda: Types.ObjectId
  lote: Types.ObjectId
  nome: string
  descricao?: string
  status: StatusPlanoNutricional

  fases: IFasePlano[]

  // populated after simularPlano()
  simulacao?: {
    geradaEm: Date
    custoTotalEstimado: number
    duracaoTotalDias: number
    viavelEstoque: boolean
    viavelSilagem: boolean
    insumos: ISimulacaoInsumo[]
  }

  // populated after ativarPlano()
  manejoAtivacaoId?: Types.ObjectId
  dataAtivacao?: Date
  dataConclusao?: Date

  criadoPor: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const FasePlanoSchema = new Schema<IFasePlano>(
  {
    nome:                   { type: String, required: true },
    ordem:                  { type: Number, required: true },
    dataInicio:             { type: Date, required: true },
    dataFim:                { type: Date, required: true },
    formulacaoId:           { type: Schema.Types.ObjectId, ref: 'Formulacao', required: true },
    formulacaoNome:         { type: String, required: true },
    numeroCabecasProjetado: { type: Number, required: true, min: 1 },
    pesoMedioInicialKg:     { type: Number },
  },
  { _id: false }
)

const SimulacaoInsumoSchema = new Schema<ISimulacaoInsumo>(
  {
    nomeItem:          { type: String, required: true },
    tipoFonte:         { type: String, enum: ['estoque', 'silagem'], required: true },
    estoqueItemId:     { type: Schema.Types.ObjectId, ref: 'EstoqueItemAgro' },
    cicloSilagemId:    { type: Schema.Types.ObjectId, ref: 'CicloSilagem' },
    totalKgNecessario: { type: Number, required: true },
    disponivelAtual:   { type: Number, required: true },
    deficit:           { type: Number, required: true },
    acaoSugerida:      { type: String, enum: ['ok', 'criar_op', 'comprar', 'insuficiente_silagem'], required: true },
  },
  { _id: false }
)

const PlanoNutricionalSchema = new Schema<IPlanoNutricional>(
  {
    fazenda:  { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    lote:     { type: Schema.Types.ObjectId, ref: 'LoteGado', required: true },
    nome:     { type: String, required: true, trim: true },
    descricao: { type: String },
    status:   {
      type: String,
      enum: ['rascunho', 'simulado', 'aprovado', 'ativo', 'concluido', 'cancelado'],
      default: 'rascunho',
    },

    fases: [FasePlanoSchema],

    simulacao: {
      geradaEm:            { type: Date },
      custoTotalEstimado:  { type: Number },
      duracaoTotalDias:    { type: Number },
      viavelEstoque:       { type: Boolean },
      viavelSilagem:       { type: Boolean },
      insumos:             [SimulacaoInsumoSchema],
    },

    manejoAtivacaoId: { type: Schema.Types.ObjectId, ref: 'ManejoAgro' },
    dataAtivacao:     { type: Date },
    dataConclusao:    { type: Date },

    criadoPor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
)

PlanoNutricionalSchema.index({ fazenda: 1, status: 1 })
PlanoNutricionalSchema.index({ lote: 1, status: 1 })
PlanoNutricionalSchema.index({ fazenda: 1, 'fases.dataFim': 1 })

export const PlanoNutricional = model<IPlanoNutricional>('PlanoNutricional', PlanoNutricionalSchema)
