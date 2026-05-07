<template>
  <div class="min-h-screen flex items-center justify-center bg-gray-50">
    <div class="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 w-full max-w-sm">
      <h1 class="text-2xl font-bold text-gray-900 mb-1">Edera Manager</h1>
      <p class="text-sm text-gray-500 mb-6">Agronegócio</p>
      <form @submit.prevent="handleLogin" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">Email</label>
          <input v-model="email" type="email" required autocomplete="email"
            class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">Senha</label>
          <input v-model="senha" type="password" required autocomplete="current-password"
            class="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500" />
        </div>
        <p v-if="erro" class="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-lg">{{ erro }}</p>
        <button type="submit" :disabled="auth.isLoading"
          class="w-full bg-green-600 text-white py-2.5 rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50 transition-colors">
          {{ auth.isLoading ? 'Entrando...' : 'Entrar' }}
        </button>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const auth = useAuthStore()
const router = useRouter()
const email = ref('')
const senha = ref('')
const erro = ref('')

async function handleLogin() {
  erro.value = ''
  try {
    await auth.login(email.value, senha.value)
    router.push('/')
  } catch (e) {
    erro.value = e instanceof Error ? e.message : 'Erro ao fazer login'
  }
}
</script>
