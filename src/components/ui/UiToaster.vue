<script setup lang="ts">
// Тости застосунку: sonner з налаштуваннями систем Rock (праворуч угорі, 16 с, хрестик) і
// стабільною стопкою — поки курсор над тостами, стопка розгорнута й не стрибає, тож хрестики
// можна закривати один за одним (useToasterHold). Вигляд — styles/toast.scss.
// Ставиться один раз у корені застосунку, а не в лейауті: лейаут створюється заново з кожною
// сторінкою, і тост перед переходом зникав би.

import { ref } from 'vue'
import { Toaster } from 'vue-sonner'
import { useToasterHold } from '../../composables/useToasterHold'
import { useToasterInstantMove } from '../../composables/useToasterInstantMove'

withDefaults(defineProps<{ duration?: number }>(), { duration: 16000 })

const GAP = 10
const root = ref<HTMLElement | null>(null)
const { isHeld, hold, release } = useToasterHold()
useToasterInstantMove(root, GAP)

/** pointerout спливає з кожного вкладеного елемента: відпускаємо, лише коли курсор вийшов зі стопки. */
function onPointerOut(event: PointerEvent): void {
  const next = event.relatedTarget
  if (next instanceof Node && (event.currentTarget as HTMLElement).contains(next)) return
  release()
}
</script>

<template>
  <div ref="root" class="ui-toaster" @pointerover="hold" @pointerdown="hold" @pointerout="onPointerOut">
    <Toaster
      position="top-right"
      close-button-position="top-right"
      :duration="duration"
      :gap="GAP"
      close-button
      :rich-colors="false"
      :expand="isHeld"
    />
  </div>
</template>

<style scoped lang="scss">
// Обгортка лише ловить події курсора; сам sonner позиціонує тости фіксовано.
.ui-toaster {
  display: contents;
}
</style>
