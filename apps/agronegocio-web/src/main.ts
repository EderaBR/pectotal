import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './style.css'

const app = createApp(App)
app.use(createPinia())
app.use(router)

import { useAuthStore } from './stores/auth'
const authStore = useAuthStore()

router.isReady().then(async () => {
  await authStore.initFromSession()
  if (authStore.isAuthenticated && router.currentRoute.value.path === '/login') {
    await router.replace('/')
  }
  app.mount('#app')
})
