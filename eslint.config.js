import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'
import pluginVue from 'eslint-plugin-vue'

// Days are counted in the project's time zone, not in the browser's: see clock.helper.ts.
const message = 'Now and today come only from ClockHelper: it knows the time zone of the project.'
const CLOCK = [
  { selector: 'CallExpression[callee.name="dayjs"][arguments.length=0]', message },
  { selector: 'NewExpression[callee.name="Date"][arguments.length=0]', message },
  { selector: 'Identifier[name="getLocalTimeZone"]', message },
]

export default defineConfigWithVueTs(
  { ignores: ['node_modules/**'] },
  pluginVue.configs['flat/essential'],
  vueTsConfigs.recommended,
  {
    rules: {
      'vue/multi-word-component-names': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': 'warn',
      '@typescript-eslint/no-empty-object-type': 'off',
    },
  },
  {
    // `@/` у кожному проєкті веде в інше місце, тож усередині ядра лише відносні імпорти.
    files: ['src/**'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [{
          group: ['@/*', '**/shared/**', '**/entities/**', '**/features/**', '**/pages/**', '**/app/**', '**/layouts/**'],
          message: 'Ядро не знає проєктів: лише відносні імпорти всередині ядра й пакети. Потрібне від проєкту передається через SharedConfig.',
        }],
      }],
      // Початок тижня dayjs бере з локалі, а проєкт може її не ставити: «цей тиждень» починався з неділі.
      'no-restricted-syntax': ['error', {
        selector: 'CallExpression[callee.property.name=/^(startOf|endOf)$/] > Literal[value=/^(weeks?|w)$/]',
        message: 'Тиждень — лише через WeekHelper: startOf і endOf беруть його початок із локалі dayjs.',
      }, ...CLOCK],
    },
  },
)
