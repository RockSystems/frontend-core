<script setup lang="ts">
// Багаторядкове поле форми (vee-validate): коментар, причина, нотатка.
// Сирий <textarea> у SmartField стояв копією по формах; тут — одним рядком, і
// стилі текстових полів живуть в одному місці.
//
// Решта атрибутів (autofocus, maxlength) іде прямо на <textarea>, а `class` і `style` — на саме
// поле: інакше розкладка форми (`m-section__wide` — на всю ширину) діставалась textarea й не діяла.

import { computed, useAttrs } from 'vue'
import SmartField from './SmartField.vue'

defineOptions({ inheritAttrs: false })

withDefaults(defineProps<{
  name: string
  label: string
  placeholder?: string
  rows?: number
  hint?: string
  isRequired?: boolean
}>(), {
  placeholder: undefined,
  rows: 2,
  hint: undefined,
  isRequired: false,
})

const attrs = useAttrs()
const rootAttrs = computed(() => ({ class: attrs.class, style: attrs.style }))
const textareaAttrs = computed(() =>
  Object.fromEntries(Object.entries(attrs).filter(([key]) => key !== 'class' && key !== 'style')),
)
</script>

<template>
  <SmartField
    v-slot="{ field }"
    v-bind="rootAttrs"
    :name="name"
    :label="label"
    :hint="hint"
    :is-required="isRequired"
  >
    <textarea v-bind="{ ...field, ...textareaAttrs }" :rows="rows" :placeholder="placeholder" />
  </SmartField>
</template>
