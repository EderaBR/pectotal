import { Schema, model, Document, Types } from 'mongoose'

export interface IAnimaisSnapshotVenda {
  animalId: Types.ObjectId
  brinco: number | string
  nome?: string
  raca?: string
  categoria?: string
  pesoKg?: number
  destino?: string
  // Denormalizado no momento da venda (mesmo raciocínio de brinco/raça/categoria
  // acima): o animal pode mudar de lote depois, ou o lote pode ser renomeado/
  // excluído — o snapshot preserva o que era verdade quando a venda foi feita.
  loteId?: Types.ObjectId
  loteNome?: string
}

export type TipoVenda = 'frigorifico' | 'terminador' | 'outro'
export type StatusApuracaoRendimento = 'nao_aplicavel' | 'pendente' | 'apurado'

export interface IRendimentoCarcaca {
  // Um dos dois é informado pelo usuário; o outro é derivado (ver
  // vendaAnimalService.registrarRendimentoCarcaca).
  percentualRendimento?: number
  pesoCarcacaTotalKg: number
  arrobasApuradas: number     // pesoCarcacaTotalKg / 15
  valorTotalApurado: number   // valorPorUnidade * arrobasApuradas
  romaneio?: string
  observacao?: string
  dataApuracao: Date
  apuradoPor: Types.ObjectId
}

export interface IVendaAnimal extends Document {
  fazenda: Types.ObjectId
  data: Date
  comprador?: string
  // Frigorífico: abate — sujeito a acerto por rendimento de carcaça.
  // Terminador: outra fazenda que compra para recria/engorda — sem abate, sem acerto.
  tipoVenda: TipoVenda
  vendaEm: 'cabeca' | 'kg' | 'arroba'
  pesoTotalKg?: number
  arrobasTotais?: number
  valorPorUnidade: number
  valorTotal: number
  frete: number
  fretePagoPeloComprador: boolean
  aplicarMarkup: boolean
  animaisSnapshot: IAnimaisSnapshotVenda[]
  notaFiscal?: string
  observacao?: string
  criadoPor: Types.ObjectId

  // Só relevante quando tipoVenda === 'frigorifico' && vendaEm === 'arroba'.
  // 'nao_aplicavel' nos demais casos (venda por cabeça/kg, ou para terminador).
  statusApuracaoRendimento: StatusApuracaoRendimento
  // Snapshot do que foi negociado "em pé" (peso vivo), preservado mesmo após
  // a apuração sobrescrever arrobasTotais/valorTotal com os valores reais.
  estimativaArrobasTotais?: number
  estimativaValorTotal?: number
  rendimentoCarcaca?: IRendimentoCarcaca

  createdAt: Date
  updatedAt: Date
}

const AnimaisSnapshotVendaSchema = new Schema<IAnimaisSnapshotVenda>(
  {
    animalId:  { type: Schema.Types.ObjectId, ref: 'Animal', required: true },
    brinco:    { type: Schema.Types.Mixed, required: true },
    nome:      { type: String },
    raca:      { type: String },
    categoria: { type: String },
    pesoKg:    { type: Number },
    destino:   { type: String },
    loteId:    { type: Schema.Types.ObjectId, ref: 'LoteGado' },
    loteNome:  { type: String },
  },
  { _id: false }
)

const RendimentoCarcacaSchema = new Schema<IRendimentoCarcaca>(
  {
    percentualRendimento: { type: Number, min: 0, max: 100 },
    pesoCarcacaTotalKg:   { type: Number, required: true, min: 0 },
    arrobasApuradas:      { type: Number, required: true, min: 0 },
    valorTotalApurado:    { type: Number, required: true, min: 0 },
    romaneio:    { type: String, trim: true },
    observacao:  { type: String },
    dataApuracao: { type: Date, required: true },
    apuradoPor:   { type: Schema.Types.ObjectId, required: true },
  },
  { _id: false }
)

const VendaAnimalSchema = new Schema<IVendaAnimal>(
  {
    fazenda:   { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    data:      { type: Date, required: true },
    comprador: { type: String, trim: true },
    tipoVenda: {
      type: String,
      enum: ['frigorifico', 'terminador', 'outro'],
      default: 'outro',
    },
    vendaEm: {
      type: String,
      enum: ['cabeca', 'kg', 'arroba'],
      required: true,
    },
    pesoTotalKg:    { type: Number },
    arrobasTotais:  { type: Number },
    valorPorUnidade: { type: Number, required: true, min: 0 },
    valorTotal:      { type: Number, required: true, min: 0 },
    frete:           { type: Number, default: 0, min: 0 },
    fretePagoPeloComprador: { type: Boolean, default: false },
    aplicarMarkup:          { type: Boolean, default: false },
    animaisSnapshot: { type: [AnimaisSnapshotVendaSchema], default: [] },
    notaFiscal:  { type: String, trim: true },
    observacao:  { type: String },
    criadoPor:   { type: Schema.Types.ObjectId, required: true },

    statusApuracaoRendimento: {
      type: String,
      enum: ['nao_aplicavel', 'pendente', 'apurado'],
      default: 'nao_aplicavel',
    },
    estimativaArrobasTotais: { type: Number },
    estimativaValorTotal:    { type: Number },
    rendimentoCarcaca:       { type: RendimentoCarcacaSchema },
  },
  { timestamps: true }
)

VendaAnimalSchema.index({ fazenda: 1, data: -1 })
VendaAnimalSchema.index({ fazenda: 1, statusApuracaoRendimento: 1 })

export const VendaAnimal = model<IVendaAnimal>('VendaAnimal', VendaAnimalSchema)
