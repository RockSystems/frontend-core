import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import * as sass from 'sass'
import { parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

// Ядро ходить у кілька проєктів і не знає ні їхньої мови, ні кольорів, ні структури:
// усе проєктне приходить через SharedConfig і токени `additionalData`.

const ROOT = resolve(import.meta.dirname, '../..')
const SRC = join(ROOT, 'src')

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })
}

const files = walk(SRC)
const sources = files
  .filter(file => /\.(ts|vue)$/.test(file))
  .map(file => ({ file, name: relative(ROOT, file).replaceAll('\\', '/'), text: readFileSync(file, 'utf8').replaceAll('\r\n', '\n') }))

/** Текст без коментарів; рядки зберігають номери, щоб показати, де саме. */
function withoutComments(source: string): string {
  const blank = (match: string) => match.replace(/[^\n]/g, ' ')
  return source
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (match, before: string) => before + blank(match.slice(before.length)))
}

function styleBlocks(text: string): string[] {
  return [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1])
}

const styles = [
  ...sources.filter(({ file }) => file.endsWith('.vue')).flatMap(({ name, text }) => styleBlocks(text).map(css => ({ name, css }))),
  ...files.filter(file => file.endsWith('.scss')).map(file => ({ name: relative(ROOT, file).replaceAll('\\', '/'), css: readFileSync(file, 'utf8') })),
]

function importsOf(text: string): string[] {
  return [...text.matchAll(/(?:^|\s)(?:import|export)\s[^'"\n]*?from\s+['"]([^'"]+)['"]|(?:^|\s)import\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/gm)]
    .map(match => match[1] ?? match[2] ?? match[3])
}

/** Те, що йде в публічний пакет: `files` із package.json, сам package.json і README. */
function publicFiles(): string[] {
  const { files: published } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { files: string[] }

  return [
    join(ROOT, 'package.json'),
    join(ROOT, 'README.md'),
    ...published.flatMap(entry => (statSync(join(ROOT, entry)).isDirectory() ? walk(join(ROOT, entry)) : [join(ROOT, entry)])),
  ]
}

describe('core boundaries', () => {
  it('has sources to check', () => {
    expect(sources.length).toBeGreaterThan(50)
    expect(styles.length).toBeGreaterThan(10)
  })

  it('holds no UI text: labels come from SharedConfig', () => {
    const offenders = sources.flatMap(({ name, text }) =>
      withoutComments(text.replace(/<style[^>]*>[\s\S]*?<\/style>/g, ''))
        .split('\n')
        .flatMap((line, index) => (/[Ѐ-ӿ]/.test(line) ? [`${name}:${index + 1}  ${line.trim()}`] : [])),
    )

    expect(offenders, 'Перенесіть текст у SharedConfig.labels (src/config.ts)').toEqual([])
  })

  it('holds no Latin text in templates either', () => {
    type Node = { type: number, content?: unknown, loc: { start: { line: number } }, props?: Node[], children?: Node[], name?: string, value?: { content: string } }
    const TEXT = 2
    const ATTRIBUTE = 6
    const spoken = /^(title|placeholder|alt|label|aria-label|description)$/
    const word = /[a-z]{2,}/i

    function textsOf(node: Node): string[] {
      const own = node.type === TEXT && word.test(String(node.content)) ? [`${node.loc.start.line}  ${String(node.content).trim()}`] : []
      const attributes = (node.props ?? [])
        .filter(prop => prop.type === ATTRIBUTE && spoken.test(prop.name ?? '') && word.test(prop.value?.content ?? ''))
        .map(prop => `${prop.loc.start.line}  ${prop.name}="${prop.value?.content}"`)

      return [...own, ...attributes, ...(node.children ?? []).flatMap(textsOf)]
    }

    const offenders = sources.filter(({ name }) => name.endsWith('.vue')).flatMap(({ name, text }) => {
      const root = parse(text).descriptor.template?.ast

      return root ? textsOf(root as unknown as Node).map(found => `${name}:${found}`) : []
    })

    expect(offenders, 'Перенесіть текст у SharedConfig.labels (src/config.ts)').toEqual([])
  })

  it('keeps private things out of the public package', () => {
    const forbidden = [
      /ghp_\w{20,}|gho_\w{20,}|github_pat_\w{20,}|npm_[A-Za-z0-9]{30,}|sk-[\w-]{20,}|AKIA[0-9A-Z]{16}/,
      /-----BEGIN [A-Z ]*PRIVATE KEY/,
      /sslip\.io|\b(?:\d{1,3}\.){3}\d{1,3}\b/,
      /\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b/,
      /rockwheel|rockstaff|rocktir/i,
      /\bTIR\b/,
    ]

    const offenders = publicFiles().flatMap(file =>
      readFileSync(file, 'utf8').split('\n').flatMap((line, index) =>
        forbidden.some(pattern => pattern.test(line)) ? [`${relative(ROOT, file).replaceAll('\\', '/')}:${index + 1}`] : [],
      ),
    )

    expect(offenders, 'Пакет публічний: приберіть це, а секрет одразу відкличте').toEqual([])
  })

  it('imports only itself by relative path and declared peer dependencies', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { peerDependencies: Record<string, string> }
    const packageOf = (id: string) => id.split('/').slice(0, id.startsWith('@') ? 2 : 1).join('/')

    const offenders = sources.flatMap(({ file, name, text }) =>
      importsOf(withoutComments(text)).flatMap((id) => {
        if (id.startsWith('.')) {
          return relative(SRC, resolve(dirname(file), id)).startsWith('..') ? [`${name}: виходить за межі ядра: ${id}`] : []
        }
        if (id.startsWith('@/')) return [`${name}: аліас проєкту: ${id}`]

        return packageOf(id) in pkg.peerDependencies ? [] : [`${name}: не в peerDependencies: ${id}`]
      }),
    )

    expect(offenders).toEqual([])
  })

  it('table components bring their column types along', () => {
    // Інакше типи є лише там, де проєкт сам додав table.d.ts у tsconfig, а `exclude: node_modules` його відкидає.
    const offenders = sources
      .filter(({ text }) => /columnDef\.meta|\.meta\?\.(align|hint|emphasis)/.test(text))
      .filter(({ text }) => !text.includes("from '../../types/table'"))
      .map(({ name }) => name)

    expect(offenders).toEqual([])
  })

  it('paints only with project tokens', () => {
    // Дозволені лише нейтральні тіні, затемнення під модалкою й білий значок на залитій кнопці
    // чи на темному тлі переглядача зображень.
    const allowed = /^rgba\((0, 0, 0|15, 20, 30), [\d.]+\)$/
    const whiteAllowed = ['src/components/ui/UiIconButton.vue', 'src/components/modals/ImageViewerModal.vue']

    // Пресет (`styles/presets/*`) — це і є підключувана палітра вигляду: його кольори — свідомий
    // вибір, проєкт вмикає його сам. Решта ядра фарбує лише токенами.
    const offenders = styles.filter(({ name }) => !name.startsWith('src/styles/presets/')).flatMap(({ name, css }) =>
      [...withoutComments(css).matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)$]*\)/g)]
        .map(match => match[0])
        .filter(literal => !allowed.test(literal) && !(whiteAllowed.includes(name) && literal === '#fff'))
        .map(literal => `${name}: ${literal}`),
    )

    expect(offenders, 'Колір задає проєкт: візьміть токен із контракту (README)').toEqual([])
  })

  it('compiles every style with nothing but the token contract', () => {
    const failures = styles.flatMap(({ name, css }) => {
      try {
        sass.compileString(`@use "tokens" as *;\n${css}`, {
          loadPaths: [join(ROOT, 'tests/fixtures')],
          logger: sass.Logger.silent,
        })

        return []
      }
      catch (error) {
        return [`${name}: ${(error as Error).message.split('\n')[0]}`]
      }
    })

    expect(failures, 'Стиль бере те, чого немає в контракті: tests/fixtures/_tokens.scss').toEqual([])
  })

  it('compiles when the project gives colors as CSS variables, so a theme can switch at runtime', () => {
    // Той самий контракт, але кольори — `var(--…)`, як у проєкту з темною темою. Sass-функції
    // кольору (`rgba($color-…)`, `color.adjust`) на такому значенні падають: лише `color-mix()`.
    const contract = readFileSync(join(ROOT, 'tests/fixtures/_tokens.scss'), 'utf8')
      .replaceAll('\r\n', '\n')
      .replace(/^(\$color-([a-z-]+)):\s*#[0-9a-f]+;/gim, '$1: var(--$2);')
    const failures = styles.flatMap(({ name, css }) => {
      try {
        const out = sass.compileString(`${contract}\n${css}`, { logger: sass.Logger.silent }).css

        // Sass пропускає `rgba(var(--…), a)` як звичайний CSS, але браузер таке правило відкидає.
        return /\b(rgba?|hsla?)\(\s*var\(/.test(out) ? [`${name}: rgba() над змінною — браузер відкине правило`] : []
      }
      catch (error) {
        return [`${name}: ${(error as Error).message.split('\n')[0]}`]
      }
    })

    expect(failures, 'Колір рахується функцією Sass: замініть на color-mix()').toEqual([])
  })

  it('the soft preset puts the chosen day on the fill its text colour is made for', () => {
    // The number takes $color-on-selected, so any other fill breaks the contrast the contract promises.
    const contract = readFileSync(join(ROOT, 'tests/fixtures/_tokens.scss'), 'utf8').replace(/^\$color-selected:.*$/m, '$color-selected: #010203;')
    const { css } = sass.compileString(`${contract}\n${readFileSync(join(SRC, 'styles/presets/soft.scss'), 'utf8')}`, { logger: sass.Logger.silent })

    expect(css).toContain('--ui-date-end-circle: #010203;')
  })

  it('every CSS variable falls back to the current look', () => {
    // Проєкт, що не задає `--ui-*` (Rockwheel), має виглядати як раніше: кожна ручка — із
    // запасним значенням, `var(--ui-card-radius, 12px)`, а не голе `var(--ui-card-radius)`. Будь-яка
    // інша змінна без нього — чиясь проєктна: де її немає, браузер відкидає все правило.
    // Без запасного — лише свої (`--_*`) і ті, що ставить бібліотека: reka-ui, а в тостах vue-sonner.
    // Пресет сам задає свої змінні (`--ui-pastel-*`), йому запасне значення не потрібне.
    const isGiven = (name: string, variable: string) =>
      /^--(_|reka-)/.test(variable) || (name === 'src/styles/toast.scss' && ['--offset', '--lift'].includes(variable))
    const bare = styles.filter(({ name }) => !name.startsWith('src/styles/presets/')).flatMap(({ name, css }) =>
      [...withoutComments(css).matchAll(/var\(\s*(--[\w-]+)\s*\)/g)]
        .filter(match => !isGiven(name, match[1]))
        .map(match => `${name}: ${match[1]}`),
    )

    expect(bare, 'Дайте запасне значення з контракту токенів: проєкт може цієї змінної не мати').toEqual([])
  })
})
