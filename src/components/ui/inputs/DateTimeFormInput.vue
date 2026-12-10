<script setup lang="ts">
// Дата й час одним полем форми. Значення — рядок `datetime-local` (`YYYY-MM-DDTHH:mm`), час без
// секунд: у полі їх не видно й не змінити. Поле, якого не чіпали, значення не змінює — збережені
// секунди йдуть назад як були. Вигляд — вибір проєкту (`dateInput`): системне поле з кроком
// у хвилину або поле кита з календарем і форматом мови інтерфейсу.
import SmartField from "./SmartField.vue";
import DateInput from "./low-level/DateInput.vue";
import { SharedConfig } from '../../../config'

defineProps<{
  label: string,
  name: string,
  isRequired?: boolean,
  /** Підказка біля підпису (див. SmartField). */
  hint?: string,
  clearable?: boolean,
  readonly?: boolean,
  /** Перша й остання дозволені дати (`YYYY-MM-DD`). */
  min?: string,
  max?: string,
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
    <DateInput
        v-if="isKit"
        with-time
        :id="field.id"
        :model-value="field.value"
        :min="min"
        :max="max"
        :clearable="clearable"
        :readonly="readonly"
        :invalid="Boolean(field['aria-invalid'])"
        :described-by="field['aria-describedby']"
        @update:model-value="handleChange"
        @blur="handleBlur()"
    />
    <input
        v-else
        type="datetime-local"
        step="60"
        :min="min && `${min}T00:00`"
        :max="max && `${max}T23:59`"
        :readonly="readonly"
        v-bind="field"
    />
  </SmartField>
</template>
