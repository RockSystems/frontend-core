<script setup lang="ts">
// Поле часу кита: сегменти «гг:хх» мовою інтерфейсу, 24 години, без секунд — на вигляд як
// поле дати (`DateInput`). Набрати з клавіатури або обрати мишкою: годинник відкриває круглий
// циферблат (`TimeDial`, як в Android) — спершу година, потім хвилина. Нативний
// `<input type="time">` малював формат браузера й, залежно від системи, AM/PM.
//
// Значення — рядок `HH:mm`, порожньо — ''. Поле, якого не чіпали, значення не змінює:
// секунди збереженого часу («08:30:00») так і лишаються.

import { Time } from '@internationalized/date'
import { Clock, X } from '@lucide/vue'
import {
  PopoverAnchor,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
  TimeFieldInput,
  TimeFieldRoot,
} from 'reka-ui'
import { computed, ref } from 'vue'
import { SharedConfig } from '../../../../config'
import { useModalDirtyGuard } from '../../../../plugins/modals.plugin'
import TimeDial from './TimeDial.vue'
import { hasTypedSegment } from './typedSegments'

const props = defineProps<{
  modelValue: string | null | undefined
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
const TIME_RE = /^(\d{2}):(\d{2})(:\d{2})?$/

const value = computed(() => {
  const match = TIME_RE.exec(props.modelValue ?? '')
  if (!match) return undefined
  const hour = Number(match[1])
  const minute = Number(match[2])
  return hour < 24 && minute < 60 ? new Time(hour, minute) : undefined
})

const pad = (n: number): string => String(n).padStart(2, '0')
const serialize = (time: { hour: number; minute: number }): string => `${pad(time.hour)}:${pad(time.minute)}`

function onUpdate(next: { hour: number; minute: number } | undefined): void {
  const text = next ? serialize(next) : ''
  // Та сама хвилина — не зміна: інакше секунди збереженого часу стерлись би самі.
  if (text === (value.value ? serialize(value.value) : '')) return
  emit('update:modelValue', text)
}

// Циферблат: кожен рух стрілки одразу в полі; обрали хвилину — вікно закривається.
// Відкривається щоразу з годин (`v-if` перестворює циферблат).
const isOpen = ref(false)

function onOpen(open: boolean): void {
  isOpen.value = open
  if (!open) emit('blur')
}

// Фокус пішов за межі поля й циферблата — це blur для форми.
const root = ref<HTMLElement | null>(null)

// Набрали лише години — форма про це ще не знає, але закрити вікно мовчки теж не можна.
useModalDirtyGuard(() => value.value === undefined && hasTypedSegment(root.value))

function onFocusOut(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null
  if (isOpen.value || (next && root.value?.contains(next))) return
  emit('blur')
}
</script>

<template>
  <span ref="root" class="ui-date" @focusout="onFocusOut">
    <PopoverRoot :open="isOpen" @update:open="onOpen">
      <PopoverAnchor as-child>
        <TimeFieldRoot
          v-slot="{ segments }"
          :id="id"
          :model-value="value ?? null"
          :locale="labels.dateLocale"
          :hour-cycle="24"
          granularity="minute"
          :readonly="readonly"
          :disabled="disabled"
          class="ui-date__field"
          :class="{ 'ui-date__field--invalid': invalid, 'ui-date__field--disabled': disabled }"
          :aria-invalid="invalid || undefined"
          :aria-describedby="describedBy"
          @update:model-value="onUpdate"
        >
          <span class="ui-date__segments">
            <template v-for="item in segments" :key="item.part">
              <TimeFieldInput v-if="item.part === 'literal'" :part="item.part" class="ui-date__literal">
                {{ item.value }}
              </TimeFieldInput>
              <TimeFieldInput v-else :part="item.part" class="ui-date__segment">{{ item.value }}</TimeFieldInput>
            </template>
          </span>
          <button
            v-if="clearable && value && !readonly && !disabled"
            type="button"
            class="ui-date__icon"
            :title="labels.clear"
            :aria-label="labels.clear"
            @click="emit('update:modelValue', '')"
          >
            <X :size="14" />
          </button>
          <PopoverTrigger
            v-if="!readonly"
            class="ui-date__icon"
            :disabled="disabled"
            :title="labels.pickTime"
            :aria-label="labels.pickTime"
          >
            <Clock :size="15" />
          </PopoverTrigger>
        </TimeFieldRoot>
      </PopoverAnchor>

      <PopoverPortal>
        <PopoverContent :side-offset="6" align="start" class="ui-date-pop ui-time-pop">
          <TimeDial
            v-if="isOpen"
            :hour="value?.hour"
            :minute="value?.minute"
            @pick="onUpdate"
            @done="onOpen(false)"
          />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </span>
</template>

<style lang="scss">
// Вигляд поля — класи `ui-date*` з DateInput, циферблата — TimeDial.
.ui-time-pop { z-index: 1001; }
</style>
