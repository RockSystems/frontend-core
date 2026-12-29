// @vitest-environment jsdom
import { createApp, h, type App } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import ExportButton from '../../src/components/filters/ExportButton.vue'
import { SharedConfig } from '../../src/config'

let app: App

function caption(labels: Record<string, unknown>, format?: 'CSV' | 'XLSX'): string {
  SharedConfig.configure({ labels: { exportTitle: () => '', ...labels } } as never)
  const host = document.createElement('div')
  app = createApp(() => h(ExportButton, { run: async () => '', isExporting: false, format }))
  app.mount(host)

  return host.textContent!.trim()
}

afterEach(() => app.unmount())

describe('ExportButton', () => {
  it('takes its caption from the project', () => {
    expect(caption({ exportLabel: (format: string) => `Експорт ${format}` }, 'XLSX')).toBe('Експорт XLSX')
  })

  it('shows the bare format when the project gives no caption', () => {
    expect(caption({})).toBe('CSV')
  })
})
