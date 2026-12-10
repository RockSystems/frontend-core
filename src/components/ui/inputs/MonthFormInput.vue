<script setup lang="ts">
// Місяць у формі («діє з місяця»). Значення — рядок `YYYY-MM`, порожньо — ''. Вигляд — вибір
// проєкту (`dateInput`): системне `<input type="month">` (назва місяця мовою браузера) або
// сітка місяців кита (`MonthField`) з назвами мовою інтерфейсу.
import SmartField from "./SmartField.vue";
import MonthField from "../../filters/MonthField.vue";
import { SharedConfig } from '../../../config'

defineProps<{
  label: string,
  name: string,
  isRequired?: boolean,
  /** Найпізніший доступний місяць `YYYY-MM`. */
  max?: string,
  placeholder?: string,
}>();

const isKit = SharedConfig.get().dateInput === 'kit'
</script>

<template>
  <SmartField
      :name="name"
      :label="label"
      :is-required="isRequired"
      v-slot="{ field, handleChange, handleBlur }"
  >
    <MonthField
        v-if="isKit"
        field
        :id="field.id"
        :model-value="field.value || null"
        :max="max"
        :placeholder="placeholder"
        :clearable="!isRequired"
        :invalid="Boolean(field['aria-invalid'])"
        @update:model-value="(value) => { handleChange(value ?? ''); handleBlur() }"
    />
    <input v-else type="month" :max="max" v-bind="field" />
  </SmartField>
</template>
