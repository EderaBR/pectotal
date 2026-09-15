/**
 * LoteGado + Animal — cattle lot and individual animal tracking.
 * Supports KPIs: GMD, Rendimento de Carcaça, Custo/@, etc.
 */
import mongoose, { Document, Schema } from 'mongoose'

export type FaseProdutiva = 'cria' | 'recria' | 'engorda' | 'terminacao' | 'reproducao'
export type CategoriaAnimal = 'bezerro' | 'bezerra' | 'garrote' | 'novilho' | 'novilha' | 'touro' | 'vaca' | 'boi'
export type StatusLote = 'ativo' | 'finalizado' | 'abatido' | 'vendido'
export type OrigemAnimal = 'proprio' | 'comprado' | 'arrendado'

export interface ILoteGado extends Document {
  nome: string
  fazenda: mongoose.Types.ObjectId
  area?: mongoose.Types.ObjectId       // AreaAgro atual
  // Não exigidos na criação — derivados automaticamente da categoria
  // predominante dos animais atribuídos ao lote (ver loteService.
  // recalcularClassificacaoLote), recalculados a cada atribuição/entrada.
  // Continuam editáveis manualmente para correção pontual.
  fase?: FaseProdutiva
  categoria?: CategoriaAnimal
  status: StatusLote

  dataEntrada: Date
  dataSaida?: Date

  quantidadeEntrada: number
  quantidadeAtual: number

  pesoEntradaTotalKg: number
  pesoAtualTotalKg?: number
  pesoSaidaTotalKg?: number

  historicoPosicao: Array<{
    area: mongoose.Types.ObjectId
    piquete?: mongoose.Types.ObjectId
    dataEntrada: Date
    dataSaida?: Date
  }>

  estacaoMontaInicio?: Date
  estacaoMontaFim?: Date

  custoTotalAcumulado: number

  observacao?: string
  ativo: boolean
  criadoPor: mongoose.Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

export interface IAnimal extends Document {
  lote: mongoose.Types.ObjectId
  fazenda: mongoose.Types.ObjectId     // denormalized for queries
  brinco: number
  brincoEletronico?: string
  nome?: string
  sexo: 'M' | 'F'
  raca: string
  categoria: CategoriaAnimal
  dataNascimento?: Date
  dataEntrada: Date
  pesoEntradaKg?: number
  pesoAtualKg?: number
  pesoInicialKg?: number
  gmdTotalKg?: number
  duracaoPesagemDias?: number
  expectativaPesoCompraKg?: number
  valorAquisicao?: number
  dataCompra?: Date
  compraId?: mongoose.Types.ObjectId    // origem: CompraAnimal que gerou este registro
  foto?: string                         // URL
  sisbov?: string
  origem: OrigemAnimal

  pesagens: Array<{
    data: Date
    pesoKg: number
    gmdDesdeAnterior?: number
    responsavel?: string
  }>

  partos: Array<{
    data: Date
    bezzeiroId?: mongoose.Types.ObjectId
    pesoBezerroKg?: number
  }>

  ocorrenciasSaude: Array<{
    data: Date
    tipo: string
    descricao: string
    custo?: number
  }>

  status: 'ativo' | 'morto' | 'vendido' | 'abatido'
  dataSaida?: Date
  pesoSaidaKg?: number
  valorVenda?: number

  criadoPor: mongoose.Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

const LoteGadoSchema = new Schema<ILoteGado>(
  {
    nome:     { type: String, required: true, trim: true },
    fazenda:  { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    area:     { type: Schema.Types.ObjectId, ref: 'AreaAgro' },
    fase: {
      type: String,
      enum: ['cria', 'recria', 'engorda', 'terminacao', 'reproducao'],
    },
    categoria: {
      type: String,
      enum: ['bezerro', 'bezerra', 'garrote', 'novilho', 'novilha', 'touro', 'vaca', 'boi'],
    },
    status: { type: String, enum: ['ativo', 'finalizado', 'abatido', 'vendido'], default: 'ativo' },
    dataEntrada: { type: Date, required: true },
    dataSaida:   { type: Date },
    quantidadeEntrada: { type: Number, default: 0, min: 0 },
    quantidadeAtual:   { type: Number, required: true, min: 0 },
    pesoEntradaTotalKg: { type: Number, default: 0, min: 0 },
    pesoAtualTotalKg:   { type: Number },
    pesoSaidaTotalKg:   { type: Number },
    historicoPosicao: [
      {
        area:        { type: Schema.Types.ObjectId, ref: 'AreaAgro', required: true },
        piquete:     { type: Schema.Types.ObjectId, ref: 'Piquete' },
        dataEntrada: { type: Date, required: true },
        dataSaida:   { type: Date },
        _id: false,
      },
    ],
    estacaoMontaInicio: { type: Date },
    estacaoMontaFim:    { type: Date },
    custoTotalAcumulado: { type: Number, default: 0 },
    observacao: { type: String },
    ativo:      { type: Boolean, default: true },
    criadoPor:  { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
)

const AnimalSchema = new Schema<IAnimal>(
  {
    lote:    { type: Schema.Types.ObjectId, ref: 'LoteGado', required: true },
    fazenda: { type: Schema.Types.ObjectId, ref: 'Fazenda', required: true },
    brinco:          { type: Number, required: true },
    brincoEletronico: { type: String },
    nome:      { type: String },
    sexo:      { type: String, enum: ['M', 'F'], required: true },
    raca:      { type: String, required: true, trim: true },
    categoria: {
      type: String,
      enum: ['bezerro', 'bezerra', 'garrote', 'novilho', 'novilha', 'touro', 'vaca', 'boi'],
      required: true,
    },
    dataNascimento: { type: Date },
    dataEntrada:    { type: Date, required: true },
    pesoEntradaKg:           { type: Number, min: 0 },
    pesoAtualKg:             { type: Number, min: 0 },
    pesoInicialKg:           { type: Number, min: 0 },
    gmdTotalKg:              { type: Number },
    duracaoPesagemDias:      { type: Number, min: 0 },
    expectativaPesoCompraKg: { type: Number, min: 0 },
    valorAquisicao: { type: Number },
    dataCompra:     { type: Date },
    compraId:       { type: Schema.Types.ObjectId, ref: 'CompraAnimal' },
    foto:           { type: String },
    sisbov:         { type: String },
    origem: {
      type: String,
      enum: ['proprio', 'comprado', 'arrendado'],
      default: 'comprado',
    },
    pesagens: [
      {
        data:             { type: Date, required: true },
        pesoKg:           { type: Number, required: true },
        gmdDesdeAnterior: { type: Number },
        responsavel:      { type: String },
        _id: false,
      },
    ],
    partos: [
      {
        data:          { type: Date, required: true },
        bezzeiroId:    { type: Schema.Types.ObjectId, ref: 'Animal' },
        pesoBezerroKg: { type: Number },
        _id: false,
      },
    ],
    ocorrenciasSaude: [
      {
        data:      { type: Date, required: true },
        tipo:      { type: String, required: true },
        descricao: { type: String, required: true },
        custo:     { type: Number },
        _id: false,
      },
    ],
    status: { type: String, enum: ['ativo', 'morto', 'vendido', 'abatido'], default: 'ativo' },
    dataSaida:   { type: Date },
    pesoSaidaKg: { type: Number },
    valorVenda:  { type: Number },
    criadoPor:   { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
)

LoteGadoSchema.index({ fazenda: 1, status: 1 })
LoteGadoSchema.index({ fase: 1, status: 1 })
AnimalSchema.index({ lote: 1, status: 1 })
AnimalSchema.index({ fazenda: 1, status: 1 })
AnimalSchema.index({ compraId: 1 })
// Único apenas entre animais ATIVOS: brincos físicos são reaproveitados, então o
// mesmo número pode voltar a existir na mesma fazenda depois que o animal anterior
// sai (vendido/morto/abatido). A checagem "real" (que também cobre lançamentos
// retroativos) é feita em animalAgroService.checkBrincoDisponivel, comparando
// dataEntrada/dataSaida; este índice é a rede de segurança no nível do banco.
AnimalSchema.index(
  { brinco: 1, fazenda: 1 },
  { unique: true, partialFilterExpression: { status: 'ativo' } }
)

export const LoteGado = mongoose.model<ILoteGado>('LoteGado', LoteGadoSchema)
export const Animal   = mongoose.model<IAnimal>('Animal', AnimalSchema)
