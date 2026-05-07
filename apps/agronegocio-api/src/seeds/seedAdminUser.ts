import 'dotenv/config'
import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import { User } from '../models/User'

const MONGO_URI = process.env.MONGO_URI
if (!MONGO_URI) { console.error('MONGO_URI não definido'); process.exit(1) }

const DEFAULT_EMAIL = process.env.SEED_EMAIL ?? 'fazendaedera@gmail.com'
const DEFAULT_SENHA = process.env.SEED_SENHA ?? 'temp1212'
const DEFAULT_NOME  = process.env.SEED_NOME  ?? 'Administrador'

async function run() {
  await mongoose.connect(MONGO_URI!)

  const existing = await User.findOne({ email: DEFAULT_EMAIL }).lean()
  if (existing) {
    console.log(`Usuário já existe: ${DEFAULT_EMAIL}`)
    return
  }

  const senhaHash = await bcrypt.hash(DEFAULT_SENHA, 10)
  await User.create({
    nome: DEFAULT_NOME,
    email: DEFAULT_EMAIL,
    senhaHash,
    perfil: 'proprietario',
    isAdmin: true,
    ativo: true,
    deveAlterarSenha: true,
  })

  console.log(`✅ Usuário admin criado: ${DEFAULT_EMAIL} / ${DEFAULT_SENHA}`)
  console.log('   ⚠️  Troque a senha no primeiro login.')
}

run()
  .catch(err => { console.error(err); process.exit(1) })
  .finally(() => mongoose.disconnect())
