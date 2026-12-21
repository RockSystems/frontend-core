<script setup lang="ts">
// Каркас модалки: шапка (title/subtitle/×) + body + footer.
// Использует глобальные .modal*-стили из BaseModal — чтобы при создании модалок
// не приходилось помнить имена классов:
//
//   <ModalCard form title="..." @close="close()" @submit="submit">
//     <template #subtitle>Водій: <b>{{ name }}</b></template>
//     ...поля...
//     <template #footer>
//       <UiButton variant="ghost" @click="close()">Скасувати</UiButton>
//       <UiButton type="submit" variant="primary" :is-loading="isSubmitting">Зберегти</UiButton>
//     </template>
//   </ModalCard>

import { X } from '@lucide/vue'
import { computed, inject, onMounted, useId, useTemplateRef } from 'vue'
import UiIconButton from '../ui/UiIconButton.vue'
import { SharedConfig } from '../../config'
import { ModalContextKey } from '../../plugins/modals.plugin'

interface Props {
  title: string
  subtitle?: string
  // form=true → корень <form> + emit('submit') (submit-by-Enter работает).
  form?: boolean
  // footerSplit → danger-зона слева, основные кнопки справа (через ModalFooterRight).
  footerSplit?: boolean
  // Ширина: md — звичайна (480px), sm — вузька (400px, ручка `--ui-modal-sm-width`) для одного-двох полів.
  size?: 'sm' | 'md'
}

const props = defineProps<Props>()
const labels = SharedConfig.get().labels
const emit = defineEmits<{ close: []; submit: [] }>()

// Назва вікна для читалки: BaseModal посилається на заголовок (`aria-labelledby`).
const modalId = inject(ModalContextKey, null)?.id ?? useId()

const readOnlyReason = computed(() => props.form ? SharedConfig.get().readOnly?.() ?? null : null)

function submit(): void {
  if (readOnlyReason.value === null) emit('submit')
}

// Атрибут `autofocus` браузер виконує раз на сторінку, а модалка зʼявляється
// пізніше — тож фокус ставимо самі. Кадр чекаємо, щоб діалог не перехопив його.
const root = useTemplateRef<HTMLElement>('root')
onMounted(() => requestAnimationFrame(() => root.value?.querySelector<HTMLElement>('[autofocus]')?.focus()))
</script>

<template>
  <!-- novalidate: перевіряє схема форми нашими текстами. Без нього браузер сам блокує
       сабміт на min/max дати чи type="email" і показує підказку мовою браузера, а не інтерфейсу.
       Календар дати й далі не дає обрати поза min/max. -->
  <component
    :is="form ? 'form' : 'div'"
    ref="root"
    class="modal"
    :class="{ 'modal--sm': size === 'sm' }"
    :novalidate="form || undefined"
    @submit.prevent="submit"
  >
    <header class="modal__header">
      <div>
        <p :id="`${modalId}-title`" class="modal__title">{{ title }}</p>
        <p v-if="subtitle || $slots.subtitle" class="modal__subtitle">
          <slot name="subtitle">{{ subtitle }}</slot>
        </p>
      </div>
      <UiIconButton variant="ghost" tone="muted" :aria-label="labels.close" @click="emit('close')">
        <X :size="16" />
      </UiIconButton>
    </header>

    <div class="modal__body">
      <slot />
    </div>

    <p v-if="readOnlyReason" class="modal__read-only" role="status">{{ readOnlyReason }}</p>

    <footer
      v-if="$slots.footer"
      class="modal__footer"
      :class="{ 'modal__footer--split': footerSplit }"
    >
      <slot name="footer" />
    </footer>
  </component>
</template>
