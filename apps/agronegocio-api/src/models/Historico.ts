import { Schema, model, Document, Types } from 'mongoose'

export type HistoricoEntidade =
  | 'grupo_agro'
  | 'fazenda'
  | 'lote'
  | 'animal_agro'
  | 'area_agro'
  | 'piquete'
  | 'manejo_agro'
  | 'estoque_agro'
  | 'despesa'

export interface IHistorico extends Document {
  entidade: HistoricoEntidade
  entidadeId: Types.ObjectId
  acao: string
  descricao: string
  usuario?: Types.ObjectId
  dadosAntigos?: Record<string, unknown>
  dadosNovos?: Record<string, unknown>
  createdAt: Date
}

const HistoricoSchema = new Schema<IHistorico>(
  {
    entidade: {
      type: String,
      enum: ['grupo_agro', 'fazenda', 'lote', 'animal_agro', 'area_agro', 'piquete', 'manejo_agro', 'estoque_agro', 'despesa'],
      required: true,
    },
    entidadeId: { type: Schema.Types.ObjectId, required: true },
    acao: { type: String, required: true, trim: true },
    descricao: { type: String, required: true, trim: true },
    usuario: { type: Schema.Types.ObjectId },
    dadosAntigos: { type: Schema.Types.Mixed },
    dadosNovos: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
)

HistoricoSchema.index({ entidade: 1, entidadeId: 1, createdAt: -1 })
HistoricoSchema.index({ createdAt: -1 })

export const Historico = model<IHistorico>('Historico', HistoricoSchema)
