<template>
  <span class="money"><span class="money-main">{{ main }}</span><span class="money-cents">{{ cents }}</span></span>
</template>

<script setup>
import { computed } from 'vue'
import { DEFAULT_CURRENCY, currencyFormatter } from '../services/format'

/**
 * Montant avec les centimes (et le symbole) atténués : l'œil lit d'abord
 * l'ordre de grandeur, comme sur les apps bancaires récentes. Même formatage
 * fr-FR que formatAmount (services/format.js), dans la devise du compte.
 */
const props = defineProps({
  value: { type: Number, default: 0 },
  currency: { type: String, default: DEFAULT_CURRENCY }
})

const split = computed(() => {
  const parts = currencyFormatter(props.currency).formatToParts(props.value || 0)
  const i = parts.findIndex(p => p.type === 'decimal')
  // Devise sans centimes (ex : JPY) : pas de séparateur décimal, tout est « principal ».
  if (i < 0) return { main: parts.map(p => p.value).join(''), cents: '' }
  return {
    main: parts.slice(0, i).map(p => p.value).join(''),
    cents: parts.slice(i).map(p => p.value).join('')
  }
})
const main = computed(() => split.value.main)
const cents = computed(() => split.value.cents)
</script>

<style scoped>
/* Centimes atténués par la graisse, pas par l'opacité : à 0,68 ils tombaient
   à 3,2:1 sur fond clair, sous le seuil WCAG AA (4,5:1) visé par le projet
   (voir --text-faint dans tokens.css et la même règle dans CategoryChip.vue). */
.money-cents {
  font-weight: 400;
}
</style>
