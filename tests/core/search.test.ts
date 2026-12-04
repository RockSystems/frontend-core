import { afterEach, describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { useFuzzySearch } from '../../src/composables/useFuzzySearch'
import { SharedConfig } from '../../src/config'
import { SearchHelper } from '../../src/helpers/search.helper'

// Розкладку знає проєкт; тут — кілька клавіш, щоб не тягнути бібліотеку в ядро.
const KEYS: Record<string, string> = { g: 'п', h: 'р', b: 'и', d: 'в', t: 'е', n: 'т', k: 'л', f: 'а', l: 'д' }
const swap = (text: string) => [...text].map(char => KEYS[char] ?? char).join('')

function configure(searchVariants?: (query: string) => readonly string[]): void {
  SharedConfig.configure({ labels: {}, searchVariants } as never)
}

describe('SearchHelper.variants', () => {
  afterEach(() => configure())

  it('returns the query alone without searchVariants', () => {
    configure()
    expect(SearchHelper.variants('  Київ ')).toEqual(['київ'])
  })

  it('adds the project variants, lowercased and without duplicates', () => {
    configure(query => [swap(query), query.toUpperCase(), ' '])
    expect(SearchHelper.variants('ghbdtn')).toEqual(['ghbdtn', 'привет'])
  })

  it('gives nothing for an empty query', () => {
    configure(query => [swap(query)])
    expect(SearchHelper.variants('   ')).toEqual([])
  })
})

describe('useFuzzySearch with variants', () => {
  const cities = [{ name: 'Біла Церква' }, { name: 'Київ' }, { name: 'Дніпро' }, { name: 'Привітне' }]

  it('finds by the query typed in the other layout', () => {
    configure(query => [swap(query)])
    const query = ref('ghbdtn')
    const found = useFuzzySearch(cities, query, ['name'])

    expect(found.value.map(city => city.name)).toContain('Привітне')
  })

  it('keeps the plain search as it was', () => {
    configure()
    const query = ref('')
    const found = useFuzzySearch(cities, query, ['name'])

    expect(found.value).toHaveLength(4)
    query.value = 'київ'
    expect(found.value.map(city => city.name)).toEqual(['Київ'])
  })
})
