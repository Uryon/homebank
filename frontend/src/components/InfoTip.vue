<template>
  <span ref="rootEl" class="info-tip" @focusout="onFocusOut">
    <button
      ref="buttonEl"
      type="button"
      class="info-tip-btn"
      :aria-label="`Aide : ${label}`"
      :aria-expanded="open"
      @click="toggle"
      @keydown.esc="onEscape"
    >
      <Icon name="help" size="sm" />
    </button>
    <!-- role="status" : le texte est annoncé par les lecteurs d'écran à l'ouverture. -->
    <span role="status" class="info-tip-live">
      <span v-if="open" class="info-tip-bubble" :style="bubbleStyle"><slot /></span>
    </span>
  </span>
</template>

<script setup>
/**
 * Bouton « ? » qui affiche une explication au clic, au doigt ou au clavier
 * (Entrée, Espace ; Échap ou clic ailleurs pour fermer), là où une info-bulle
 * au survol (attribut title) reste invisible sur écran tactile, au clavier et
 * souvent pour les lecteurs d'écran. La bulle est en position fixe, calculée
 * sous le bouton et gardée dans la fenêtre : elle n'est jamais coupée par un
 * tableau ou une carte qui masque son débordement.
 */
import { onBeforeUnmount, ref } from 'vue'
import Icon from './Icon.vue'

defineProps({
  /** Sujet de l'aide, lu par les lecteurs d'écran (« Aide : recherche »). */
  label: { type: String, required: true }
})

const BUBBLE_WIDTH = 300
const MARGIN = 8

const rootEl = ref(null)
const buttonEl = ref(null)
const open = ref(false)
const bubbleStyle = ref({})

function place() {
  const rect = buttonEl.value.getBoundingClientRect()
  const width = Math.min(BUBBLE_WIDTH, window.innerWidth - 2 * MARGIN)
  const left = Math.min(Math.max(MARGIN, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - MARGIN)
  bubbleStyle.value = { top: `${rect.bottom + 6}px`, left: `${left}px`, width: `${width}px` }
}

function onOutsidePointer(event) {
  if (!rootEl.value?.contains(event.target)) close()
}

function show() {
  place()
  open.value = true
  document.addEventListener('pointerdown', onOutsidePointer, true)
  window.addEventListener('scroll', close, true)
  window.addEventListener('resize', close)
}

function close() {
  if (!open.value) return
  open.value = false
  document.removeEventListener('pointerdown', onOutsidePointer, true)
  window.removeEventListener('scroll', close, true)
  window.removeEventListener('resize', close)
}

function toggle() {
  if (open.value) close()
  else show()
}

/** Échap ferme la bulle sans fermer la fenêtre qui la contient (v-dialog). */
function onEscape(event) {
  if (!open.value) return
  event.preventDefault()
  event.stopPropagation()
  close()
}

function onFocusOut(event) {
  if (!rootEl.value?.contains(event.relatedTarget)) close()
}

onBeforeUnmount(close)
</script>

<style scoped>
.info-tip { display: inline-flex; vertical-align: middle; }
.info-tip-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--text-faint);
  cursor: pointer;
}
.info-tip-btn:hover,
.info-tip-btn[aria-expanded="true"] { color: var(--azure); background: var(--azure-dim); }
.info-tip-bubble {
  position: fixed;
  z-index: 3000;
  padding: 10px 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--ink-900);
  box-shadow: var(--shadow-popover);
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 400;
  line-height: 1.5;
  text-align: left;
  text-transform: none;
  letter-spacing: normal;
  white-space: normal;
}
/* Exemples (« <= -20 », « Bouygues;29,99 ») jamais coupés en fin de ligne. */
.info-tip-bubble :slotted(code) { white-space: nowrap; }
</style>
