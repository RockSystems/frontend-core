<script setup lang="ts">
// Тло модалки: затемнення, роль діалогу й фокус. Спільне для BaseModal і вікна повного
// тексту комірки (TableTextDialog), щоб обидва поводились однаково.

import { useTemplateRef } from 'vue'
import { useModalFocus } from '../../composables/useModalFocus'

defineProps<{
  /** id заголовка вікна — назва для читалки. */
  labelledby?: string
  /** Назва текстом, коли заголовка з id немає. */
  label?: string
}>()

useModalFocus(useTemplateRef<HTMLElement>('root'))
</script>

<template>
  <div ref="root" class="modal-block" role="dialog" aria-modal="true" :aria-labelledby="labelledby" :aria-label="label" tabindex="-1">
    <slot />
  </div>
</template>
