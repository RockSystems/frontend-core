<script setup lang="ts">
// Підказка до `UiHoldButton` у підвалі вікна, ліворуч від кнопок: «Затисніть і втримайте кнопку».
// Одне місце для тексту й вигляду — щоб у кожному вікні не було своєї копії.
// Свій текст (наприклад, що саме скасується) — слотом.

import { SharedConfig } from '../../config'
</script>

<template>
  <span class="ui-hold-hint"><slot>{{ SharedConfig.get().labels.holdHint }}</slot></span>
</template>

<style lang="scss">
.ui-hold-hint {
  margin-right: auto;
  color: var(--ui-hold-hint-color, var(--color-text-muted));
  font-size: var(--ui-hold-hint-size, var(--font-size-sm, 0.8125rem));
}
</style>
