<template>
  <dialog v-dialog="() => $emit('cancel')" class="modal-overlay" @click.self="$emit('cancel')">
    <div class="modal">
      <h2>{{ title }}</h2>
      <p v-if="description" class="merge-description">{{ description }}</p>

      <div class="form-field">
        <label for="merge-target">{{ targetLabel }}</label>
        <select id="merge-target" :value="modelValue" @change="$emit('update:modelValue', Number($event.target.value))">
          <option v-for="item in items" :key="item.id" :value="item.id">
            {{ optionLabel(item) }}
          </option>
        </select>
      </div>

      <slot />

      <div class="modal-actions">
        <button class="btn secondary" @click="$emit('cancel')">Annuler</button>
        <button class="btn" :disabled="confirming" @click="$emit('confirm')">
          {{ confirming ? confirmingLabel : confirmLabel }}
        </button>
      </div>
    </div>
  </dialog>
</template>

<script setup>
import { isId, noPayload } from '../services/emitValidators'
defineProps({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  items: { type: Array, required: true },
  optionLabel: { type: Function, required: true },
  modelValue: { type: Number, default: null },
  targetLabel: { type: String, default: 'Élément à conserver' },
  confirming: { type: Boolean, default: false },
  confirmLabel: { type: String, default: 'Confirmer la fusion' },
  confirmingLabel: { type: String, default: 'Fusion en cours…' }
})

defineEmits({
  /** Id de l'élément cible de la fusion. */
  'update:modelValue': isId,
  confirm: noPayload,
  cancel: noPayload
})
</script>

<style scoped>
.merge-description {
  color: var(--text-muted);
  font-size: 14px;
  margin-bottom: 16px;
}
</style>
