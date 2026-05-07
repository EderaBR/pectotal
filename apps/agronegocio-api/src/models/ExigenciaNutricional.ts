import { Schema, model, Document } from 'mongoose'

export type SistemaProducao = 'confinamento' | 'pasto'
export type GrupoGenetico = 'zebuino' | 'cruzado_corte' | 'cruzado_leite'
export type ClasseSexual = 'macho_nao_castrado' | 'macho_castrado' | 'femea'

export interface IMinerais {
  caGDia: number; pGDia: number; caP: number; mgGDia: number
  naGDia: number; kGDia: number; sGDia: number
  cuMgDia: number; coMgDia: number; crMgDia: number; feMgDia: number
  mnMgDia: number; moMgDia: number; seMgDia: number; znMgDia: number
}

export interface IExigenciaNutricional extends Document {
  sistemaProducao: SistemaProducao
  grupoGenetico: GrupoGenetico
  classeSexual: ClasseSexual
  pesoCorpKg: number
  gmd: number

  // Gerais
  cmsKgDia: number
  aguaVeraoL: number
  aguaInvernoL: number
  emMcalDia: number
  ndtKgDia: number
  ndtPercent: number
  pdrGDia: number
  pndrGDia: number
  pbGDia: number
  pbPercent: number
  pdrPercentPb: number
  pndrPercentPb: number

  // Minerais
  minerais: IMinerais
}

const MineraisSchema = new Schema<IMinerais>(
  {
    caGDia: Number, pGDia: Number, caP: Number, mgGDia: Number,
    naGDia: Number, kGDia: Number, sGDia: Number,
    cuMgDia: Number, coMgDia: Number, crMgDia: Number, feMgDia: Number,
    mnMgDia: Number, moMgDia: Number, seMgDia: Number, znMgDia: Number,
  },
  { _id: false }
)

const ExigenciaNutricionalSchema = new Schema<IExigenciaNutricional>(
  {
    sistemaProducao: {
      type: String,
      enum: ['confinamento', 'pasto'],
      required: true,
    },
    grupoGenetico: {
      type: String,
      enum: ['zebuino', 'cruzado_corte', 'cruzado_leite'],
      required: true,
    },
    classeSexual: {
      type: String,
      enum: ['macho_nao_castrado', 'macho_castrado', 'femea'],
      required: true,
    },
    pesoCorpKg:   { type: Number, required: true },
    gmd:          { type: Number, required: true },

    cmsKgDia:     { type: Number },
    aguaVeraoL:   { type: Number },
    aguaInvernoL: { type: Number },
    emMcalDia:    { type: Number },
    ndtKgDia:     { type: Number },
    ndtPercent:   { type: Number },
    pdrGDia:      { type: Number },
    pndrGDia:     { type: Number },
    pbGDia:       { type: Number },
    pbPercent:    { type: Number },
    pdrPercentPb:  { type: Number },
    pndrPercentPb: { type: Number },

    minerais: { type: MineraisSchema },
  },
  { timestamps: false }
)

ExigenciaNutricionalSchema.index(
  { sistemaProducao: 1, grupoGenetico: 1, classeSexual: 1, pesoCorpKg: 1, gmd: 1 },
  { unique: true }
)

export const ExigenciaNutricional = model<IExigenciaNutricional>(
  'ExigenciaNutricional',
  ExigenciaNutricionalSchema
)
