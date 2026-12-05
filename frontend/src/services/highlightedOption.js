import { nextTick, watch } from 'vue'

/**
 * Liste déroulante d'une autocomplétion (PayeeAutocomplete,
 * CategoryAutocomplete) : garde l'option surlignée au clavier visible. La
 * liste a une hauteur bornée ; sans ce défilement, les flèches déplaçaient le
 * surlignage hors de vue après quelques options.
 *
 * `dropdownEl` : ref de l'élément qui défile ; `highlight` : source réactive
 * (ref ou getter) de l'option surlignée. L'option est repérée par la classe
 * `.highlighted`, posée par le composant.
 */
export function useHighlightedOptionVisible(dropdownEl, highlight) {
  watch(highlight, () => {
    nextTick(() => {
      dropdownEl.value?.querySelector('.highlighted')?.scrollIntoView({ block: 'nearest' })
    })
  })
}
