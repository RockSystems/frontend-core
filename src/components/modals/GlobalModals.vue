<script setup lang="ts">
import BaseModal from "./BaseModal.vue";
import TableTextDialog from "../tables/TableTextDialog.vue";
import {useModalDismiss} from "../../composables/useModalDismiss";
import {UntypedModalService} from "../../plugins/modals.plugin";

const props = defineProps<{ service: UntypedModalService }>();

useModalDismiss(props.service);
</script>

<template>
  <TransitionGroup name="modal-fade">
    <BaseModal
        v-for="modal in service.stack.value"
        :key="modal.uid"
        :instance="modal"
    >
      <component :is="modal.component"
                 v-bind="modal.props"
      />
    </BaseModal>
  </TransitionGroup>
  <!-- Повний вміст обрізаної комірки таблиці: його відкриває сама таблиця, без реєстру модалок. -->
  <TableTextDialog />
</template>
