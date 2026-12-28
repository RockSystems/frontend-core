<script setup lang="ts">
// Список одного вибору у вигляді кита замість нативного `<select>`: той малює системний
// дропдаун, який не оформити й не узгодити з рештою полів. Побудований на reka-ui Select
// (клавіатура, a11y, позиціювання). Значення — рядки, як у нативного списку.
//
// Порожнє значення: reka не приймає пункт із `''`, тому пункт «Не вказано» має службове
// значення, а назовні йде `null`. Без `emptyText` скинути вибір не можна (обовʼязкове поле).
//
// Вигляд — ручки полів `--ui-control-*`; обране й порожнє розрізняють `--ui-select-filled-*`
// (обʼємний стиль: обране випукле, порожнє вдавлене). Список — ручки `--ui-popover-*`, `--ui-menu-*`.

import { Check, ChevronDown } from '@lucide/vue'
import {
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from 'reka-ui'
import { computed } from 'vue'

const EMPTY = '__ui-select-empty__'

const props = defineProps<{
  modelValue: string | null
  items: ReadonlyArray<{ value: string; title: string }>
  /** Текст, поки нічого не обрано. */
  placeholder?: string
  /** Підпис пункту, що скидає вибір. Не задано — пункту немає. */
  emptyText?: string
  id?: string
  name?: string
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string | null]
  blur: []
}>()

const isEmpty = computed(() => props.modelValue === null || props.modelValue === '')

// Невідоме значення (довідник ще не приїхав) показуємо як порожнє, а не пустим рядком.
const rootValue = computed(() =>
  !isEmpty.value && props.items.some((i) => i.value === props.modelValue) ? (props.modelValue as string) : '',
)

function onUpdate(value: unknown): void {
  emit('update:modelValue', value === EMPTY || value === '' || value == null ? null : String(value))
}

function onOpenChange(open: boolean): void {
  if (!open) emit('blur')
}
</script>

<template>
  <SelectRoot
    :model-value="rootValue"
    :name="name"
    :disabled="disabled"
    @update:model-value="onUpdate"
    @update:open="onOpenChange"
  >
    <SelectTrigger
      :id="id"
      class="ui-select"
      :class="{ 'ui-select--filled': rootValue !== '', 'ui-select--invalid': invalid }"
      :aria-invalid="invalid || undefined"
      :aria-describedby="describedBy"
    >
      <SelectValue class="ui-select__value" :placeholder="placeholder ?? emptyText ?? ''" />
      <SelectIcon class="ui-select__icon"><ChevronDown :size="16" /></SelectIcon>
    </SelectTrigger>

    <SelectPortal>
      <!-- body-lock ховав смугу прокрутки сторінки, і вікно під списком їхало вбік. -->
      <SelectContent position="popper" :side-offset="6" :body-lock="false" class="ui-select__content">
        <SelectViewport class="ui-select__viewport">
          <SelectItem v-if="emptyText" :value="EMPTY" class="ui-select__item ui-select__item--empty">
            <SelectItemText>{{ emptyText }}</SelectItemText>
          </SelectItem>
          <SelectItem v-for="item in items" :key="item.value" :value="item.value" class="ui-select__item">
            <SelectItemText>{{ item.title }}</SelectItemText>
            <SelectItemIndicator class="ui-select__check"><Check :size="14" /></SelectItemIndicator>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>

<!-- Не scoped: список рендериться в портал, а тригер стилізується разом із полями форми. -->
<style lang="scss">
.ui-select {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: var(--ui-control-height, 38px);
  padding: 0 10px 0 var(--ui-control-px, 10px);
  border: 1px solid var(--ui-control-border-color, #{$color-border});
  border-radius: var(--ui-control-radius, #{$radius});
  background: var(--ui-select-bg, var(--ui-control-bg, #{$color-surface}));
  box-shadow: var(--ui-select-shadow, var(--ui-control-shadow, none));
  color: $color-muted;
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
  outline: none;
  transition: border-color 120ms ease, box-shadow 120ms ease, background-color 120ms ease;

  &:hover:not(:disabled) {
    border-color: var(--ui-select-hover-border-color, color-mix(in srgb, #{$color-border}, #{$color-text} 7%));
  }

  &:focus-visible,
  &[data-state='open'] {
    border-color: $color-accent;
    box-shadow: var(--ui-control-focus-shadow, 0 0 0 3px #{$color-accent-dim});
  }

  &--filled {
    background: var(--ui-select-filled-bg, var(--ui-select-bg, var(--ui-control-bg, #{$color-surface})));
    box-shadow: var(--ui-select-filled-shadow, var(--ui-select-shadow, var(--ui-control-shadow, none)));
    color: $color-text;
  }

  &--invalid { border-color: $color-danger; }

  &:disabled {
    background: $color-page-bg;
    color: $color-muted;
    cursor: not-allowed;
  }

  &__value {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__icon {
    display: inline-flex;
    flex: none;
    color: $color-muted;
    transition: transform 0.15s ease;
  }

  &[data-state='open'] &__icon { transform: rotate(180deg); }
}

.ui-select__content {
  // Вище оверлея модалки (999), як і решта списків.
  z-index: 1000;
  min-width: var(--reka-select-trigger-width);
  max-height: min(320px, var(--reka-select-content-available-height, 320px));
  overflow: hidden;
  background: var(--ui-popover-bg, #{$color-surface});
  border: var(--ui-popover-border, 1px solid #{$color-border});
  border-radius: var(--ui-popover-radius, 10px);
  box-shadow: var(--ui-popover-shadow, 0 4px 16px rgba(0, 0, 0, 0.1));
}

.ui-select__viewport { padding: 4px; }

.ui-select__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: var(--ui-menu-item-padding, 7px 8px);
  border-radius: var(--ui-menu-item-radius, max(calc(var(--ui-popover-radius, 10px) - 5px), calc(var(--ui-popover-radius, 10px) / 2)));
  font-size: 14px;
  color: $color-text;
  cursor: pointer;
  outline: none;
  user-select: none;

  &[data-highlighted] {
    background: var(--ui-menu-item-hover-bg, #{$color-page-bg});
    box-shadow: var(--ui-menu-item-hover-shadow, none);
  }

  &[data-state='checked'] { color: $color-accent-ink; font-weight: 500; }

  &--empty { color: $color-muted; }

  @media (hover: none) { padding: 10px 8px; }
}

.ui-select__check {
  display: inline-flex;
  flex: none;
  color: $color-accent-ink;
}
</style>
