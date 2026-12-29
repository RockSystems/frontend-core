<script setup lang="ts">
// Поле дати (і дати з часом) кита: сегменти «дд.мм.рррр», «––:––» мовою інтерфейсу
// (`labels.dateLocale`), а не браузера, і календар у спливному вікні. Нативний
// `<input type="date">` показував формат і місяці мовою браузера («дд.мм.гггг»,
// «Декабрь»), а `datetime-local` зі step=1 — ще й секунди.
//
// Значення — той самий рядок, що й у нативного поля: `YYYY-MM-DD`, з часом —
// `YYYY-MM-DDTHH:mm`; порожньо — ''. Поле, якого не чіпали, значення не змінює:
// секунди збереженого часу так і лишаються в ньому.

import { CalendarDate, CalendarDateTime, parseDate, parseDateTime, type DateValue } from '@internationalized/date'
import { CalendarDays, ChevronLeft, ChevronRight, X } from '@lucide/vue'
import {
  DatePickerAnchor,
  DatePickerCalendar,
  DatePickerCell,
  DatePickerCellTrigger,
  DatePickerClose,
  DatePickerContent,
  DatePickerField,
  DatePickerGrid,
  DatePickerGridBody,
  DatePickerGridHead,
  DatePickerGridRow,
  DatePickerHeadCell,
  DatePickerHeader,
  DatePickerInput,
  DatePickerNext,
  DatePickerPrev,
  DatePickerRoot,
  DatePickerTrigger,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { SharedConfig } from '../../../../config'
import { ClockHelper } from '../../../../helpers/clock.helper'
import { TypedDay } from '../../../../helpers/typedDay.helper'
import { useUnfinishedInput } from '../../../../composables/useFormField'
import DateSegments, { type SegmentValues } from './DateSegments'
import { hasTypedDate, isHalfTyped, typedDate, typedTime } from './typedSegments'
import TimeInput from './TimeInput.vue'

const props = defineProps<{
  modelValue: string | null | undefined
  /** Дата з часом (години й хвилини): значення `YYYY-MM-DDTHH:mm`. */
  withTime?: boolean
  /** Перша й остання дозволені дати (`YYYY-MM-DD`). */
  min?: string
  max?: string
  id?: string
  invalid?: boolean
  describedBy?: string
  readonly?: boolean
  disabled?: boolean
  /** Хрестик, що очищує поле. */
  clearable?: boolean
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string]; blur: [] }>()

const labels = SharedConfig.get().labels
const locale = labels.dateLocale

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/

/** `time` — для дати без часу в полі з часом: перша дозволена — з початку дня, остання — до його кінця. */
function parse(value: string | null | undefined, time = '00:00'): DateValue | undefined {
  if (!value) return undefined
  try {
    if (props.withTime) {
      if (DATE_TIME_RE.test(value)) return parseDateTime(value)
      return DATE_RE.test(value) ? parseDateTime(`${value}T${time}`) : undefined
    }
    return DATE_RE.test(value.slice(0, 10)) ? parseDate(value.slice(0, 10)) : undefined
  } catch {
    // Неіснуюча дата («2026-02-31») — порожнє поле, а не падіння форми.
    return undefined
  }
}

/** Рядок значення з точністю поля: без секунд — їх у полі не видно й не змінити. */
function serialize(value: DateValue): string {
  return props.withTime ? value.toString().slice(0, 16) : value.toString().slice(0, 10)
}

const value = computed(() => parse(props.modelValue))
const minValue = computed(() => (props.min ? parse(props.min) : undefined))
const maxValue = computed(() => (props.max ? parse(props.max, '23:59') : undefined))

const typedDay = new TypedDay()
/** Поверх лютого reka після «3» іде на місяць: повернули фокус на день, чекаємо другу цифру. */
let isDayHeld = false

const DIGIT_RE = /^\d$/
const segmentSelector = (part: 'day' | 'month') => `[data-reka-date-field-segment="${part}"]`

function daySegment(event: Event): HTMLElement | null {
  return (event.target as HTMLElement).closest<HTMLElement>(segmentSelector('day'))
}

function focusMonth(): void {
  root.value?.querySelector<HTMLElement>(segmentSelector('month'))?.focus()
}

/** До reka (capture): набраний день уже відомий, коли вона віддасть дату. */
function onDayKey(event: KeyboardEvent): void {
  const segment = daySegment(event)
  if (!segment) return
  if (DIGIT_RE.test(event.key)) {
    typedDay.digit(event.key)
    // 30 і 31 поверх лютого reka не складе: першу «3» вона вже забула, а «0» стерло б день.
    if (isDayHeld && typedDay.isMonthEnd) {
      event.preventDefault()
      event.stopPropagation()
      onUpdate(value.value)
      focusMonth()
    }
  } else if (event.key === 'Backspace') typedDay.backspace(segment.textContent ?? '')
  else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') typedDay.reset()
}

/** Після reka: тримаємо фокус на дні, доки його не набрано повністю. */
function onDayKeyDone(event: KeyboardEvent): void {
  const segment = daySegment(event)
  if (!segment || props.readonly || props.disabled) return
  const isDigit = DIGIT_RE.test(event.key)
  if (isDigit && typedDay.isUnfinished && document.activeElement !== segment) {
    isDayHeld = true
    segment.focus()
    return
  }
  const wasHeld = isDayHeld
  isDayHeld = false
  if (wasHeld && isDigit) focusMonth()
}

function onFocusIn(event: FocusEvent): void {
  if (!daySegment(event)) isDayHeld = false
  else if (!isDayHeld) typedDay.reset()
}

/** Що стоїть у полі, разом із недописаним. */
const fieldSegments = ref<{ read: () => SegmentValues; write: (next: SegmentValues) => void } | null>(null)

/** День з календаря приходить зі своїм часом, а людина вже могла набрати інший: лишаємо її. */
function onDate(next: DateValue | undefined): void {
  const { hour, minute } = unfinishedTime() ?? fieldSegments.value?.read() ?? {}
  onUpdate(next && 'hour' in next ? next.set({ hour: hour ?? 0, minute: minute ?? 0 }) : next)
}

function onUpdate(next: DateValue | undefined): void {
  // Рік ще набирають («2», «20», «202»): reka вже вважає дату повною (рік 0002). Такої дати
  // формі не віддаємо — інакше перевірка блимала б на кожній цифрі. Так і лишили — форма не
  // збережеться (`useUnfinishedInput` нижче).
  if (next && next.year < 1000) return
  const text = next ? serialize(typedDay.apply(next)) : ''
  // Та сама хвилина — не зміна: інакше секунди збереженого часу стерлись би самі.
  const current = value.value ? serialize(value.value) : ''
  if (text === current) return
  emit('update:modelValue', text)
}

const MONTH_FMT = new Intl.DateTimeFormat(locale, { month: 'long' })
function monthLabel(date: DateValue): string {
  const month = MONTH_FMT.format(new Date(date.year, date.month - 1, 1))
  return `${month.charAt(0).toUpperCase()}${month.slice(1)} ${date.year}`
}

// Фокус пішов за межі поля й календаря — це blur для форми (перевірка після виходу з поля).
const root = ref<HTMLElement | null>(null)
const isOpen = ref(false)

// Набрали лише день чи рік двома цифрами — у формі досі старе або порожнє значення: ні зберегти
// його, ні закрити вікно мовчки не можна.
useUnfinishedInput(() => isHalfTyped(root.value))

function onFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null
  if (isOpen.value || (next && root.value?.contains(next))) return
  typedDay.reset()
  emit('blur')
}

function onOpen(open: boolean): void {
  // Після кожної зміни дати reka просить закрити календар, навіть закритий: для форми це не blur.
  if (open === isOpen.value) return
  // «08:––» у календарі переходить у поле, а не зникає разом із ним.
  const time = open ? null : unfinishedTime()
  if (time) fieldSegments.value?.write(time)
  isOpen.value = open
  typedDay.reset()
  if (!open) emit('blur')
}

/**
 * Натиснули день, який уже вибрано: значення те саме, reka про це не каже. Для людини це «так, він»,
 * тож календар закривається, як і на іншому дні, а недописане в полі поступається вибраному.
 */
function onDayPick(day: DateValue): void {
  if (!value.value || serialize(day).slice(0, 10) !== serialize(value.value).slice(0, 10)) return
  if (isHalfTyped(root.value)) fieldSegments.value?.write(partsOf(value.value))
  if (!props.withTime) onOpen(false)
}

function partsOf(date: DateValue): SegmentValues {
  const { year, month, day } = date
  return 'hour' in date ? { year, month, day, hour: date.hour, minute: date.minute } : { year, month, day }
}

function clear(): void {
  // Недописане reka сама не стирає: у полі лишилось би те, чого у формі вже немає.
  const noDate: SegmentValues = { year: null, month: null, day: null }
  fieldSegments.value?.write(props.withTime ? { ...noDate, hour: null, minute: null } : noDate)
  emit('update:modelValue', '')
}

// Час у календарі: поле з часом обирають там повністю — день у сітці, години й хвилини під нею.
// Без цього календар давав обрати лише день, а час доводилось набирати в полі. Показує те саме, що
// й поле: час може вже стояти там, коли дату ще не дописано.
const timeText = computed(() => {
  const { hour, minute } = fieldSegments.value?.read() ?? {}
  return hour == null || minute == null ? '' : `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
})
const timeField = ref<InstanceType<typeof TimeInput> | null>(null)

function onTimeText(text: string): void {
  const [hour, minute] = text.split(':').map(Number)
  if (!text || Number.isNaN(hour) || Number.isNaN(minute)) return
  onTime({ hour, minute })
}

function onTime({ hour, minute }: { hour: number; minute: number }): void {
  const typed = typedDate(root.value)
  // Дату не дописано: час стає поруч і чекає на неї. Ні сьогодні, ні стару дату не підставляємо.
  if (!typed && hasTypedDate(root.value)) {
    fieldSegments.value?.write({ hour, minute })
    return
  }
  const { year, month, day } = typed ?? emptyPlaceholder.value
  onUpdate(new CalendarDateTime(year, month, day, hour, minute))
}

/** Час, набраний у календарі не до кінця («08:––»): `TimeInput` віддає лише повний. */
function unfinishedTime(): SegmentValues | null {
  const time: HTMLElement | null = timeField.value?.$el ?? null
  return isHalfTyped(time) ? typedTime(time) : null
}

// Reka marks today by the browser's zone, so the mark is overridden in the template.
const isToday = (day: DateValue): boolean => day.toString().slice(0, 10) === ClockHelper.today()

// Тип значення без дати — щоб календар відкривався на сьогодні з потрібною точністю.
const emptyPlaceholder = computed<DateValue>(() => {
  const now = ClockHelper.now()
  return props.withTime
    ? new CalendarDateTime(now.year(), now.month() + 1, now.date(), 0, 0)
    : new CalendarDate(now.year(), now.month() + 1, now.date())
})
</script>

<template>
  <span ref="root" class="ui-date" @keydown.capture="onDayKey" @keydown="onDayKeyDone" @focusin="onFocusIn" @focusout="onFocusOut">
    <DatePickerRoot
      :id="id"
      :open="isOpen"
      :model-value="value ?? null"
      :default-placeholder="value ?? emptyPlaceholder"
      :locale="locale"
      :granularity="withTime ? 'minute' : 'day'"
      :hour-cycle="24"
      :min-value="minValue"
      :max-value="maxValue"
      :readonly="readonly"
      :disabled="disabled"
      :week-starts-on="1"
      weekday-format="short"
      fixed-weeks
      prevent-deselect
      :close-on-select="!withTime"
      @update:model-value="onDate"
      @update:open="onOpen"
    >
      <!-- Якір — усе поле: календар відкривається під його лівим краєм, а не під іконкою. -->
      <DatePickerAnchor as-child>
      <DatePickerField
        v-slot="{ segments }"
        class="ui-date__field"
        :class="{ 'ui-date__field--invalid': invalid, 'ui-date__field--disabled': disabled }"
        :aria-invalid="invalid || undefined"
        :aria-describedby="describedBy"
      >
        <DateSegments ref="fieldSegments" />
        <span class="ui-date__segments">
          <template v-for="item in segments" :key="item.part">
            <DatePickerInput v-if="item.part === 'literal'" :part="item.part" class="ui-date__literal">
              {{ item.value }}
            </DatePickerInput>
            <DatePickerInput v-else :part="item.part" class="ui-date__segment">
              {{ item.value }}
            </DatePickerInput>
          </template>
        </span>
        <button
          v-if="clearable && value && !readonly && !disabled"
          type="button"
          class="ui-date__icon"
          :title="labels.clear"
          :aria-label="labels.clear"
          @click="clear"
        >
          <X :size="14" />
        </button>
        <DatePickerTrigger v-if="!readonly" class="ui-date__icon">
          <CalendarDays :size="15" />
        </DatePickerTrigger>
      </DatePickerField>
      </DatePickerAnchor>

      <DatePickerContent :side-offset="6" align="start" class="ui-date-pop">
        <DatePickerCalendar v-slot="{ weekDays, grid }" class="ui-date-cal">
          <DatePickerHeader class="ui-date-cal__header">
            <DatePickerPrev class="ui-date-cal__nav"><ChevronLeft :size="16" /></DatePickerPrev>
            <span class="ui-date-cal__title">{{ grid[0] ? monthLabel(grid[0].value) : '' }}</span>
            <DatePickerNext class="ui-date-cal__nav"><ChevronRight :size="16" /></DatePickerNext>
          </DatePickerHeader>

          <DatePickerGrid v-for="month in grid" :key="month.value.toString()" class="ui-date-cal__grid">
            <DatePickerGridHead>
              <DatePickerGridRow class="ui-date-cal__row">
                <DatePickerHeadCell v-for="day in weekDays" :key="day" class="ui-date-cal__weekday">
                  {{ day }}
                </DatePickerHeadCell>
              </DatePickerGridRow>
            </DatePickerGridHead>
            <DatePickerGridBody>
              <DatePickerGridRow v-for="(week, wi) in month.rows" :key="`w-${wi}`" class="ui-date-cal__row">
                <DatePickerCell v-for="day in week" :key="day.toString()" :date="day" class="ui-date-cal__cell">
                  <DatePickerCellTrigger
                    :day="day"
                    :month="month.value"
                    :data-today="isToday(day) ? '' : undefined"
                    class="ui-date-cal__day"
                    @click="onDayPick(day)"
                    @keydown.enter.space="onDayPick(day)"
                  />
                </DatePickerCell>
              </DatePickerGridRow>
            </DatePickerGridBody>
          </DatePickerGrid>
        </DatePickerCalendar>
        <div v-if="withTime" class="ui-date-time">
          <!-- Те саме поле часу, що й окреме: набрати або обрати мишкою годину й хвилину. -->
          <TimeInput
            ref="timeField"
            class="ui-date-time__field"
            :model-value="timeText"
            :readonly="readonly"
            :disabled="disabled"
            @update:model-value="onTimeText"
          />
          <DatePickerClose class="ui-date-time__done">{{ labels.apply }}</DatePickerClose>
        </div>
      </DatePickerContent>
    </DatePickerRoot>
  </span>
</template>

<style lang="scss">
// Не scoped: календар телепортується в body, а сегменти малює reka. Класи `ui-date*` — лише тут.

.ui-date { display: block; width: 100%; }

// Поле — як решта полів форми (SmartField): ті самі ручки висоти, рамки й тла.
.ui-date__field {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  height: var(--ui-control-height, auto);
  min-height: var(--ui-control-height, 38px);
  padding: var(--ui-control-py, 0) 6px var(--ui-control-py, 0) var(--ui-control-px, 10px);
  border: 1px solid var(--ui-control-border-color, #{$color-border});
  border-radius: var(--ui-control-radius, #{$radius});
  background: var(--ui-control-bg, #{$color-surface});
  box-shadow: var(--ui-control-shadow, none);
  color: $color-text;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  transition: border-color 120ms ease, box-shadow 120ms ease;

  &:hover { border-color: color-mix(in srgb, $color-border, $color-text 7%); }

  &:focus-within {
    border-color: $color-accent;
    box-shadow: var(--ui-control-focus-shadow, 0 0 0 3px #{$color-accent-dim});
  }

  &--invalid,
  &--invalid:hover { border-color: $color-danger; }

  &--disabled {
    background: $color-page-bg;
    color: $color-muted;
    cursor: not-allowed;
  }
}

.ui-date__segments {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
  white-space: nowrap;
}

.ui-date__literal { color: $color-muted; }

.ui-date__segment {
  padding: 1px;
  border-radius: 4px;
  outline: none;
  caret-color: transparent;

  &[data-placeholder] { color: $color-muted; }

  &:focus {
    background: $color-accent-dim;
    color: $color-accent-ink;
  }
}

.ui-date__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: $color-muted;
  cursor: pointer;

  &:hover { color: $color-text; background: $color-page-bg; }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, #{$color-accent} 45%, transparent);
    outline-offset: 0;
  }
}

.ui-date-pop {
  z-index: 1000;
  background: var(--ui-popover-bg, #{$color-surface});
  border: var(--ui-popover-border, 1px solid #{$color-border});
  border-radius: var(--ui-popover-radius, 12px);
  box-shadow: var(--ui-popover-shadow, 0 10px 30px rgba(0, 0, 0, 0.16));
}

// Календар — та сама будова й ті самі ручки `--ui-date-*`, що в DateRangeField, лише без смуги діапазону.
.ui-date-cal {
  padding: var(--ui-date-cal-padding, 10px);

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  &__title {
    flex: 1;
    font-size: var(--ui-date-title-size, 12px);
    font-weight: 600;
    text-align: center;
    color: $color-text;
  }

  &__nav {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--ui-date-nav-size, 26px);
    height: var(--ui-date-nav-size, 26px);
    padding: 0;
    border: 1px solid var(--ui-date-nav-border-color, #{$color-border});
    border-radius: var(--ui-date-nav-radius, 8px);
    background: var(--ui-date-nav-bg, #{$color-surface});
    box-shadow: var(--ui-date-nav-shadow, none);
    color: $color-text;

    &:hover { box-shadow: var(--ui-date-nav-hover-shadow, var(--ui-date-nav-shadow, none)); }
    &:active { box-shadow: var(--ui-date-nav-active-shadow, var(--ui-date-nav-hover-shadow, var(--ui-date-nav-shadow, none))); }
    &[data-disabled] { opacity: 0.4; pointer-events: none; }
  }

  &__grid { border-collapse: collapse; }

  &__row {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
  }

  &__row + &__row { margin-top: var(--ui-date-row-gap, 0); }

  &__weekday {
    padding-bottom: 5px;
    font-size: var(--ui-date-weekday-size, 10px);
    font-weight: 500;
    color: $color-muted;
    text-align: center;
    text-transform: capitalize;
  }

  &__cell { min-width: var(--ui-date-cell-min, 0); padding: 0; text-align: center; }

  // Обраний день і наведення — кружечком, коли пресет його вмикає (`--ui-date-circle`), інакше — заливкою.
  &__day {
    --_circle: transparent;
    --_circle-shadow: none;

    position: relative;
    isolation: isolate;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--ui-date-day-width, 30px);
    height: var(--ui-date-day-height, 28px);
    border: 0;
    border-radius: var(--ui-date-day-radius, 8px);
    background: none;
    font-size: var(--ui-date-day-size, 12px);
    color: $color-text;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background 0.1s ease, color 0.1s ease;

    &::before {
      content: var(--ui-date-circle, none);
      position: absolute;
      z-index: -1;
      top: 50%;
      left: 50%;
      width: var(--ui-date-circle-size, 32px);
      height: var(--ui-date-circle-size, 32px);
      border-radius: 50%;
      background: var(--_circle);
      box-shadow: var(--_circle-shadow);
      translate: -50% -50%;
    }

    &::after {
      content: none;
      position: absolute;
      bottom: 3px;
      left: 50%;
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: var(--ui-date-today-dot-color, #{$color-accent});
      translate: -50% 0;
    }

    &:hover {
      background: var(--ui-date-hover-bg, #{$color-accent-dim});
      --_circle: var(--ui-date-hover-circle, transparent);
      --_circle-shadow: var(--ui-date-hover-circle-shadow, none);
    }

    &[data-outside-view] { color: $color-muted; opacity: 0.5; }

    &[data-today] {
      box-shadow: var(--ui-date-today-shadow, inset 0 0 0 1px #{$color-border});
      font-weight: var(--ui-date-today-weight, inherit);

      &::after { content: var(--ui-date-today-dot, none); }
    }

    &[data-selected] {
      background: var(--ui-date-single-bg, #{$color-selected});
      color: $color-on-selected;
      --_circle: var(--ui-date-end-circle, transparent);
      --_circle-shadow: var(--ui-date-end-circle-shadow, none);

      &::after { background: $color-on-selected; }
    }

    &[data-disabled],
    &[data-unavailable] { color: $color-muted; opacity: 0.35; pointer-events: none; }
  }
}

// Час під календарем (поле з часом): поле часу (набрати чи обрати) і кнопка, що закриває календар.
.ui-date-time {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px 10px;
  border-top: var(--ui-date-divider, 1px solid #{$color-border});

  // Поле часу (`TimeInput`) — уже своєю рамкою й годинником; тут лише ширина.
  &__field { flex: none; width: 112px; }

  &__done {
    margin-left: auto;
    height: var(--ui-date-foot-height, 30px);
    padding: 0 14px;
    border: 0;
    border-radius: var(--ui-date-foot-radius, 8px);
    background: var(--ui-date-apply-bg, #{$color-selected});
    box-shadow: var(--ui-date-apply-shadow, none);
    color: $color-on-selected;
    font-size: 12px;
    font-weight: 600;
  }
}
</style>
