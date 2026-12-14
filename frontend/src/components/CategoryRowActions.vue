<template>
  <div class="cat-actions hover-actions" @click.stop>
    <RouterLink class="icon-btn" :to="transactionsLink" title="Voir les transactions de cette catégorie" :aria-label="`Voir les transactions de ${categoryRef}`"><Icon name="transactions" /></RouterLink>
    <button v-if="canAddChild" class="icon-btn" title="Ajouter une sous-catégorie" :aria-label="`Ajouter une sous-catégorie à ${categoryRef}`" @click="emit('add-child', category)"><Icon name="plus" /></button>
    <button class="icon-btn" :class="{ on: category.annualized }" :aria-pressed="!!category.annualized" :title="annualToggleTitle" :aria-label="`Catégorie annuelle (lissée sur 12 mois) : ${category.name}`" @click="emit('toggle-annualized', category)"><Icon name="calendar" /></button>
    <button class="icon-btn" :title="visibilityLabel" :aria-label="visibilityAriaLabel" @click="emit('toggle-hidden', category)"><Icon :name="category.hidden ? 'eye' : 'eyeOff'" /></button>
    <button class="icon-btn danger" title="Supprimer cette catégorie" :aria-label="`Supprimer ${categoryRef}`" @click="emit('remove', category)"><Icon name="trash" /></button>
  </div>
</template>

<script setup>
/**
 * Boutons d'action d'une ligne de la page Catégories (racine, sous-catégorie
 * ou catégorie masquée), visibles au survol ou au focus de la ligne.
 */
import { computed } from 'vue'
import Icon from './Icon.vue'
import { hasId } from '../services/emitValidators'

const props = defineProps({
  category: { type: Object, required: true },
  /** Lien vers la page Transactions filtrée sur cette catégorie. */
  transactionsLink: { type: Object, required: true },
  /** Bouton « Ajouter une sous-catégorie » : seulement sur une racine visible. */
  canAddChild: { type: Boolean, default: false }
})

// Chaque action porte la catégorie de la ligne (voir hasId).
const emit = defineEmits({
  'add-child': hasId,
  'toggle-annualized': hasId,
  'toggle-hidden': hasId,
  remove: hasId
})

const annualToggleTitle = computed(() => (props.category.annualized
  ? 'Catégorie annuelle : lissée sur 12 mois dans les rapports (cliquer pour désactiver)'
  : 'Lisser sur 12 mois dans les rapports (ex : taxe foncière, assurance annuelle)'))

/**
 * Catégorie désignée dans le nom accessible de chaque bouton : sans elle,
 * un lecteur d'écran listait 14 « Supprimer cette catégorie » identiques.
 * Les infobulles (title), affichées à côté de la ligne, restent courtes.
 */
const categoryRef = computed(() => `la catégorie ${props.category.name}`)

const visibilityLabel = computed(() => (props.category.hidden ? 'Réafficher cette catégorie' : 'Masquer cette catégorie'))
const visibilityAriaLabel = computed(() => `${props.category.hidden ? 'Réafficher' : 'Masquer'} ${categoryRef.value}`)
</script>

<style scoped>
/* Toujours sur la ligne du nom (coupé par « … » s'il manque de place, voir
   Categories.vue) : invisibles hors survol, ces boutons gardaient
   leur place, et repassés à la ligne ils doublaient la hauteur de la ligne. */
.cat-actions {
  display: flex;
  flex-shrink: 0;
  gap: 6px;
  justify-content: flex-end;
}
</style>
