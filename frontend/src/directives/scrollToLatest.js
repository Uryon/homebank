/**
 * Directive v-scroll-to-latest, posée sur le conteneur qui défile
 * horizontalement d'un tableau mensuel (tableau de bord, voir
 * MonthlyAnalysisTables.vue) : amène la vue sur les mois les plus récents,
 * à droite. Sans elle, le tableau s'ouvrait sur les mois les plus anciens et
 * cachait les plus récents sous les colonnes de synthèse figées.
 *
 * Valeur : clé de la période affichée (ex : dernier mois). Le défilement a
 * lieu quand le tableau devient visible (affichage, section dépliée) et quand
 * la période change ; un défilement manuel est ensuite respecté.
 *
 * Seulement sur grand écran (WIDE_SCREEN), là où les colonnes de synthèse
 * sont figées à droite : sur petit écran, la fin du tableau ne montre que ces
 * colonnes, le début (catégorie + premiers mois) reste plus lisible.
 */
export const WIDE_SCREEN = '(min-width: 1100px)'

export function scrollToLatest(el, matchMedia = globalThis.matchMedia) {
  if (!matchMedia?.(WIDE_SCREEN).matches) return
  el.scrollLeft = el.scrollWidth
}

export const vScrollToLatest = {
  mounted(el) {
    let visible = false
    const observer = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
        const nowVisible = el.clientWidth > 0
        if (nowVisible && !visible) scrollToLatest(el)
        visible = nowVisible
      })
      : null
    observer?.observe(el)
    el._scrollToLatestObserver = observer
  },

  updated(el, binding) {
    if (binding.value !== binding.oldValue) scrollToLatest(el)
  },

  unmounted(el) {
    el._scrollToLatestObserver?.disconnect()
  }
}
