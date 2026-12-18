import { computed, ref } from 'vue'
import { needsCategory } from './categories'
import { dataStore } from './dataStore'
import { drillDownMatcher, hasSmoothedContribution } from './drillDown'
import { parseAmountQuery } from './search'
import { categoriesById, categoryLabelById } from './sharedData'
import { nextSort } from './tableSort'
import { buildSearchIndex, filterBySearch, filterByStatusAndPeriod } from './transactionFilters'
import { DEFAULT_TRANSACTION_SORT, TRANSACTION_SORT_DIRECTIONS, sortTransactions } from './transactionSort'

/**
 * Liste de la page Transactions : filtres, recherche et tri appliqués au cache
 * partagé. Chaque étape est un `computed` séparé, pour que la frappe dans la
 * recherche ne refasse que la dernière (voir transactionFilters.js).
 *
 * `filters` regroupe les refs que la barre d'outils et l'URL modifient.
 */
export function useTransactionList() {
  const filterAccount = ref(null)
  const filterMonth = ref(null)
  const filterYear = ref(null)
  const pendingOnly = ref(false)
  const uncategorizedOnly = ref(false)
  // Critères reçus du tableau de bord (clic sur un montant), voir services/drillDown.js.
  const drillDown = ref(null)
  const searchQuery = ref('')

  /**
   * Liste courante : le cache partagé (toutes les transactions, déjà triées
   * comme le backend trie la liste d'un compte), filtré ici sur le compte
   * choisi. Une seule source de données : une modification faite sous filtre
   * met aussi à jour la sidebar et le tableau de bord, et changer de compte
   * n'attend aucun appel réseau. Recalculé seulement quand le cache ou le
   * compte change, jamais à la frappe.
   */
  const transactions = computed(() => {
    const all = dataStore.state.transactions
    const accountId = filterAccount.value
    return accountId === null ? all : all.filter(t => t.accountId === accountId)
  })

  /** Années distinctes présentes dans la liste courante (compte filtré ou non), pour peupler le filtre Année. Recalculé uniquement quand la liste change, pas à chaque frappe. */
  const availableYears = computed(() => {
    const years = new Set()
    for (const t of transactions.value) {
      if (t.date) years.add(Number(t.date.slice(0, 4)))
    }
    return Array.from(years).sort((a, b) => b - a)
  })

  const hasSearch = computed(() => searchQuery.value.trim() !== '')

  /**
   * Recherche par montant avec operateur (">", "<", "=") : filtree localement
   * sur les transactions deja chargees (cache partage), comme la recherche
   * texte — resultat immediat, sans appel reseau ni attente a chaque frappe.
   */
  const amountQuery = computed(() => parseAmountQuery(searchQuery.value))

  const uncategorizedCount = computed(() =>
    transactions.value.filter(needsCategory).length
  )

  /**
   * Nom "brut" de la categorie (juste "Salaire", sans le prefixe parent ni
   * l'icone) par id — distinct de categoryLabelById (voir services/sharedData.js) : une recherche
   * exacte ("Salaire" entre guillemets) doit matcher ce nom precis, alors que
   * le libelle complet ("Traitements et salaires : Salaire") ne serait jamais
   * strictement egal a ce que l'utilisateur tape.
   */
  const categoryNameById = computed(() => {
    const map = new Map()
    for (const c of dataStore.state.categories) map.set(c.id, c.name)
    return map
  })

  /** Champs de recherche normalisés, recalculés seulement quand la liste change (voir services/transactionFilters.js). */
  const searchIndexById = computed(() =>
    buildSearchIndex(transactions.value, categoryLabelById.value, categoryNameById.value))

  /** Statut, critères du tableau de bord et mois / année : étape séparée, jamais refaite à la frappe. */
  const statusAndDateFiltered = computed(() => filterByStatusAndPeriod(transactions.value, {
    pendingOnly: pendingOnly.value,
    uncategorizedOnly: uncategorizedOnly.value,
    drillDownMatch: drillDown.value ? drillDownMatcher(transactions.value, drillDown.value, categoriesById.value) : null,
    month: filterMonth.value,
    year: filterYear.value
  }))

  /** Recherche texte (« Bouygues;29,99 », "CAF" exact) ou comparaison de montant (« > 100 »). */
  const filteredTransactions = computed(() =>
    filterBySearch(statusAndDateFiltered.value, searchQuery.value, amountQuery.value, searchIndexById.value))

  /**
   * Tri par clic sur les en-têtes Date / Tiers / Dépense / Revenu (voir
   * services/transactionSort.js). Calculé une fois par changement de filtre
   * ou de tri ; l'ordre par défaut (date décroissante) ne coûte rien.
   */
  const sort = ref(DEFAULT_TRANSACTION_SORT)
  const sortedTransactions = computed(() => sortTransactions(filteredTransactions.value, sort.value))

  function toggleSort(key) {
    sort.value = nextSort(sort.value, key, TRANSACTION_SORT_DIRECTIONS)
  }

  /** Vrai si la liste filtrée contient une transaction lissée sur 12 mois au tableau de bord (total différent du montant cliqué). */
  const drillDownHasSmoothed = computed(() =>
    !!drillDown.value && hasSmoothedContribution(transactions.value, drillDown.value, categoriesById.value)
  )

  return {
    filters: { searchQuery, pendingOnly, uncategorizedOnly, filterAccount, filterMonth, filterYear, drillDown },
    transactions, availableYears, uncategorizedCount, drillDownHasSmoothed,
    hasSearch, amountQuery, filteredTransactions,
    sort, toggleSort, sortedTransactions
  }
}
