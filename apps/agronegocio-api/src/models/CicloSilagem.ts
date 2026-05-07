import { Schema, model, Document, Types } from 'mongoose'

export type StatusCicloSilagem =
  | 'planejado'
  | 'colheita'
  | 'enchimento'
  | 'vedacao'
  | 'fermentacao'
  | 'pronto'
  | 'consumo'
  | 'encerrado'
  | 'cancelado'

export const VALID_CICLO_TRANSITIONS: Record<StatusCicloSilagem, StatusCicloSilagem[]> = {
  planejado:    ['colheita', 'cancelado'],
  colheita:     ['enchimento', 'cancelado'],
  enchimento:   ['vedacao', 'cancelado'],
  vedacao:      ['fermentacao'],
  fermentacao:  ['pronto'],
  pronto:       ['consumo'],
  consumo:      ['encerrado'],
  encerrado:    [],
  cancelado:    [],
}

export interface IRetiradaSilagem {
  data: Date
  quantidadeKg: number
  lotesAlimentados: Types.ObjectId[]  // LoteGado refs
  responsavel?: string
  observacao?: string
}

export interface ICicloSilagem extends Document {
  fazenda: Types.ObjectId
  silo: Types.ObjectId
  nome: string                  // e.g. "Silagem Milho Jan/2026"
  statusAtual: StatusCicloSilagem

  // planejamento
  areaCapineira?: Types.ObjectId   // AreaAgro do tipo capineira
  culturaCorte?: string            // "milho" | "sorgo" | "capim" | etc.
  areaHaColhida?: number
  producaoEstimadaTon?: number
  culturaForrageira?: Types.ObjectId   // ref CulturaForrageira
  mesColheita?: number                 // 1-12
  estimativaNutricional?: {
    msEstimadaTon: number
    proteinaBrutaKg: number
    ndtKg: number
  }

  // enchimento
  dataInicioColheita?: Date
  dataFimColheita?: Date
  quantidadeEnsiladaKg?: number

  // fermentação
  dataVedacao?: Date
  previsaoAberturaFermentacao?: Date  // usually 21+ days after vedacao
  dataAbertura?: Date

  // consumo
  quantidadeDisponivelKg?: number
  quantidadeConsumidaKg?: number
  quantidadeBloquadaKg: number   // reserved by active PlanoNutricional
  retiradas: IRetiradaSilagem[]

  // custos
  custoPorTon?: number
  custoTotal?: number
  despesasIds?: Types.ObjectId[]

  observacoes?: string
  criadoPor: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const RetiradasSchema = new Schema<IRetiradaSilagem>(
  {
    data:              { type: Date, required: true },
    quantidadeKg:      { type: Number, required: true, min: 0 },
    lotesAlimentados:  [{ type: Schema.Types.ObjectId, ref: 'LoteGado' }],
    responsavel:       { type: String },
    observacao:        { type: String },
  },
  { _id: false }
)

const CicloSilagemSchema = new Schema<ICicloSilagem>(
  {
    fazenda: { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    silo:    { type: Schema.Types.ObjectId, ref: 'Silo', required: true },
    nome:    { type: String, required: true, trim: true },
    statusAtual: {
      type: String,
      enum: ['planejado', 'colheita', 'enchimento', 'vedacao', 'fermentacao', 'pronto', 'consumo', 'encerrado', 'cancelado'],
      default: 'planejado',
    },
    areaCapineira:    { type: Schema.Types.ObjectId, ref: 'AreaAgro' },
    culturaCorte:     { type: String },
    areaHaColhida:    { type: Number },
    producaoEstimadaTon: { type: Number },
    culturaForrageira:   { type: Schema.Types.ObjectId, ref: 'CulturaForrageira' },
    mesColheita:         { type: Number, min: 1, max: 12 },
    estimativaNutricional: {
      msEstimadaTon:    { type: Number },
      proteinaBrutaKg:  { type: Number },
      ndtKg:            { type: Number },
      _id: false,
    },

    dataInicioColheita:  { type: Date },
    dataFimColheita:     { type: Date },
    quantidadeEnsiladaKg: { type: Number },

    dataVedacao:                  { type: Date },
    previsaoAberturaFermentacao:  { type: Date },
    dataAbertura:                 { type: Date },

    quantidadeDisponivelKg:  { type: Number },
    quantidadeConsumidaKg:   { type: Number, default: 0 },
    quantidadeBloquadaKg:    { type: Number, default: 0 },
    retiradas:               [RetiradasSchema],

    custoPorTon:  { type: Number },
    custoTotal:   { type: Number },
    despesasIds:  [{ type: Schema.Types.ObjectId, ref: 'Despesa' }],

    observacoes: { type: String },
    criadoPor:   { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
)

CicloSilagemSchema.index({ fazenda: 1, statusAtual: 1 })
CicloSilagemSchema.index({ silo: 1, statusAtual: 1 })

export const CicloSilagem = model<ICicloSilagem>('CicloSilagem', CicloSilagemSchema)
