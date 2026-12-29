<script setup lang="ts">
// Круглий циферблат, як в Android: спершу година, потім хвилина. Тягнеш стрілку або
// клацаєш по цифрі. Години — у два кола: зовнішнє 1–12, внутрішнє 13–23 і 00 (24 години).
// Хвилини — будь-яка, цифри кроком 5. Відпустили на годині — перемикається на хвилини;
// відпустили на хвилині — `done` (вікно закривають). Угорі «гг:хх» — перемикач, що обирати.

import { computed, ref } from 'vue'
import { ClockHelper } from '../../../../helpers/clock.helper'

const props = defineProps<{
  hour: number | undefined
  minute: number | undefined
}>()

const emit = defineEmits<{ pick: [time: { hour: number; minute: number }]; done: [] }>()

const SIZE = 224
const CENTER = SIZE / 2
const OUTER = 88
const INNER = 58

const mode = ref<'hour' | 'minute'>('hour')

const pad = (n: number): string => String(n).padStart(2, '0')

function point(index: number, radius: number, steps: number): { x: number; y: number } {
  const angle = (index / steps) * Math.PI * 2
  return { x: CENTER + radius * Math.sin(angle), y: CENTER - radius * Math.cos(angle) }
}

// Цифри кола: позиція й значення.
const hourMarks = computed(() => [
  ...Array.from({ length: 12 }, (_, i) => ({ value: i === 0 ? 12 : i, ...point(i, OUTER, 12), inner: false })),
  ...Array.from({ length: 12 }, (_, i) => ({ value: i === 0 ? 0 : i + 12, ...point(i, INNER, 12), inner: true })),
])
const minuteMarks = computed(() =>
  Array.from({ length: 12 }, (_, i) => ({ value: i * 5, ...point(i, OUTER, 12), inner: false })),
)
const marks = computed(() => (mode.value === 'hour' ? hourMarks.value : minuteMarks.value))

// Кінець стрілки.
const hand = computed(() => {
  if (mode.value === 'hour') {
    const h = props.hour
    if (h === undefined) return null
    const isInner = h === 0 || h > 12
    return point(h % 12, isInner ? INNER : OUTER, 12)
  }
  return props.minute === undefined ? null : point(props.minute, OUTER, 60)
})

const isSelected = (value: number): boolean =>
  mode.value === 'hour' ? props.hour === value : props.minute === value

const face = ref<HTMLElement | null>(null)
let isDragging = false

function pickAt(event: PointerEvent): void {
  const box = face.value?.getBoundingClientRect()
  if (!box) return
  const dx = event.clientX - box.left - CENTER
  const dy = event.clientY - box.top - CENTER
  const angle = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2)
  if (mode.value === 'hour') {
    const index = Math.round(angle / (Math.PI / 6)) % 12
    const isInner = Math.hypot(dx, dy) < (OUTER + INNER) / 2
    const hour = isInner ? (index === 0 ? 0 : index + 12) : index === 0 ? 12 : index
    emit('pick', { hour, minute: props.minute ?? 0 })
  } else {
    const minute = Math.round(angle / (Math.PI / 30)) % 60
    emit('pick', { hour: props.hour ?? ClockHelper.now().hour(), minute })
  }
}

function onDown(event: PointerEvent): void {
  if (event.button !== 0) return
  isDragging = true
  face.value?.setPointerCapture(event.pointerId)
  pickAt(event)
}

function onMove(event: PointerEvent): void {
  if (isDragging) pickAt(event)
}

function onUp(event: PointerEvent): void {
  if (!isDragging) return
  isDragging = false
  face.value?.releasePointerCapture(event.pointerId)
  if (mode.value === 'hour') mode.value = 'minute'
  else emit('done')
}
</script>

<template>
  <div class="ui-dial">
    <div class="ui-dial__head">
      <button
        type="button"
        class="ui-dial__part"
        :class="{ 'ui-dial__part--on': mode === 'hour' }"
        @click="mode = 'hour'"
      >
        {{ hour === undefined ? '––' : pad(hour) }}
      </button>
      <span class="ui-dial__colon">:</span>
      <button
        type="button"
        class="ui-dial__part"
        :class="{ 'ui-dial__part--on': mode === 'minute' }"
        @click="mode = 'minute'"
      >
        {{ minute === undefined ? '––' : pad(minute) }}
      </button>
    </div>

    <div
      ref="face"
      class="ui-dial__face"
      :style="{ width: `${SIZE}px`, height: `${SIZE}px` }"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
    >
      <svg class="ui-dial__hand" :width="SIZE" :height="SIZE" aria-hidden="true">
        <template v-if="hand">
          <line :x1="CENTER" :y1="CENTER" :x2="hand.x" :y2="hand.y" />
          <circle :cx="hand.x" :cy="hand.y" r="16" />
        </template>
        <circle class="ui-dial__pivot" :cx="CENTER" :cy="CENTER" r="3" />
      </svg>
      <span
        v-for="mark in marks"
        :key="`${mode}-${mark.value}`"
        class="ui-dial__mark"
        :class="{ 'ui-dial__mark--inner': mark.inner, 'ui-dial__mark--on': isSelected(mark.value) }"
        :style="{ left: `${mark.x}px`, top: `${mark.y}px` }"
      >
        {{ mode === 'minute' || mark.value === 0 ? pad(mark.value) : mark.value }}
      </span>
    </div>
  </div>
</template>

<style lang="scss">
// Не scoped: циферблат живе в телепортованому вікні. Ручки `--ui-dial-*`.
.ui-dial {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 12px;

  &__head {
    display: flex;
    align-items: center;
    gap: 2px;
    font-size: 26px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1;
  }

  &__part {
    padding: 4px 8px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: $color-muted;
    font: inherit;
    cursor: pointer;

    &--on {
      background: var(--ui-dial-head-on-bg, #{$color-accent-dim});
      color: var(--ui-dial-head-on-color, #{$color-accent-ink});
    }
  }

  &__colon { color: $color-muted; }

  &__face {
    position: relative;
    flex: none;
    border-radius: 50%;
    background: var(--ui-dial-face-bg, color-mix(in srgb, #{$color-text} 6%, transparent));
    touch-action: none;
    user-select: none;
    cursor: pointer;
  }

  &__hand {
    position: absolute;
    inset: 0;
    pointer-events: none;

    line { stroke: var(--ui-dial-hand, #{$color-selected}); stroke-width: 2; }
    circle { fill: var(--ui-dial-hand, #{$color-selected}); }
  }

  &__mark {
    position: absolute;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    color: $color-text;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
    translate: -50% -50%;

    &--inner { color: $color-muted; font-size: 11px; }
    &--on { color: $color-on-selected; }
  }
}
</style>
