import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DRILL_DOWN_QUERY_KEYS, parseDrillDown } from './drillDown'

/**
 * Paramètres d'URL de la page Transactions (liens internes, palette Ctrl+K,
 * tableau de bord) :
 * - search=<t>   : pré-remplit la recherche (retiré de l'URL dès qu'elle change) ;
 * - pending=1 / uncategorized=1 : active « À traiter » / « Sans catégorie » ;
 * - account=<id> : filtre sur ce compte ;
 * - critères du tableau de bord (voir drillDown.js) : remplacent le filtre mois/année.
 * Les actions ponctuelles (nouvelle transaction, export CSV) passent par
 * `?action=`, comme sur les autres pages (voir routeActions.js).
 *
 * - `filters` : refs { searchQuery, pendingOnly, uncategorizedOnly, filterAccount, filterMonth, filterYear, drillDown } ;
 * - `isLoaded()` : vrai une fois les transactions chargées. Avant, seul
 *   l'appel explicite d'`applyRouteQuery` au montage (après chargement) compte.
 */
export function useTransactionsRouteQuery({ filters, isLoaded }) {
  const route = useRoute()
  const router = useRouter()
  const { searchQuery, pendingOnly, uncategorizedOnly, filterAccount, filterMonth, filterYear, drillDown } = filters

  function replaceQueryWithout(keys) {
    const rest = { ...route.query }
    for (const key of keys) delete rest[key]
    router.replace({ query: rest })
  }

  /**
   * Réappliqué à chaque changement de query : la page n'est pas remontée
   * quand on y navigue alors qu'elle est déjà affichée. Ne fait qu'activer
   * des filtres, jamais en désactiver (sauf la période, remplacée par celle
   * du tableau de bord).
   */
  function applyRouteQuery(query = route.query) {
    if (typeof query.search === 'string') searchQuery.value = query.search
    if (query.uncategorized) uncategorizedOnly.value = true
    drillDown.value = parseDrillDown(query)
    if (drillDown.value) {
      filterMonth.value = null
      filterYear.value = null
    }
    if (query.pending) pendingOnly.value = true
    const accountId = query.account ? Number(query.account) : null
    if (accountId) filterAccount.value = accountId
  }

  /** Retire le filtre du tableau de bord (et « Sans catégorie » qu'il avait activé) : retour à la liste complète. */
  function clearDrillDown() {
    if (route.query.uncategorized && drillDown.value) uncategorizedOnly.value = false
    drillDown.value = null
    replaceQueryWithout(DRILL_DOWN_QUERY_KEYS)
  }

  watch(() => route.query, (query) => {
    if (isLoaded()) applyRouteQuery(query)
  })

  // ?search= ne sert qu'à pré-remplir : dès que la recherche est modifiée ou
  // effacée, on le retire de l'URL pour qu'un rechargement ne la remette pas.
  watch(searchQuery, (query) => {
    if (route.query.search === undefined || query === route.query.search) return
    replaceQueryWithout(['search'])
  })

  return { applyRouteQuery, clearDrillDown }
}
