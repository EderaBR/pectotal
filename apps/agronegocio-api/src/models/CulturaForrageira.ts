import { Schema, model, Document } from 'mongoose'

export type TipoCultura = 'milho' | 'sorgo' | 'capim_elefante' | 'cana_acucar' | 'braquiaria' | 'panicum' | 'leguminosa' | 'outro'

export interface IProdutividadePorEpoca {
  aguas?: number
  seca?: number
  transicaoAguaSeca?: number
  transicaoSecaAgua?: number
}

export interface IBromatologia {
  proteinaBruta: number    // % MS
  ndt: number              // % MS — Nutrientes Digestíveis Totais
  fdn?: number             // % MS — Fibra em Detergente Neutro
  fda?: number             // % MS — Fibra em Detergente Ácido
  energiaLiquidaLactacao?: number  // Mcal/kg MS
}

export interface ICulturaForrageira extends Document {
  nome: string
  tipo: TipoCultura
  produtividadeMV: IProdutividadePorEpoca   // t/ha de matéria verde por época
  produtividadeMS: IProdutividadePorEpoca   // t/ha de matéria seca por época
  densidadeSilagem: number                  // kg/m³ — para converter volume → massa
  bromatologia: IBromatologia
  observacoes?: string
  fonte?: string  // e.g. "EMBRAPA Milho e Sorgo, 2015"
  ativo: boolean
  createdAt: Date
  updatedAt: Date
}

const ProdutividadeSchema = new Schema<IProdutividadePorEpoca>(
  {
    aguas:              { type: Number, min: 0 },
    seca:               { type: Number, min: 0 },
    transicaoAguaSeca:  { type: Number, min: 0 },
    transicaoSecaAgua:  { type: Number, min: 0 },
  },
  { _id: false }
)

const BromatologiaSchema = new Schema<IBromatologia>(
  {
    proteinaBruta:          { type: Number, required: true, min: 0 },
    ndt:                    { type: Number, required: true, min: 0 },
    fdn:                    { type: Number, min: 0 },
    fda:                    { type: Number, min: 0 },
    energiaLiquidaLactacao: { type: Number, min: 0 },
  },
  { _id: false }
)

const CulturaForragieraSchema = new Schema<ICulturaForrageira>(
  {
    nome:  { type: String, required: true, trim: true, unique: true },
    tipo:  { type: String, enum: ['milho', 'sorgo', 'capim_elefante', 'cana_acucar', 'braquiaria', 'panicum', 'leguminosa', 'outro'], required: true },
    produtividadeMV: { type: ProdutividadeSchema, required: true },
    produtividadeMS: { type: ProdutividadeSchema, required: true },
    densidadeSilagem: { type: Number, required: true, min: 1 },
    bromatologia: { type: BromatologiaSchema, required: true },
    observacoes: { type: String },
    fonte: { type: String },
    ativo: { type: Boolean, default: true },
  },
  { timestamps: true }
)

export const CulturaForrageira = model<ICulturaForrageira>('CulturaForrageira', CulturaForragieraSchema)
