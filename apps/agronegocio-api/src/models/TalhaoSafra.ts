/**
 * TalhaoSafra — Agronegócio: agricultural fields and harvest seasons.
 * Used as cost center sub-units (level 5) for crop tracking and KPI calculation.
 */
import mongoose, { Document, Schema } from 'mongoose'

export type TipoProducao = 'graos' | 'cana' | 'hortifruti' | 'pastagem' | 'silvicultura' | 'outro'
export type StatusSafra = 'planejada' | 'em_andamento' | 'colhida' | 'cancelada'

export interface ITalhao extends Document {
  nome: string
  centroCustoId: mongoose.Types.ObjectId
  areaHa: number
  tipoProducao: TipoProducao
  coordenadas?: string
  ativo: boolean
  criadoPor: mongoose.Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

export interface ISafra extends Document {
  talhaoId: mongoose.Types.ObjectId
  centroCustoId: mongoose.Types.ObjectId
  cultura: string
  anoSafra: string
  status: StatusSafra

  dataPlantio?: Date
  dataColheitaEstimada?: Date
  dataColheitaReal?: Date

  producaoEstimadaKg?: number
  producaoRealKg?: number
  produtividadeKgHa?: number

  receitaTotal: number
  custoTotalInsumos: number
  custoTotalColheita: number
  custoTotalLogistica: number
  custoTotal: number

  precoVendaKg?: number
  precoMercadoAtualKg?: number

  observacao?: string
  criadoPor: mongoose.Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const TalhaoSchema = new Schema<ITalhao>(
  {
    nome:          { type: String, required: true, trim: true },
    centroCustoId: { type: Schema.Types.ObjectId, ref: 'CentroCusto', required: true },
    areaHa:        { type: Number, required: true, min: 0 },
    tipoProducao: {
      type: String,
      enum: ['graos','cana','hortifruti','pastagem','silvicultura','outro'],
      required: true,
    },
    coordenadas: { type: String },
    ativo: { type: Boolean, default: true },
    criadoPor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
)

const SafraSchema = new Schema<ISafra>(
  {
    talhaoId:      { type: Schema.Types.ObjectId, ref: 'Talhao', required: true },
    centroCustoId: { type: Schema.Types.ObjectId, ref: 'CentroCusto', required: true },
    cultura:       { type: String, required: true, trim: true },
    anoSafra:      { type: String, required: true },
    status: {
      type: String,
      enum: ['planejada','em_andamento','colhida','cancelada'],
      default: 'planejada',
    },
    dataPlantio:            { type: Date },
    dataColheitaEstimada:   { type: Date },
    dataColheitaReal:       { type: Date },
    producaoEstimadaKg:     { type: Number },
    producaoRealKg:         { type: Number },
    produtividadeKgHa:      { type: Number },
    receitaTotal:           { type: Number, default: 0 },
    custoTotalInsumos:      { type: Number, default: 0 },
    custoTotalColheita:     { type: Number, default: 0 },
    custoTotalLogistica:    { type: Number, default: 0 },
    custoTotal:             { type: Number, default: 0 },
    precoVendaKg:           { type: Number },
    precoMercadoAtualKg:    { type: Number },
    observacao: { type: String },
    criadoPor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
)

TalhaoSchema.index({ centroCustoId: 1, ativo: 1 })
SafraSchema.index({ talhaoId: 1, anoSafra: 1 })
SafraSchema.index({ centroCustoId: 1, status: 1 })

export const Talhao = mongoose.model<ITalhao>('Talhao', TalhaoSchema)
export const Safra  = mongoose.model<ISafra>('Safra', SafraSchema)
