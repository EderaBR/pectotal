import 'dotenv/config'
import { createApp, attachErrorHandlers } from '@ederamgmt/shared-auth'

import authRouter        from './routes/auth'
import gruposAgroRouter  from './routes/gruposAgro'
import fazendasRouter    from './routes/fazendas'
import lotesRouter       from './routes/lotes'
import animaisAgroRouter from './routes/animaisAgro'
import areasAgroRouter   from './routes/areasAgro'
import piquetesRouter    from './routes/piquetes'
import manejoAgroRouter  from './routes/manejoAgro'
import estoqueAgroRouter from './routes/estoqueAgro'
import despesasRouter    from './routes/despesas'
import kpiRouter         from './routes/kpi'
import silagemRouter     from './routes/silagem'
import capineirasRouter  from './routes/capineiras'
import fabricaRouter        from './routes/fabrica'
import comprasAnimaisRouter    from './routes/comprasAnimais'
import vendasAnimaisRouter     from './routes/vendasAnimais'
import pedidosCompraEstoqueRouter from './routes/pedidosCompraEstoque'
import planoNutricionalRouter       from './routes/planoNutricional'
import exigenciasNutricionaisRouter from './routes/exigenciasNutricionais'
import fornecedoresRouter           from './routes/fornecedores'
import culturaForrageirasRouter     from './routes/culturasForrageiras'
import usersRouter                   from './routes/users'
import backupRouter                  from './routes/backup'

const app = createApp()

// Mount routes
app.use('/api/auth',         authRouter)
app.use('/api/grupos-agro',  gruposAgroRouter)
app.use('/api/fazendas',     fazendasRouter)
app.use('/api/lotes',        lotesRouter)
app.use('/api/animais-agro', animaisAgroRouter)
app.use('/api/areas-agro',   areasAgroRouter)
app.use('/api/piquetes',     piquetesRouter)
app.use('/api/manejo-agro',  manejoAgroRouter)
app.use('/api/estoque-agro', estoqueAgroRouter)
app.use('/api/despesas',     despesasRouter)
app.use('/api/kpi',          kpiRouter)
app.use('/api/silagem',        silagemRouter)
app.use('/api/capineiras',    capineirasRouter)
app.use('/api/fabrica',        fabricaRouter)
app.use('/api/compras-animais',     comprasAnimaisRouter)
app.use('/api/vendas-animais',      vendasAnimaisRouter)
app.use('/api/pedidos-compra-estoque', pedidosCompraEstoqueRouter)
app.use('/api/planos-nutricionais',     planoNutricionalRouter)
app.use('/api/exigencias-nutricionais', exigenciasNutricionaisRouter)
app.use('/api/fornecedores',            fornecedoresRouter)
app.use('/api/culturas-forrageiras',   culturaForrageirasRouter)
app.use('/api/users',                  usersRouter)
app.use('/api/backup',                 backupRouter)

// 404 + error handler — must come after all routes
attachErrorHandlers(app)

export default app
