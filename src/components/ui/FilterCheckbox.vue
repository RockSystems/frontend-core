<script setup lang="ts">
// Прапорець-звуження у рядку фільтрів: «показати лише…». Не пара чипів, бо дія
// одна — звузити вибірку, а вимкнений стан це її відсутність, не другий вибір.
//
// Коробку малюємо саму: preflight Tailwind знімає з контролів рамку, і нативна
// на чипі не показувала стан. Інпут справжній — з нього клавіатура й a11y.

defineProps<{ modelValue: boolean; label: string }>()

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>

<template>
  <label class="filter-checkbox" :class="{ 'filter-checkbox--active': modelValue }">
    <!-- Значення з пропа, не з DOM: інпут керований, і .checked розійшлося б
         зі стором, щойно батько не прийняв би зміну. -->
    <input
      type="checkbox"
      class="filter-checkbox__input"
      :checked="modelValue"
      @change="emit('update:modelValue', !modelValue)"
    >
    <span class="filter-checkbox__box" aria-hidden="true" />
    {{ label }}
  </label>
</template>

<style scoped lang="scss">
// Форма — та сама, що в сусідніх контролів фільтра: рядок має читатись як ряд.
.filter-checkbox {
  display: inline-flex;
  align-items: center;
  gap: 6px;

  // Ручки — ті самі, що в плашки FilterSelect поруч (`--ui-chip-*`), позначка — як у його списку
  // (`--ui-check-*`): у ряду фільтрів усе однієї висоти й вигляду. Без ручок — як було.
  height: var(--ui-chip-height, auto);
  padding: 4px 10px;
  border-radius: var(--ui-chip-radius, 999px);
  font-size: 12px;
  border: 1px solid var(--ui-chip-border-color, #{$color-border});
  background: var(--ui-chip-bg, #{$color-surface});
  box-shadow: var(--ui-chip-shadow, none);
  color: $color-text;
  cursor: pointer;
  user-select: none;
  transition: all 0.15s ease;

  &:hover:not(&--active) {
    border-color: var(--ui-chip-hover-border-color, #{$color-border-strong});
    box-shadow: var(--ui-chip-hover-shadow, var(--ui-chip-shadow, none));
  }

  // Не display:none — інпут випав би з таб-порядку й перестав ловити пробіл.
  &__input {
    position: absolute;
    width: 13px;
    height: 13px;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  &__box {
    position: relative;
    flex-shrink: 0;
    width: var(--ui-check-size, 13px);
    height: var(--ui-check-size, 13px);
    border: 1px solid var(--ui-check-border-color, currentColor);
    border-radius: var(--ui-check-radius, 3px);
    background: var(--ui-check-bg, transparent);
    box-shadow: var(--ui-check-shadow, none);
    opacity: var(--ui-check-opacity, 0.6);
    transition: opacity 0.15s ease, background 0.15s ease;
  }

  &--active &__box {
    opacity: 1;
    border-color: var(--ui-check-on-border-color, currentColor);
    background: var(--ui-check-on-bg, transparent);
    box-shadow: var(--ui-check-on-shadow, none);

    // Галочка по центру коробки будь-якого розміру (у 13px — там само, де й була).
    &::after {
      content: '';
      position: absolute;
      left: calc(50% - 2.5px);
      top: calc(50% - 5.5px);
      width: 4px;
      height: 8px;
      border: solid var(--ui-check-on-color, currentColor);
      border-width: 0 2px 2px 0;
      transform: rotate(45deg);
    }
  }

  // Білий дрібний текст — на ink, не на $color-accent: яскравий акцент дає < 4,5:1.
  &--active {
    background: var(--ui-chip-active-bg, #{$color-accent-ink});
    color: var(--ui-chip-active-color, #{$color-surface});
    border-color: var(--ui-chip-active-border-color, #{$color-accent-ink});
    box-shadow: var(--ui-chip-active-shadow, none);

    &:hover {
      border-color: var(--ui-chip-active-hover-border-color, var(--ui-chip-active-border-color, #{$color-accent-ink}));
      box-shadow: var(--ui-chip-active-hover-shadow, var(--ui-chip-active-shadow, none));
    }
  }

  // Фокус видно по чипу — сам інпут прозорий. Лише з клавіатури: після кліку рамка заважає.
  &:has(.filter-checkbox__input:focus-visible) {
    outline: 2px solid $color-accent;
    outline-offset: 2px;
  }
}
</style>
