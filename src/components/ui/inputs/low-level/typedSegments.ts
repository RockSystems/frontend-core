/** Чи набрано хоч один сегмент поля дати чи часу («12.мм.рррр»): порожні reka позначає `data-placeholder`. */
export function hasTypedSegment(root: HTMLElement | null): boolean {
  return root?.querySelector('.ui-date__segment:not([data-placeholder])') != null
}
