<template>
  <th :aria-sort="ariaSortOf(sort, sortKey)">
    <button type="button" class="sort-header" :title="title || undefined" @click="emit('sort', sortKey)">
      {{ label }} <Icon :name="sortIconOf(sort, sortKey)" size="sm" />
    </button>
  </th>
</template>

<script setup>
/**
 * En-tête de colonne triable (listes Transactions et Tiers) : clic pour trier,
 * flèche du sens actif, aria-sort pour les lecteurs d'écran. Le calcul du tri
 * suivant reste à la page (sens par défaut propre à chaque colonne).
 */
import Icon from './Icon.vue'
import { ariaSortOf, sortIconOf } from '../services/tableSort'

defineProps({
  /** Tri courant { key, dir }, null = ordre d'origine. */
  sort: { type: Object, default: null },
  sortKey: { type: String, required: true },
  label: { type: String, required: true },
  title: { type: String, default: null }
})

const emit = defineEmits({
  sort: key => typeof key === 'string'
})
</script>
