<script setup lang="ts">
// Час одним полем форми. Значення — рядок `HH:mm` (як у `<input type="time">`), без секунд.
// Поле, якого не чіпали, значення не змінює. Вигляд — вибір проєкту (`dateInput`): системне
// поле з кроком у хвилину або поле кита з форматом мови інтерфейсу.
import SmartField from "./SmartField.vue";
import TimeInput from "./low-level/TimeInput.vue";
import { SharedConfig } from '../../../config'

defineProps<{
  label: string,
  name: string,
  isRequired?: boolean,
  /** Підказка біля підпису (див. SmartField). */
  hint?: string,
  clearable?: boolean,
  readonly?: boolean,
}>();

const isKit = SharedConfig.get().dateInput === 'kit'
</script>

<template>
  <SmartField
      :name="name"
      :label="label"
      :hint="hint"
      :is-required="isRequired"
      v-slot="{ field, handleChange, handleBlur }"
  >
    <TimeInput
        v-if="isKit"
        :id="field.id"
        :model-value="field.value"
        :clearable="clearable"
        :readonly="readonly"
        :invalid="Boolean(field['aria-invalid'])"
        :described-by="field['aria-describedby']"
        @update:model-value="handleChange"
        @blur="handleBlur()"
    />
    <input
        v-else
        type="time"
        step="60"
        :readonly="readonly"
        v-bind="field"
    />
  </SmartField>
</template>
