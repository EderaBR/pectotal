import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('../views/LoginView.vue'), meta: { guest: true } },
    { path: '/', component: () => import('../views/HomeView.vue'), meta: { auth: true } },
    { path: '/agronegocio/grupos', component: () => import('../views/agronegocio/GruposAgroView.vue'), meta: { auth: true } },
    { path: '/agronegocio/fazendas', component: () => import('../views/agronegocio/FazendasView.vue'), meta: { auth: true } },
    // redirect bare fazenda id to the lotes section
    { path: '/agronegocio/fazendas/:id', redirect: to => `/agronegocio/fazendas/${to.params.id}/lotes` },
    { path: '/agronegocio/fazendas/:id/:secao', component: () => import('../views/agronegocio/FazendaDetailView.vue'), meta: { auth: true } },
    { path: '/agronegocio/animais/:id', component: () => import('../views/agronegocio/AnimalDetailView.vue'), meta: { auth: true } },
    { path: '/agronegocio/lotes/:id', component: () => import('../views/agronegocio/LoteDetailView.vue'), meta: { auth: true } },
    { path: '/agronegocio/manejos/:id', component: () => import('../views/agronegocio/ManejoDetailView.vue'), meta: { auth: true } },
    { path: '/agronegocio/compras/nova', component: () => import('../views/agronegocio/CompraFormView.vue'), meta: { auth: true } },
    { path: '/agronegocio/compras/:id', component: () => import('../views/agronegocio/CompraFormView.vue'), meta: { auth: true } },
    { path: '/agronegocio/vendas/nova', component: () => import('../views/agronegocio/VendaFormView.vue'), meta: { auth: true } },
    { path: '/agronegocio/vendas/:id', component: () => import('../views/agronegocio/VendaFormView.vue'), meta: { auth: true } },
    { path: '/agronegocio/silagem', component: () => import('../views/agronegocio/SilagemView.vue'), meta: { auth: true } },
    { path: '/agronegocio/fabrica-racao', component: () => import('../views/agronegocio/FabricaRacaoView.vue'), meta: { auth: true } },
    { path: '/agronegocio/plano-nutricional', component: () => import('../views/agronegocio/PlanoNutricionalView.vue'), meta: { auth: true } },
    { path: '/agronegocio/plano-nutricional/:id', component: () => import('../views/agronegocio/PlanoNutricionalView.vue'), meta: { auth: true } },
    { path: '/agronegocio/exigencias-nutricionais', component: () => import('../views/agronegocio/ExigenciasNutricionaisView.vue'), meta: { auth: true } },
    { path: '/admin/culturas-forrageiras', component: () => import('../views/agronegocio/CulturasForrageirasView.vue'), meta: { auth: true } },
    { path: '/admin/configuracao', component: () => import('../views/admin/ConfiguracaoPadraoView.vue'), meta: { auth: true } },
    { path: '/admin/usuarios', component: () => import('../views/admin/UsuariosListView.vue'), meta: { auth: true } },
    { path: '/despesas', component: () => import('../views/despesas/DespesasView.vue'), meta: { auth: true } },
    { path: '/despesas/nova', component: () => import('../views/despesas/DespesaFormView.vue'), meta: { auth: true } },
    { path: '/despesas/:id/editar', component: () => import('../views/despesas/DespesaFormView.vue'), meta: { auth: true } },
    { path: '/despesas/:id', component: () => import('../views/despesas/DespesaDetailView.vue'), meta: { auth: true } },
  ],
})

router.beforeEach((to, _from, next) => {
  const auth = useAuthStore()
  if (to.meta.auth && !auth.isAuthenticated) return next('/login')
  if (to.meta.guest && auth.isAuthenticated) return next('/')
  next()
})

export default router
