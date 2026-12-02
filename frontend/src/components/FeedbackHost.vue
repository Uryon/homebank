<template>
  <!-- Fenêtre ouverte : notifications déplacées dans son <dialog>, sinon elles
       seraient inertes sous le voile (voir topDialog, directives/dialog.js). -->
  <Teleport :to="topDialog" :disabled="!topDialog">
    <div class="toast-region" aria-live="polite" aria-relevant="additions">
      <TransitionGroup name="toast" tag="div" class="toast-stack">
        <div v-for="toast in feedbackState.toasts" :key="toast.id" class="app-toast" :class="`is-${toast.type}`" role="status">
          <span class="toast-mark" aria-hidden="true">{{ iconFor(toast.type) }}</span>
          <span class="toast-message">{{ toast.message }}</span>
          <button class="toast-close" type="button" aria-label="Fermer la notification" @click="dismissToast(toast.id)">×</button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>

  <Teleport to="body">
    <Transition name="dialog-fade">
      <dialog
        v-if="feedbackState.confirmation"
        v-dialog="() => resolveConfirm(false)"
        class="feedback-overlay"
        role="alertdialog"
        aria-labelledby="feedback-dialog-title"
        aria-describedby="feedback-dialog-message"
        @click.self="resolveConfirm(false)"
      >
        <section class="feedback-dialog">
          <div class="feedback-dialog-icon" :class="{ destructive: feedbackState.confirmation.destructive }" aria-hidden="true">{{ feedbackState.confirmation.destructive ? '!' : '?' }}</div>
          <h2 id="feedback-dialog-title">{{ feedbackState.confirmation.title }}</h2>
          <p id="feedback-dialog-message">{{ feedbackState.confirmation.message }}</p>
          <div class="feedback-dialog-actions">
            <button class="btn secondary" type="button" @click="resolveConfirm(false)">{{ feedbackState.confirmation.cancelLabel }}</button>
            <button class="btn" :class="feedbackState.confirmation.destructive ? 'danger' : ''" type="button" @click="resolveConfirm(true)">{{ feedbackState.confirmation.confirmLabel }}</button>
          </div>
        </section>
      </dialog>
    </Transition>

    <Transition name="dialog-fade">
      <dialog
        v-if="feedbackState.textPrompt"
        v-dialog="() => resolveTextPrompt(null)"
        class="feedback-overlay"
        aria-labelledby="text-dialog-title"
        aria-describedby="text-dialog-message"
        @click.self="resolveTextPrompt(null)"
      >
        <form class="feedback-dialog" @submit.prevent="resolveTextPrompt(textValue)">
          <h2 id="text-dialog-title">{{ feedbackState.textPrompt.title }}</h2>
          <p id="text-dialog-message">{{ feedbackState.textPrompt.message }}</p>
          <label class="feedback-input-label" for="feedback-text-value">Motif</label>
          <input id="feedback-text-value" v-model="textValue" class="feedback-text-input" type="text" :placeholder="feedbackState.textPrompt.placeholder" />
          <div class="feedback-dialog-actions">
            <button class="btn secondary" type="button" @click="resolveTextPrompt(null)">{{ feedbackState.textPrompt.cancelLabel }}</button>
            <button class="btn" type="submit">{{ feedbackState.textPrompt.confirmLabel }}</button>
          </div>
        </form>
      </dialog>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, watch } from 'vue'
import { feedbackState, dismissToast, resolveConfirm, resolveTextPrompt } from '../services/feedback'
import { topDialog } from '../directives/dialog'

// Focus, Tab, Échap et retour du focus : directive v-dialog.
const textValue = ref('')

watch(() => feedbackState.textPrompt, value => {
  if (value) textValue.value = value.value
})

function iconFor(type) {
  return type === 'success' ? '✓' : type === 'error' ? '!' : type === 'warning' ? '!' : 'i'
}
</script>
