<script setup lang="ts">
// Іконкова кнопка 28×28: дії в рядку таблиці, розкриття рядка, закриття модалки.
//
// Тут, а не в shared: ні домену, ні тексту — сама геометрія та стани. Нею
// користуються самі _shared-компоненти (пагінатор, рядок таблиці, модалка), а
// вони не можуть тягнути нічого з shared.

withDefaults(defineProps<{
  // outlined — окрема кнопка на площині (дії в рядку, стрілки пагінатора);
  // ghost — кнопка всередині чужого елемента, де рамка додала б другу межу
  // поверх наявної (шеврон у комірці, хрестик у шапці модалки).
  variant?: 'outlined' | 'ghost'
  // Колір ховера (а у filled — заливки). neutral = звичайна дія, підсвічується
  // акцентом; muted = тиха службова дія (закрити), сіріє замість акценту.
  tone?: 'neutral' | 'muted' | 'primary' | 'success' | 'danger'
  // Залита — для головної дії в групі (Зберегти). Решта лишаються тихими,
  // інакше сім однакових яскравих кнопок у рядку не дають зачепитись оком.
  isFilled?: boolean
  disabled?: boolean
  type?: 'button' | 'submit'
}>(), {
  variant: 'outlined',
  tone: 'neutral',
  type: 'button',
})
</script>

<template>
  <button
    :type="type"
    :disabled="disabled"
    class="ui-icon-btn"
    :class="[
      `ui-icon-btn--${variant}`,
      `ui-icon-btn--${tone}`,
      { 'ui-icon-btn--filled': isFilled },
    ]"
  >
    <slot />
  </button>
</template>

<style scoped lang="scss">
.ui-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: $radius;
  line-height: 1;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease, box-shadow 120ms ease,
    filter 120ms ease;

  &:disabled { opacity: 0.5; cursor: not-allowed; }

  // Обведена — як вторинна кнопка: ті самі ручки `--ui-button-*` (обʼєм, натискання).
  &--outlined {
    border: 1px solid var(--ui-icon-button-border-color, #{$color-border});
    border-radius: var(--ui-icon-button-radius, #{$radius});
    background: var(--ui-icon-button-bg, #{$color-surface});
    box-shadow: var(--ui-icon-button-shadow, none);
    color: $color-text;

    &:active:not(:disabled) { box-shadow: var(--ui-button-active-shadow, var(--ui-icon-button-shadow, none)); }
  }

  &--ghost {
    border: none;
    background: transparent;
    color: $color-muted;
  }

  &--neutral:hover:not(:disabled),
  &--primary:hover:not(:disabled) {
    background: $color-accent-dim;
    border-color: $color-accent;
    color: $color-accent-ink;
  }

  &--muted:hover:not(:disabled) {
    background: $color-page-bg;
    color: $color-text;
  }

  &--success:hover:not(:disabled) {
    background: $color-green-soft;
    border-color: $color-green-ink;
    color: $color-green-ink;
  }

  &--danger:hover:not(:disabled) {
    background: $color-danger-soft;
    border-color: $color-danger-ink;
    color: $color-danger-ink;
  }

  // Keeps its own fill on hover: the tone hovers above are pale and weigh more than a plain class.
  // The main action takes the contract pair for selected fills, like the calendar day. The other tones
  // have no pair: their icon takes the surface colour, because in a dark theme these fills are light.
  // Hover dims the whole button, so the icon and the fill never drift towards each other.
  &--filled {
    --_fill: #{$color-selected};
    --_icon: #{$color-on-selected};

    &.ui-icon-btn--muted { --_fill: #{$color-muted}; --_icon: #{$color-surface}; }
    &.ui-icon-btn--success { --_fill: #{$color-green-ink}; --_icon: #{$color-surface}; }
    &.ui-icon-btn--danger { --_fill: #{$color-danger}; --_icon: #{$color-surface}; }

    &,
    &:hover:not(:disabled) {
      background: var(--_fill);
      border-color: var(--_fill);
      color: var(--_icon);
    }

    &:hover:not(:disabled) { filter: brightness(0.92); }
  }
}
</style>
