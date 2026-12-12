import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'

// iPhone 長按、連點時的文字選取與拷貝選單：CSS 擋不住的情況（例如選到圖示的 SVG）在這裡再擋一次
document.addEventListener('selectstart', (e) => {
  const t = e.target as HTMLElement | null
  if (!t?.closest?.('input, textarea')) e.preventDefault()
})

const app = createApp(App)

app.use(createPinia())
app.use(router)

app.mount('#app')
