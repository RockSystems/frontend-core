import { userEvent } from '@vitest/browser/context'
import { createApp, h, type App } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import DateRangeField from '../../src/components/filters/DateRangeField.vue'
import DateInput from '../../src/components/ui/inputs/low-level/DateInput.vue'
import { SharedConfig } from '../../src/config'

// These two are always on different days, so at least one of them differs from the browser's today.
const ZONES = ['Pacific/Kiritimati', 'Pacific/Pago_Pago']
const LABELS = {
  dateLocale: 'uk-UA', clear: 'clear', apply: 'apply', allDates: 'all', dateFormat: 'dd.mm.yyyy',
  monthNames: Array.from({ length: 12 }, (_, i) => `m${i + 1}`), monthShortNames: Array.from({ length: 12 }, (_, i) => `m${i + 1}`),
}

let app: App
let host: HTMLElement

function mount(timeZone: string | undefined, component: unknown, props: Record<string, unknown>): void {
  SharedConfig.configure({ labels: LABELS, timeZone } as never)
  host = document.createElement('div')
  document.body.append(host)
  app = createApp(() => h(component as never, props))
  app.mount(host)
}

const todayIn = (timeZone?: string): string => new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date())

/** The marked days; next month's grid repeats the edge days, so the same day may come twice. */
function marked(day: string): string[] {
  return [...new Set([...document.querySelectorAll(`${day}[data-today]`)].map(cell => cell.getAttribute('data-value')!.slice(0, 10)))]
}

afterEach(() => {
  app.unmount()
  host.remove()
})

describe('today in the calendars', () => {
  for (const zone of [...ZONES, undefined]) {
    const name = zone ?? 'the browser, without the setting'

    it(`the period field marks today of ${name}`, async () => {
      mount(zone, DateRangeField, { period: null, presets: [] })
      await userEvent.click(host.querySelector('.drf-trigger')!)
      expect(marked('.drf-cal__day')).toEqual([todayIn(zone)])
    })

    for (const withTime of [false, true]) {
      it(`the date field${withTime ? ' with time' : ''} marks today of ${name}`, async () => {
        mount(zone, DateInput, { modelValue: '', withTime })
        await userEvent.click(host.querySelector('.ui-date__icon')!)
        expect(marked('.ui-date-cal__day')).toEqual([todayIn(zone)])
      })
    }
  }
})
