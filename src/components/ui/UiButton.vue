<script setup lang="ts">
// Кнопка застосунку: форми, модалки, фільтри, тулбари.
//
// href або to → посилання (компонент дає проєкт: SharedConfig.link), але на вигляд та сама кнопка: «Скасувати» поруч зі
// «Зберегти» не має відрізнятись лише тому, що одне з них навігація.

import { CircleAlert, Loader2 } from '@lucide/vue'
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { SharedConfig } from '../../config'
import { FormFeedbackKey } from '../../errors/formFeedback'

const props = withDefaults(defineProps<{
  // secondary — дефолт (звичайна дія); primary — головна в блоці;
  // ghost — відмова/закриття; danger — руйнівна (видалити).
  // Свій варіант проєкту (`ui-btn--violet`) — рядком, стилі глобально в проєкті.
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | (string & {})
  // xs — дії всередині рядка таблиці, де кнопка не має розпирати рядок.
  size?: 'xs' | 'sm' | 'md'
  href?: string
  to?: string | object
  type?: 'button' | 'submit'
  disabled?: boolean
  // Спінер + блокування: щоб не надіслати запит двічі.
  isLoading?: boolean
}>(), {
  variant: 'secondary',
  size: 'md',
  type: 'button',
})

const readOnlyReason = computed(() => props.type === 'submit' ? SharedConfig.get().readOnly?.() ?? null : null)
const isDisabled = computed(() => props.disabled || props.isLoading || readOnlyReason.value !== null)

// Відмова сабміту на самій кнопці: коротко всередині, повністю — підказкою над нею, поки біжить
// смуга. Ширина фіксується на момент відмови (росте не більш як на 64px), сусіди не стрибають.
const feedbackSlot = props.type === 'submit' ? inject(FormFeedbackKey, null) : null
onMounted(() => { if (feedbackSlot) feedbackSlot.buttons.value++ })
onBeforeUnmount(() => { if (feedbackSlot) feedbackSlot.buttons.value-- })

const feedback = computed(() => feedbackSlot?.feedback.value ?? null)
const root = ref<{ $el?: HTMLElement } | HTMLElement | null>(null)
const lockedWidth = ref<number | null>(null)

watch(feedback, (next, previous) => {
  if (next === null) { lockedWidth.value = null; return }
  if (previous !== null) return
  const el = root.value instanceof HTMLElement ? root.value : root.value?.$el
  lockedWidth.value = el?.offsetWidth ?? null
})

const feedbackStyle = computed(() => lockedWidth.value === null
  ? undefined
  : { minWidth: `${lockedWidth.value}px`, maxWidth: `${lockedWidth.value + 64}px` })

function clearFeedback(): void {
  if (feedbackSlot) feedbackSlot.feedback.value = null
}

const target = computed(() => props.to ?? props.href)
const link = SharedConfig.get().link
</script>

<template>
  <!-- Один корінь (а не v-if/v-else двома тегами): інакше це фрагмент, і
       class/@click, навішані ззовні, не потрапляють на елемент. -->
  <component
    :is="target ? link.component : 'button'"
    v-bind="target ? { [link.prop]: target } : { type, disabled: isDisabled, title: readOnlyReason ?? undefined }"
    ref="root"
    class="ui-btn"
    :class="[`ui-btn--${variant}`, `ui-btn--${size}`, { 'ui-btn--failed': feedback }]"
    :style="feedbackStyle"
  >
    <template v-if="feedback">
      <CircleAlert :size="15" class="ui-btn__failed-icon" />
      <span class="ui-btn__failed-text">{{ feedback.short }}</span>
      <span :key="feedback.id" class="ui-btn__bar" @animationend="clearFeedback" />
      <span class="ui-btn__bubble" role="alert">{{ feedback.full }}</span>
    </template>
    <template v-else>
      <Loader2 v-if="isLoading" :size="15" class="ui-btn__spinner" />
      <slot />
    </template>
  </component>
</template>

<style scoped lang="scss">

.ui-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid var(--ui-button-border-color, #{$color-border});
  border-radius: var(--ui-button-radius, #{$radius});
  background: var(--ui-button-bg, #{$color-surface});
  box-shadow: var(--ui-button-shadow, none);
  color: $color-text;
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease, opacity 120ms ease,
    box-shadow 120ms ease, transform 120ms ease;

  // 36px — нижче межі 44px для пальця, тож на тач-екранах розширюємо саму
  // кнопку, а не тільки її вигляд.
  &--md { height: var(--ui-button-height, 36px); padding: 0 var(--ui-button-px, 16px); }
  &--sm { height: var(--ui-button-height-sm, 32px); padding: 0 12px; font-size: 12px; }
  &--xs { height: 24px; padding: 0 10px; font-size: 12px; font-weight: 400; gap: 4px; }

  @media (hover: none) {
    &--md { height: 44px; }
    &--sm { height: 40px; }
    &--xs { height: 32px; }
  }

  // Наведення й натискання — ручками (`--ui-button-hover-*`, `--ui-button-active-*`): обʼємний стиль
  // піднімає кнопку при наведенні й вдавлює при натисканні. Без них — колишня заливка.
  &--secondary:hover:not(:disabled) {
    background: var(--ui-button-hover-bg, #{$color-page-bg});
    border-color: var(--ui-button-hover-border-color, color-mix(in srgb, #{$color-border}, #{$color-text} 7%));
    box-shadow: var(--ui-button-hover-shadow, var(--ui-button-shadow, none));
    transform: var(--ui-button-hover-transform, none);
  }

  &--secondary:active:not(:disabled) {
    box-shadow: var(--ui-button-active-shadow, var(--ui-button-hover-shadow, var(--ui-button-shadow, none)));
    transform: none;
  }

  // Вигляд головної кнопки — бренд проєкту: міксин `buttonPrimary` у контракті.
  &--primary { @include buttonPrimary; }

  // Ghost — вторинна (Скасувати / Закрити): прозоріша за дефолт.
  &--ghost {
    border-color: var(--ui-button-ghost-border-color, transparent);
    box-shadow: var(--ui-button-ghost-shadow, none);
    background: var(--ui-button-ghost-bg, transparent);
    color: $color-muted;

    &:hover:not(:disabled) {
      background: var(--ui-button-ghost-hover-bg, #{$color-page-bg});
      box-shadow: var(--ui-button-ghost-hover-shadow, var(--ui-button-ghost-shadow, none));
      color: $color-text;
      transform: var(--ui-button-hover-transform, none);
    }

    &:active:not(:disabled) {
      box-shadow: var(--ui-button-active-shadow-ghost, var(--ui-button-ghost-hover-shadow, var(--ui-button-ghost-shadow, none)));
      transform: none;
    }
  }

  // Danger — руйнівна дія. Мʼякий червоний, а не заливка: кнопка «Видалити»
  // стоїть у футері поруч зі «Скасувати» і не має перетягувати увагу.
  &--danger {
    box-shadow: var(--ui-button-danger-shadow, none);
    background: color-mix(in srgb, $color-danger 6%, transparent);
    border-color: color-mix(in srgb, $color-danger 25%, transparent);
    color: $color-danger;

    &:hover:not(:disabled) {
      background: color-mix(in srgb, $color-danger 12%, transparent);
      border-color: color-mix(in srgb, $color-danger 40%, transparent);
    }

    &:active:not(:disabled) { box-shadow: var(--ui-button-active-shadow-danger, var(--ui-button-danger-shadow, none)); }
  }

  &:disabled { opacity: 0.55; cursor: not-allowed; }

  &__spinner { animation: ui-btn-spin 0.9s linear infinite; }

  &--failed {
    position: relative;
    overflow: visible;
    background: color-mix(in srgb, $color-danger 8%, $color-surface);
    border-color: color-mix(in srgb, $color-danger 35%, transparent);
    box-shadow: none;
    color: $color-danger-ink;

    &:hover:not(:disabled) {
      background: color-mix(in srgb, $color-danger 12%, $color-surface);
      border-color: color-mix(in srgb, $color-danger 45%, transparent);
      transform: none;
    }
  }

  &__failed-icon { flex: none; }

  &__failed-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__bar {
    position: absolute;
    inset-inline: 8px;
    bottom: 3px;
    height: 2px;
    border-radius: 2px;
    background: currentColor;
    opacity: 0.45;
    transform-origin: left;
    animation: ui-btn-countdown 4s linear forwards;
  }

  &__bubble {
    position: absolute;
    right: 0;
    bottom: calc(100% + 8px);
    z-index: 2;
    width: max-content;
    max-width: 280px;
    padding: 8px 10px;
    border-radius: 8px;
    background: $color-text;
    color: $color-surface;
    font-size: 12px;
    font-weight: 500;
    line-height: 1.4;
    white-space: normal;
    text-align: left;
    pointer-events: none;

    &::after {
      content: '';
      position: absolute;
      top: 100%;
      right: 18px;
      border: 5px solid transparent;
      border-top-color: $color-text;
    }
  }

  &--failed:hover &__bar { animation-play-state: paused; }
}

@keyframes ui-btn-countdown {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}

@keyframes ui-btn-countdown-still {
  from { opacity: 0.45; }
  to { opacity: 0.45; }
}

@keyframes ui-btn-spin {
  to { transform: rotate(360deg); }
}

// Спінер — єдина анімація тут, і вона несе сенс («йде запит»). Але для тих,
// хто просив прибрати рух, лишаємо статичну іконку.
@media (prefers-reduced-motion: reduce) {
  .ui-btn__spinner { animation: none; }
  .ui-btn__bar { animation-name: ui-btn-countdown-still; }
}
</style>
