// Сегменти поля дати, якими їх тримає reka-ui: числа або `null`, і ще не повна дата. Назовні вона
// віддає лише повну, а час, обраний у календарі, має стати в поле й тоді, коли дата ще не дописана.
// Контекст поля reka віддає публічно; розмітки компонент не має, стоїть усередині `DatePickerField`.

import { injectDateFieldRootContext } from 'reka-ui'
import { defineComponent, type Ref } from 'vue'

export type SegmentValues = Partial<Record<'year' | 'month' | 'day' | 'hour' | 'minute', number | null>>

export default defineComponent({
  name: 'DateSegments',
  setup(_, { expose }) {
    const segments = injectDateFieldRootContext().segmentValues as Ref<SegmentValues>

    expose({
      read: (): SegmentValues => segments.value,
      write: (next: SegmentValues): void => { segments.value = { ...segments.value, ...next } },
    })

    return () => null
  },
})
