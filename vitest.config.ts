import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Для тестів, що монтують компоненти ядра (`// @vitest-environment jsdom`); стилі в тестах не збираються.
  plugins: [vue()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // config-timing імпортує пів ядра динамічно: на зайнятій машині 5 секунд за замовчуванням не вистачає.
    testTimeout: 20_000,
  },
})
