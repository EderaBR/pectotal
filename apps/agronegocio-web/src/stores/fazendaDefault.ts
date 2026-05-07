import { defineStore } from 'pinia'
import { ref } from 'vue'

const STORAGE_KEY = 'agroDefaultFazendaId'

export const useFazendaDefaultStore = defineStore('fazendaDefault', () => {
  const defaultFazendaId   = ref(localStorage.getItem(STORAGE_KEY) ?? '')
  const defaultFazendaNome = ref('')

  function setDefault(id: string, nome: string) {
    defaultFazendaId.value   = id
    defaultFazendaNome.value = nome
    localStorage.setItem(STORAGE_KEY, id)
  }

  function clearDefault() {
    defaultFazendaId.value   = ''
    defaultFazendaNome.value = ''
    localStorage.removeItem(STORAGE_KEY)
  }

  return { defaultFazendaId, defaultFazendaNome, setDefault, clearDefault }
})
