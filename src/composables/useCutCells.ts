// Обрізане «…» у таблиці: наведення показує початок тексту й курсор-руку, клік відкриває
// весь текст (TableTextDialog у GlobalModals).

import { useEventListener } from '@vueuse/core'
import type { Ref } from 'vue'
import { columnTitleOf, TableTextState } from '../components/tables/tableText'
import { SharedConfig } from '../config'

/** Підказка обрізаної комірки — не довша: решту видно у вікні по кліку. */
const TITLE_MAX = 300

/** Обрізане: не влазить ні в ширину (один рядок), ні у висоту (три рядки переносу). */
function isCut(element: HTMLElement): boolean {
  return element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1
}

export function useCutCells(table: Readonly<Ref<HTMLTableElement | null>>): void {
  /** Комірка саме цієї таблиці: вкладена в розкритому рядку живе за своїми правилами. */
  function cellAt(event: Event): HTMLElement | null {
    const target = event.target instanceof Element ? event.target : null
    // Без `.t__cell` — підсумки й рядки, написані руками: там текст лежить просто в комірці.
    const cell = target?.closest<HTMLElement>('.t__cell, .t__sub') ?? target?.closest<HTMLElement>('.t__td:not(.t__td--details)')
    return cell && cell.closest('table') === table.value ? cell : null
  }

  // Дані оновились чи колонка поширшала — підказку переписуємо або знімаємо; чужу не чіпаємо.
  const showFullHint = SharedConfig.get().labels.tableShowFull
  const ownTitles = new WeakMap<HTMLElement, string>()
  useEventListener(table, 'mouseover', (event: MouseEvent) => {
    const target = cellAt(event)
    if (!target || (target.title && target.title !== ownTitles.get(target))) return
    if (!isCut(target)) {
      if (ownTitles.delete(target)) {
        target.removeAttribute('title')
        target.classList.remove('is-cut')
      }
      return
    }
    const text = target.innerText.trim()
    const start = text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX)}…` : text
    target.title = showFullHint ? `${start}\n\n${showFullHint}` : start
    ownTitles.set(target, target.title)
    target.classList.add('is-cut')
  })

  // Ловимо раніше за рядок (capture) і далі не пускаємо: клік по рядку відкриває картку, а
  // тут хотіли прочитати. Посилання й кнопки в комірці працюють як завжди.
  useEventListener(table, 'click', (event: MouseEvent) => {
    const cell = cellAt(event)
    if (!cell || !isCut(cell)) return
    if (event.target instanceof Element && event.target.closest('a, button, input, select, textarea, label')) return
    event.stopPropagation()
    TableTextState.open({ title: columnTitleOf(cell), text: cell.innerText.trim() })
  }, { capture: true })
}
