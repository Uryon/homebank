<template>
  <div class="payee-autocomplete" ref="rootEl">
    <input
      ref="inputEl"
      v-model="query"
      type="text"
      maxlength="255"
      autocomplete="off"
      :id="id"
      :aria-label="ariaLabel"
      :placeholder="placeholder"
      :autofocus="autofocus || null"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="dropdownVisible"
      :aria-controls="dropdownVisible ? listboxId : undefined"
      :aria-activedescendant="activeOptionId"
      @focus="openDropdown"
      @input="handleInput"
      @keydown.down.prevent="moveHighlight(1)"
      @keydown.up.prevent="moveHighlight(-1)"
      @keydown.enter="onEnter"
      @keydown.esc="onEscape"
      @blur="closeDropdown"
    />

    <div
      v-if="dropdownVisible"
      :id="listboxId"
      ref="dropdownEl"
      class="payee-autocomplete-dropdown"
      role="listbox"
      aria-label="Tiers connus"
    >
      <div
        v-for="(name, index) in visibleOptions"
        :id="optionId(index)"
        :key="name"
        class="payee-autocomplete-option"
        :class="{ highlighted: index === highlightedIndex }"
        role="option"
        :aria-selected="index === highlightedIndex"
        @mousedown.prevent="selectOption(name)"
        @mouseenter="highlightedIndex = index"
      >
        {{ name }}
      </div>
      <div v-if="truncated" class="payee-autocomplete-more" role="presentation">
        et {{ pluralize(truncated, 'autre', 'autres') }}… affinez la recherche
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * Autocomplete "tiers" en JS, en remplacement du datalist HTML natif
 * (<input list="payee-options">) qui a ete identifie comme la cause du
 * ralentissement au clavier sur la page Transactions : un datalist natif
 * doit re-filtrer TOUTES ses <option> a chaque frappe cote navigateur, et
 * ce filtrage devient tres lent des que la liste des tiers atteint
 * plusieurs centaines/milliers d'entrees (historique bancaire reel).
 *
 * Ici le filtrage se fait cote JS (rapide, meme sur de grandes listes) et
 * surtout le DOM affiche est plafonne a `maxResults` options, ce qui evite
 * de reproduire le meme probleme (un DOM avec des milliers de noeuds serait
 * lui aussi lent a mettre a jour).
 *
 * Contrairement a CategoryAutocomplete, le tiers reste un champ libre : le
 * texte tape est TOUJOURS la valeur (un nouveau tiers peut etre cree a la
 * volee, resolu cote backend, voir ServiceTiers#resolveOrCreate). Le
 * dropdown n'est qu'une suggestion parmi les tiers deja connus.
 */
import { ref, computed, watch, useId } from 'vue'
import { matchPayeeSuggestions, payeeSuggestionIndex } from '../services/payee'
import { pluralize } from '../services/format'
import { isString } from '../services/emitValidators'
import { useHighlightedOptionVisible } from '../services/highlightedOption'

const props = defineProps({
  modelValue: { type: String, default: '' },
  // Liste des tiers existants, sous la forme { id, name, ... }.
  payees: { type: Array, required: true },
  placeholder: { type: String, default: '' },
  maxResults: { type: Number, default: 30 },
  // Transmis tel quel au <input> interne, pour permettre a l'appelant
  // d'associer un <label for="..."> (accessibilite).
  id: { type: String, default: null },
  // Nom accessible direct quand aucun <label> visible n'existe (ex : cellule
  // de tableau, champ d'edition en masse) — alternative a id+<label for>.
  ariaLabel: { type: String, default: null },
  // Champ a focaliser a l'ouverture d'une fenetre (voir directives/dialog.js,
  // qui cherche [autofocus]) : pose sur l'<input> interne, pas sur le conteneur.
  autofocus: { type: Boolean, default: false }
})

const emit = defineEmits({
  /** Nom du tiers, saisi librement ou choisi : résolu (ou créé) côté backend. */
  'update:modelValue': isString
})

const rootEl = ref(null)
const inputEl = ref(null)
const query = ref(props.modelValue || '')
const open = ref(false)
const highlightedIndex = ref(-1)

// Reste synchronise si la valeur change depuis l'exterieur (annulation,
// ouverture d'une autre transaction en edition, etc.).
watch(() => props.modelValue, (value) => {
  if (value !== query.value) query.value = value || ''
})

/**
 * Noms triés et normalisés, partagés entre instances et calculés une fois par
 * liste de tiers (voir payeeSuggestionIndex) : jamais refaits à la frappe ni
 * à chaque passage d'une ligne en édition.
 */
const suggestionIndex = computed(() => payeeSuggestionIndex(props.payees))

/** À chaque frappe : un seul parcours, qui garde les maxResults premiers noms et compte le reste. */
const suggestions = computed(() => matchPayeeSuggestions(suggestionIndex.value, query.value, props.maxResults))
const visibleOptions = computed(() => suggestions.value.names)
const truncated = computed(() => suggestions.value.total - suggestions.value.names.length)

/**
 * Motif « combobox » (WAI-ARIA) : le champ garde le focus et désigne l'option
 * surlignée par aria-activedescendant, pour qu'un lecteur d'écran l'annonce
 * pendant la navigation aux flèches.
 */
const listboxId = `${useId()}-listbox`
const dropdownEl = ref(null)
const dropdownVisible = computed(() => open.value && visibleOptions.value.length > 0)
const optionId = (index) => `${listboxId}-${index}`
const activeOptionId = computed(() =>
  dropdownVisible.value && highlightedIndex.value >= 0 ? optionId(highlightedIndex.value) : undefined)
useHighlightedOptionVisible(dropdownEl, highlightedIndex)

function openDropdown() {
  open.value = true
  highlightedIndex.value = -1
}

function closeDropdown() {
  // Laisse le temps a un @mousedown.prevent sur une option de s'executer
  // avant de refermer (le mousedown est traite avant le blur).
  open.value = false
  highlightedIndex.value = -1
}

/**
 * Échap ferme d'abord la liste visible, sans remonter au parent (sinon elle
 * annulait aussi l'édition de la ligne ou fermait la fenêtre). Liste déjà
 * fermée : Échap remonte normalement.
 */
function onEscape(event) {
  if (!dropdownVisible.value) return
  // preventDefault : sans lui, le navigateur fermerait aussi la fenêtre <dialog>
  // qui contient le champ (voir directives/dialog.js).
  event.preventDefault()
  event.stopPropagation()
  closeDropdown()
}

function handleInput() {
  emit('update:modelValue', query.value)
  open.value = true
  highlightedIndex.value = -1
}

function selectOption(name) {
  query.value = name
  emit('update:modelValue', name)
  closeDropdown()
}

function moveHighlight(delta) {
  if (!open.value) {
    openDropdown()
    return
  }
  const options = visibleOptions.value
  if (!options.length) return
  highlightedIndex.value = (highlightedIndex.value + delta + options.length) % options.length
}

/**
 * Entrée, comme Échap : liste visible, elle choisit la suggestion surlignée
 * (ou ferme la liste) sans remonter au parent ; liste fermée, elle remonte et
 * enregistre la ligne ou la fenêtre (voir handleRowEnter, dialogSubmitButton).
 * Une première Entrée choisit donc, une seconde enregistre.
 */
function onEnter(event) {
  if (!dropdownVisible.value) {
    closeDropdown()
    return
  }
  event.preventDefault()
  selectHighlighted()
}

function selectHighlighted() {
  const options = visibleOptions.value
  if (highlightedIndex.value >= 0 && options[highlightedIndex.value]) {
    selectOption(options[highlightedIndex.value])
  } else {
    closeDropdown()
  }
}

defineExpose({ focus: () => inputEl.value?.focus() })
</script>

<style scoped>
.payee-autocomplete {
  position: relative;
  width: 100%;
}
.payee-autocomplete input {
  width: 100%;
}
.payee-autocomplete-dropdown {
  position: absolute;
  z-index: 30;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  max-height: 240px;
  overflow-y: auto;
  background: var(--ink-900);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-popover);
}
.payee-autocomplete-option {
  padding: 8px 12px;
  cursor: pointer;
  font-size: 14px;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.payee-autocomplete-option.highlighted,
.payee-autocomplete-option:hover {
  background: var(--azure-dim);
  color: var(--azure);
}
.payee-autocomplete-more {
  padding: 6px 12px;
  font-size: 12px;
  color: var(--text-faint);
  font-style: italic;
  cursor: default;
}
</style>
