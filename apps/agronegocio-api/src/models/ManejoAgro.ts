import { Schema, model, Document, Types } from 'mongoose'

export type TipoManejo =
  // sanitário
  | 'vacinacao' | 'vermifugacao' | 'carrapaticida' | 'exame_sanitario' | 'tratamento'
  // reprodutivo
  | 'inseminacao' | 'diagnostico_gestacao' | 'parto' | 'desmama' | 'monta_natural'
  // nutricional
  | 'suplementacao' | 'mineralizacao' | 'troca_pasto'
  // pesagem
  | 'pesagem'
  // movimentação
  | 'entrada_lote' | 'saida_abate' | 'saida_venda' | 'transferencia_area' | 'mortalidade'
  // outros
  | 'outro'
  // nutricional planejado
  | 'ativacao_plano_nutricional'

export interface IInsumoUsado {
  estoqueItemId: Types.ObjectId
  nomeItem: string
  quantidade: number       // total consumed (after applying modoDosagem)
  doseInformada?: number   // value entered by user (per animal or per kg)
  modoDosagem?: string     // 'total' | 'por_animal' | 'por_kg'
  unidade: string
  custoUnitario?: number
}

export interface IManejoAgro extends Document {
  fazenda: Types.ObjectId
  lote?: Types.ObjectId              // direct ref to LoteGado (optional — pode ser por animal)
  animaisAlvo?: Types.ObjectId[]     // specific animals within the lot
  data: Date
  tipoManejo: TipoManejo
  insumosUsados: IInsumoUsado[]

  // saída de animais
  dadosVenda?: {
    compradorNome?: string
    quantidadeAnimais: number
    pesoTotalKg: number
    arrobasTotais?: number
    valorPorArroba?: number
    valorTotal: number
    notaFiscal?: string
    destino?: string
  }

  // entrada de animais
  dadosEntrada?: {
    fornecedorNome?: string
    quantidadeAnimais: number
    pesoTotalKg: number
    valorTotal: number
    origemLocal?: string
    notaFiscal?: string
  }

  // pesagem
  dadosPesagem?: {
    quantidadeAnimais: number
    pesoTotalKg: number
    pesagens?: Array<{ brinco: string; pesoKg: number }>
  }

  custoTotal?: number       // calculated from insumosUsados + serviços
  despesaId?: Types.ObjectId  // ref to auto-created Despesa
  responsavel?: string
  observacao?: string
  createdAt: Date
  updatedAt: Date
}

const InsumoUsadoSchema = new Schema<IInsumoUsado>(
  {
    estoqueItemId:  { type: Schema.Types.ObjectId, ref: 'EstoqueItemAgro', required: true },
    nomeItem:       { type: String, required: true },
    quantidade:     { type: Number, required: true, min: 0 },
    doseInformada:  { type: Number, min: 0 },
    modoDosagem:    { type: String },
    unidade:        { type: String, required: true },
    custoUnitario:  { type: Number },
  },
  { _id: false }
)

const ManejoAgroSchema = new Schema<IManejoAgro>(
  {
    fazenda: { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    lote:    { type: Schema.Types.ObjectId, ref: 'LoteGado' },
    animaisAlvo: [{ type: Schema.Types.ObjectId, ref: 'Animal' }],
    data: { type: Date, required: true },
    tipoManejo: {
      type: String,
      enum: [
        'vacinacao', 'vermifugacao', 'carrapaticida', 'exame_sanitario', 'tratamento',
        'inseminacao', 'diagnostico_gestacao', 'parto', 'desmama', 'monta_natural',
        'suplementacao', 'mineralizacao', 'troca_pasto',
        'pesagem',
        'entrada_lote', 'saida_abate', 'saida_venda', 'transferencia_area', 'mortalidade',
        'outro', 'ativacao_plano_nutricional',
      ],
      required: true,
    },
    insumosUsados: [InsumoUsadoSchema],
    dadosVenda: {
      compradorNome:    { type: String },
      quantidadeAnimais: { type: Number },
      pesoTotalKg:      { type: Number },
      arrobasTotais:    { type: Number },
      valorPorArroba:   { type: Number },
      valorTotal:       { type: Number },
      notaFiscal:       { type: String },
      destino:          { type: String },
    },
    dadosEntrada: {
      fornecedorNome:   { type: String },
      quantidadeAnimais: { type: Number },
      pesoTotalKg:      { type: Number },
      valorTotal:       { type: Number },
      origemLocal:      { type: String },
      notaFiscal:       { type: String },
    },
    dadosPesagem: {
      quantidadeAnimais: { type: Number },
      pesoTotalKg:       { type: Number },
      pesagens: [{
        brinco: { type: String },
        pesoKg: { type: Number },
        _id: false,
      }],
    },
    custoTotal:  { type: Number },
    despesaId:   { type: Schema.Types.ObjectId, ref: 'Despesa' },
    responsavel: { type: String },
    observacao:  { type: String },
  },
  { timestamps: true }
)

ManejoAgroSchema.index({ fazenda: 1, data: -1 })
ManejoAgroSchema.index({ lote: 1, data: -1 })
ManejoAgroSchema.index({ tipoManejo: 1, data: -1 })

export const ManejoAgro = model<IManejoAgro>('ManejoAgro', ManejoAgroSchema)
