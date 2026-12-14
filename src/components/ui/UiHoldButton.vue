<script setup lang="ts">
// Кнопка «затисни й тримай» для незворотних дій (видати картку назавжди, не імпортувати): дія
// спрацьовує, лише коли кнопку втримали `duration` мс, — випадковий клік нічого не робить, і
// окреме «Ви впевнені?» не потрібне. Поки тримають, кнопку заливає смуга зліва направо;
// відпустили раніше — смуга швидко відкочується. Мишка, дотик і клавіатура (Enter / пробіл).
// Без руху (`prefers-reduced-motion`) смуга не анімується, але утримання однаково потрібне.

import { onBeforeUnmount, ref } from 'vue'
import UiButton from './UiButton.vue'

const props = withDefaults(defineProps<{
  variant?: 'primary' | 'secondary' | 'danger' | (string & {})
  size?: 'xs' | 'sm' | 'md'
  /** Скільки тримати, мс. */
  duration?: number
  disabled?: boolean
  isLoading?: boolean
  /** Підказка для читалки й `title`: «Утримуйте, щоб видати картку». */
  holdLabel?: string
}>(), {
  variant: 'primary',
  size: 'md',
  duration: 700,
  holdLabel: undefined,
})

const emit = defineEmits<{ confirm: [] }>()

const isHolding = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

function start(): void {
  if (props.disabled || props.isLoading || isHolding.value) return
  isHolding.value = true
  timer = setTimeout(() => {
    isHolding.value = false
    timer = undefined
    emit('confirm')
  }, props.duration)
}

function cancel(): void {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  isHolding.value = false
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return
  event.preventDefault()
  start()
}

function onKeyUp(event: KeyboardEvent): void {
  if (event.key === 'Enter' || event.key === ' ') cancel()
}

onBeforeUnmount(cancel)
</script>

<template>
  <UiButton
    class="ui-hold"
    :class="{ 'ui-hold--holding': isHolding }"
    :variant="variant"
    :size="size"
    :disabled="disabled"
    :is-loading="isLoading"
    :title="holdLabel"
    :aria-label="holdLabel"
    :style="{ '--_hold-duration': `${duration}ms` }"
    @pointerdown.left="start"
    @pointerup="cancel"
    @pointerleave="cancel"
    @pointercancel="cancel"
    @keydown="onKeyDown"
    @keyup="onKeyUp"
    @blur="cancel"
    @click.prevent
    @contextmenu.prevent
  >
    <span class="ui-hold__fill" aria-hidden="true" />
    <span class="ui-hold__label"><slot /></span>
  </UiButton>
</template>

<style lang="scss">
// Не scoped: корінь — UiButton, клас лягає на його <button>.
.ui-hold {
  position: relative;
  overflow: hidden;
  isolation: isolate;
  user-select: none;
  touch-action: none;

  .ui-hold__fill {
    position: absolute;
    z-index: -1;
    inset: 0;
    background: var(--ui-hold-fill, color-mix(in srgb, currentColor 22%, transparent));
    transform: scaleX(0);
    transform-origin: left center;
    // Відпустили — смуга відкочується швидко, а не так само повільно, як росла.
    transition: transform 180ms ease;
  }

  .ui-hold__label {
    display: inline-flex;
    align-items: center;
    gap: inherit;
  }

  &--holding .ui-hold__fill {
    transform: scaleX(1);
    transition: transform var(--_hold-duration, 700ms) cubic-bezier(0.3, 0.6, 0.4, 1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ui-hold .ui-hold__fill,
  .ui-hold--holding .ui-hold__fill {
    transition: none;
  }
}
</style>
