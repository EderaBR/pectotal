import 'dotenv/config'
import mongoose from 'mongoose'
import { CulturaForrageira } from '../models/CulturaForrageira'

const CULTURAS = [
  {
    nome: 'Milho para Silagem',
    tipo: 'milho',
    produtividadeMV: { aguas: 45, seca: null, transicaoAguaSeca: 38, transicaoSecaAgua: 40 },
    produtividadeMS: { aguas: 14, seca: null, transicaoAguaSeca: 11, transicaoSecaAgua: 12 },
    densidadeSilagem: 700,
    bromatologia: { proteinaBruta: 7.5, ndt: 72, fdn: 48, fda: 26, energiaLiquidaLactacao: 1.50 },
    fonte: 'EMBRAPA Milho e Sorgo — Circular Técnica 158',
  },
  {
    nome: 'Sorgo para Silagem',
    tipo: 'sorgo',
    produtividadeMV: { aguas: 45, seca: 25, transicaoAguaSeca: 40, transicaoSecaAgua: 35 },
    produtividadeMS: { aguas: 12, seca: 7,  transicaoAguaSeca: 11, transicaoSecaAgua: 9.5 },
    densidadeSilagem: 650,
    bromatologia: { proteinaBruta: 6.5, ndt: 65, fdn: 56, fda: 33, energiaLiquidaLactacao: 1.38 },
    fonte: 'EMBRAPA Milho e Sorgo — Circular Técnica 160',
  },
  {
    nome: 'Capim Elefante (Napier)',
    tipo: 'capim_elefante',
    produtividadeMV: { aguas: 70, seca: 25, transicaoAguaSeca: 40, transicaoSecaAgua: 45 },
    produtividadeMS: { aguas: 14, seca: 5,  transicaoAguaSeca: 8,  transicaoSecaAgua: 9 },
    densidadeSilagem: 600,
    bromatologia: { proteinaBruta: 8.0, ndt: 58, fdn: 70, fda: 38, energiaLiquidaLactacao: 1.25 },
    fonte: 'EMBRAPA Gado de Leite — Comunicado Técnico 67',
  },
  {
    nome: 'Cana-de-açúcar',
    tipo: 'cana_acucar',
    produtividadeMV: { aguas: 90, seca: 80, transicaoAguaSeca: 85, transicaoSecaAgua: 88 },
    produtividadeMS: { aguas: 25, seca: 22, transicaoAguaSeca: 24, transicaoSecaAgua: 25 },
    densidadeSilagem: 700,
    bromatologia: { proteinaBruta: 3.0, ndt: 63, fdn: 55, fda: 32, energiaLiquidaLactacao: 1.35 },
    fonte: 'EMBRAPA Gado de Corte — Documentos 174',
  },
  {
    nome: 'BRS Capiaçu',
    tipo: 'capim_elefante',
    produtividadeMV: { aguas: 100, seca: 32, transicaoAguaSeca: 55, transicaoSecaAgua: 60 },
    produtividadeMS: { aguas: 20,  seca: 6.5, transicaoAguaSeca: 11, transicaoSecaAgua: 12 },
    densidadeSilagem: 580,
    bromatologia: { proteinaBruta: 8.0, ndt: 56, fdn: 70, fda: 40, energiaLiquidaLactacao: 1.20 },
    fonte: 'EMBRAPA Gado de Leite — Comunicado Técnico 261/2020',
  },
  {
    nome: 'Brachiaria brizantha cv. Piatã',
    tipo: 'braquiaria',
    produtividadeMV: { aguas: 30, seca: 10, transicaoAguaSeca: 18, transicaoSecaAgua: 22 },
    produtividadeMS: { aguas: 8.0, seca: 3.0, transicaoAguaSeca: 5.0, transicaoSecaAgua: 6.0 },
    densidadeSilagem: 580,
    bromatologia: { proteinaBruta: 11.0, ndt: 57, fdn: 67, fda: 36, energiaLiquidaLactacao: 1.22 },
    fonte: 'EMBRAPA Gado de Corte — Documentos 189',
  },
  {
    nome: 'Capim Mombaça (Panicum maximum cv. Mombaça)',
    tipo: 'panicum',
    produtividadeMV: { aguas: 35, seca: 10, transicaoAguaSeca: 20, transicaoSecaAgua: 25 },
    produtividadeMS: { aguas: 7.5, seca: 2.5, transicaoAguaSeca: 4.5, transicaoSecaAgua: 5.5 },
    densidadeSilagem: 560,
    bromatologia: { proteinaBruta: 11.0, ndt: 55, fdn: 69, fda: 37, energiaLiquidaLactacao: 1.18 },
    fonte: 'EMBRAPA Gado de Corte — Circular Técnica 41',
  },
  {
    nome: 'Capim Massai (Panicum maximum cv. Massai)',
    tipo: 'panicum',
    produtividadeMV: { aguas: 25, seca: 8, transicaoAguaSeca: 15, transicaoSecaAgua: 18 },
    produtividadeMS: { aguas: 5.5, seca: 2.0, transicaoAguaSeca: 3.5, transicaoSecaAgua: 4.0 },
    densidadeSilagem: 560,
    bromatologia: { proteinaBruta: 12.0, ndt: 55, fdn: 70, fda: 38, energiaLiquidaLactacao: 1.18 },
    fonte: 'EMBRAPA Gado de Corte / EMBRAPA Cerrados — Circular Técnica 41',
  },
  {
    nome: 'Estilosantes Campo Grande',
    tipo: 'leguminosa',
    produtividadeMV: { aguas: 18, seca: 6, transicaoAguaSeca: 10, transicaoSecaAgua: 12 },
    produtividadeMS: { aguas: 5.0, seca: 2.0, transicaoAguaSeca: 3.0, transicaoSecaAgua: 3.5 },
    densidadeSilagem: 550,
    bromatologia: { proteinaBruta: 16.0, ndt: 54, fdn: 58, fda: 38, energiaLiquidaLactacao: 1.15 },
    fonte: 'EMBRAPA Gado de Corte — Comunicado Técnico 98',
  },
  {
    nome: 'Brachiaria brizantha cv. Marandu',
    tipo: 'braquiaria',
    produtividadeMV: { aguas: 30, seca: 10, transicaoAguaSeca: 18, transicaoSecaAgua: 20 },
    produtividadeMS: { aguas: 7.5, seca: 3.5, transicaoAguaSeca: 5.0, transicaoSecaAgua: 5.5 },
    densidadeSilagem: 580,
    bromatologia: { proteinaBruta: 10.0, ndt: 56, fdn: 68, fda: 36, energiaLiquidaLactacao: 1.20 },
    fonte: 'EMBRAPA Cerrados — Documentos 292',
  },
]

async function seed() {
  await mongoose.connect(process.env.MONGO_URI!)
  for (const c of CULTURAS) {
    // filter null values from produtividade
    const mvClean = Object.fromEntries(Object.entries(c.produtividadeMV).filter(([, v]) => v != null))
    const msClean = Object.fromEntries(Object.entries(c.produtividadeMS).filter(([, v]) => v != null))
    await CulturaForrageira.findOneAndUpdate(
      { nome: c.nome },
      { ...c, produtividadeMV: mvClean, produtividadeMS: msClean },
      { upsert: true, runValidators: true }
    )
    console.log(`✓ ${c.nome}`)
  }
  await mongoose.disconnect()
  console.log('Seed concluído.')
}

seed().catch(err => { console.error(err); process.exit(1) })
