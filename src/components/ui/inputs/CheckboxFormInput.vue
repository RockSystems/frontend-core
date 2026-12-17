<script setup lang="ts">
// Прапорець у формі (vee-validate) — CheckboxInput, привʼязаний до поля.
// FilterCheckbox — інше: чип рядка фільтрів, не поле форми.
//
// Через SmartField, як решта полів форми: помилка (і відмова бека) стоїть під
// прапорцем, і форма прокручує до неї. Свій підпис у прапорця справа, тож
// підпису SmartField над ним немає.

import SmartField from './SmartField.vue'
import CheckboxInput from './CheckboxInput.vue'

defineProps<{
  name: string
  label: string
  /** Через тире після підпису — коротка приписка, не другий рядок. */
  hint?: string | null
}>()
</script>

<template>
  <SmartField v-slot="{ value, handleChange }" :name="name" label="">
    <CheckboxInput
      :model-value="value === true"
      :label="label"
      :hint="hint"
      @update:model-value="handleChange($event)"
    />
  </SmartField>
</template>
