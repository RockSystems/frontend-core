// Межа колонки в шапці: тягнуть мишею чи пальцем, подвійний клік — автоматична ширина.
// Як в Excel: рухається лише своя колонка, решта лишаються своєї ширини й зсуваються.

import { useEventListener } from '@vueuse/core'
import { onScopeDispose, watch, type Ref } from 'vue'

/** Вужче колонку руками не стиснути: лишається місце на «…» і межу. */
const MIN_WIDTH = 40

export function useColumnResize(options: {
  table: Readonly<Ref<HTMLTableElement | null>>
  isEnabled: () => boolean
  /** Взялись за межу: поставити всім колонкам ширини в пікселях. */
  onStart: () => void
  /** Відпустили на новій ширині. */
  onResize: (column: string, width: number) => void
  /** Подвійний клік по межі. */
  onAuto: (column: string) => void
  /** Відпустили, не зсунувши (і перший клік подвійного). */
  onCancel: () => void
}) {
  let drag: {
    handle: Element
    cell: HTMLTableCellElement
    column: string
    startX: number
    startWidth: number
    tableWidth: number
    /** Місце під смугу прокрутки в останній колонці: до її власної ширини не належить. */
    tail: number
    width: number | null
  } | null = null

  /** Межа саме цієї таблиці: у розкритому рядку буває вкладена, зі своїми межами. */
  function columnAt(event: Event): { handle: Element; cell: HTMLTableCellElement; column: string } | null {
    const handle = event.target instanceof Element ? event.target.closest('.t__resize') : null
    const cell = handle?.closest('th')
    const column = cell?.dataset.col
    if (!handle || !cell || !column || cell.closest('table') !== options.table.value) return null
    return { handle, cell, column }
  }

  useEventListener(options.table, 'pointerdown', (event: PointerEvent) => {
    const target = columnAt(event)
    const table = options.table.value
    if (!target || !table || !options.isEnabled() || event.button !== 0) return

    event.preventDefault()
    options.onStart()
    const startWidth = parseFloat(target.cell.style.width)
    // Колонку щойно додали, і ширини в неї ще немає.
    if (!Number.isFinite(startWidth)) return
    drag = {
      ...target,
      startX: event.clientX,
      startWidth,
      tableWidth: parseFloat(table.style.width),
      tail: target.cell.nextElementSibling ? 0 : parseFloat(table.style.getPropertyValue('--t-tail')) || 0,
      width: null,
    }
    target.handle.setPointerCapture(event.pointerId)
    target.handle.classList.add('is-active')
    document.body.classList.add('t-resizing')
  })

  useEventListener(options.table, 'pointermove', (event: PointerEvent) => {
    const table = options.table.value
    if (!drag || !table) return

    drag.width = Math.max(drag.startWidth + event.clientX - drag.startX, MIN_WIDTH + drag.tail)
    drag.cell.style.width = `${drag.width}px`
    table.style.width = `${drag.tableWidth + drag.width - drag.startWidth}px`
  })

  function endDrag(event: PointerEvent): void {
    if (!drag) return
    const { handle, column, width, tail } = drag
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId)
    dropDrag()
    if (width === null) options.onCancel()
    else options.onResize(column, Math.round(width - tail))
  }

  // Таблиця зникла посеред перетягування (порожня відповідь, перехід) — pointerup до неї вже
  // не дійде, і сторінка лишалась би з курсором зміни ширини.
  function dropDrag(): void {
    if (!drag) return
    drag.handle.classList.remove('is-active')
    drag = null
    document.body.classList.remove('t-resizing')
  }

  useEventListener(options.table, 'pointerup', endDrag)
  useEventListener(options.table, 'pointercancel', endDrag)
  watch(options.table, dropDrag)
  onScopeDispose(dropDrag)

  useEventListener(options.table, 'dblclick', (event: MouseEvent) => {
    const target = columnAt(event)
    if (target && options.isEnabled()) options.onAuto(target.column)
  })

  return { isDragging: () => drag !== null }
}
