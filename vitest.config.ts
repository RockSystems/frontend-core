import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { join } from 'node:path'

// Токени проєкту в тестах — із контракту `_tokens.scss`: так само їх дає проєкт через additionalData.
const tokens = join(import.meta.dirname, 'tests/fixtures/_tokens.scss').replaceAll('\\', '/')

export default defineConfig({
  test: {
    projects: [
      {
        // Для тестів, що монтують компоненти ядра (`// @vitest-environment jsdom`); стилі в тестах не збираються.
        plugins: [vue()],
        test: {
          name: 'core',
          include: ['tests/core/**/*.test.ts'],
          environment: 'node',
          // config-timing імпортує пів ядра динамічно: на зайнятій машині 5 секунд за замовчуванням не вистачає.
          testTimeout: 20_000,
        },
      },
      {
        // Розміри рахує лише справжній браузер: jsdom дає нулі, тому ширини колонок ламались непомітно.
        // Chrome — встановлений у системі, нічого не завантажуємо.
        plugins: [vue()],
        // Бібліотеку, якої немає у старому кеші, Vite знаходив посеред тестів і перезавантажував їх:
        // у тесті виявлялись дві її копії. Збираємо їх щоразу на старті.
        optimizeDeps: { force: true },
        css: { preprocessorOptions: { scss: { additionalData: `@use '${tokens}' as *;\n` } } },
        test: {
          name: 'browser',
          include: ['tests/browser/**/*.test.ts'],
          testTimeout: 20_000,
          browser: {
            enabled: true,
            provider: 'playwright',
            headless: true,
            screenshotFailures: false,
            viewport: { width: 1200, height: 800 },
            // Playwright ховає смуги прокрутки, а в людини вони займають місце: без них не видно ні
            // як рухаються колонки, ні як вікно їде вбік.
            instances: [{ browser: 'chromium', launch: { channel: 'chrome', ignoreDefaultArgs: ['--hide-scrollbars'] } }],
          },
        },
      },
    ],
  },
})
