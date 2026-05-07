import { Schema, model, Document, Types } from 'mongoose'

export interface IAreaAgro extends Document {
  nome: string
  fazenda: Types.ObjectId
  tipo: 'pastagem' | 'pastagem_rotacionada' | 'capineira' | 'ARL' | 'APP' | 'confinamento' | 'semi-confinamento'
  caracteristicasFisicas: {
    tamanho?: number       // hectares
    lotacaoMaxima?: number // UA
    tipoForrageira?: string
  }
  pastejoRotacionado: {
    alturaEntrada?: number
    alturaSaida?: number
    numeroPiquetes?: number
  }
  capineiraConfig?: {
    especieCapim?: string
    cortesPorAno?: number
    producaoTonHaAno?: number
  }
  capacidadeUA?: number
  observacoes?: string
  ativo: boolean
  createdAt: Date
  updatedAt: Date
}

const AreaAgroSchema = new Schema<IAreaAgro>(
  {
    nome:    { type: String, required: true, trim: true },
    fazenda: { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    tipo: {
      type: String,
      enum: ['pastagem', 'pastagem_rotacionada', 'capineira', 'ARL', 'APP', 'confinamento', 'semi-confinamento'],
      required: true,
    },
    caracteristicasFisicas: {
      tamanho:       { type: Number },
      lotacaoMaxima: { type: Number },
      tipoForrageira: { type: String },
    },
    pastejoRotacionado: {
      alturaEntrada: { type: Number },
      alturaSaida:   { type: Number },
      numeroPiquetes: { type: Number },
    },
    capineiraConfig: {
      especieCapim:      { type: String },
      cortesPorAno:      { type: Number },
      producaoTonHaAno:  { type: Number },
    },
    capacidadeUA: { type: Number },
    observacoes:  { type: String },
    ativo:        { type: Boolean, default: true },
  },
  { timestamps: true }
)

AreaAgroSchema.index({ fazenda: 1, ativo: 1 })

export const AreaAgro = model<IAreaAgro>('AreaAgro', AreaAgroSchema)
