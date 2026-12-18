<template>
  <div class="transactions-page" :style="stickyOffsetStyle">
    <div class="page-header">
      <div>
        <h1>Transactions</h1>
        <div class="subtitle">Historique des opérations — cliquez sur une ligne pour la modifier</div>
      </div>

      <div class="header-actions">
        <button
          class="btn secondary"
          :disabled="!sortedTransactions.length"
          :title="`Télécharger les ${sortedTransactions.length} transactions affichées au format CSV de HomeBank (réimportable)`"
          @click="exportCsv"
        >
          Exporter en CSV
        </button>
        <button class="btn" @click="openCreate" :disabled="!accounts.length">
          <Icon name="plus" size="sm" /> Nouvelle transaction
        </button>
      </div>
    </div>

    <TransactionsSubNav />

    <AccountSummaryBar
      v-if="selectedAccount"
      :account="selectedAccount"
      :balance="selectedAccountBalance"
      :pending-count="pendingCount"
      :oldest-pending-date="oldestPendingDate"
      :has-transactions="transactions.length > 0"
      @show-pending="pendingOnly = true"
    />

    <TransactionsToolbar
      ref="toolbarComponent"
      v-model:filter-account="filterAccount"
      v-model:filter-month="filterMonth"
      v-model:filter-year="filterYear"
      v-model:pending-only="pendingOnly"
      v-model:uncategorized-only="uncategorizedOnly"
      v-model:search-query="searchQuery"
      :accounts="accounts"
      :available-years="availableYears"
      :pending-count="pendingCount"
      :uncategorized-count="uncategorizedCount"
      :validating="validating"
      :deleting-pending="deletingPending"
      :drill-down="drillDown"
      :drill-down-has-smoothed="drillDownHasSmoothed"
      :found-count="amountQuery ? filteredTransactions.length : null"
      @validate-all="validateAll"
      @delete-pending="deletePending"
      @clear-drill-down="clearDrillDown"
    />

    <TransactionSelectionBar
      :count="selectedIds.size"
      :total="selectedTotal"
      :deleting="deletingSelection"
      @edit="openBulkEdit"
      @delete="deleteSelected"
      @clear="clearSelection"
    />

    <TransactionsTable
      v-if="filteredTransactions.length"
      :rows="pagedTransactions"
      :month-headers="monthHeaders"
      :sort="sort"
      :editing-id="editingId"
      :selected-ids="selectedIds"
      :all-selected="allPagedSelected"
      :running-balances="runningBalances"
      :accounts="accounts"
      :payees="payees"
      :payee-index="payeeByNormalizedName"
      @sort="toggleSort"
      @toggle-select-all="toggleSelectAllPaged"
      @start-edit="startEdit"
      @cancel-edit="cancelEdit"
      @confirm-edit="confirmEdit"
      @toggle-validated="toggleValidated"
      @toggle-periodic="togglePeriodic"
      @toggle-exceptional="toggleExceptional"
      @toggle-select="toggleSelect"
      @remove="remove"
      @split="openSplit"
      @duplicate="duplicateTransaction"
    />

    <div v-if="filteredTransactions.length" class="scroll-status">
      <span class="text-hint">
        {{ pagedTransactions.length }} / {{ pluralize(filteredTransactions.length, 'transaction affichée', 'transactions affichées') }}
      </span>
      <!-- Sentinelle observée pour charger le lot suivant en approchant du bas (voir loadMoreObserver) : rootMargin la declenche avant d'etre reellement visible, pour un chargement fluide pendant le scroll. -->
      <div v-if="hasMoreToShow" ref="loadMoreSentinel" class="load-more-sentinel">Chargement…</div>
    </div>

    <div v-else-if="!transactionsLoaded && loadFailed" class="empty-state">
      Transactions indisponibles tant que le serveur ne répond pas.
    </div>
    <SkeletonRows v-else-if="!transactionsLoaded" label="Chargement des transactions…" :columns="['3%', '10%', '10%', '16%', '20%', '18%', '9%']" :rows="10" />
    <div v-else class="empty-state">
      <span>{{ emptyListMessage }}</span>
      <button v-if="accounts.length && hasSearch" type="button" class="btn secondary" @click="searchQuery = ''">Effacer la recherche</button>
      <div v-else-if="!accounts.length" class="empty-state-actions">
        <RouterLink class="btn" :to="NEW_ACCOUNT_ROUTE">Créer un compte</RouterLink>
      </div>
      <div v-else-if="!hasAnyTransaction" class="empty-state-actions">
        <RouterLink class="btn" to="/import">Importer un relevé</RouterLink>
        <button v-if="entryAccounts.length" type="button" class="btn secondary" @click="openCreate()">Nouvelle transaction</button>
      </div>
    </div>

    <TransactionCreateModal
      v-if="newTransactionDraft"
      :draft="newTransactionDraft"
      :accounts="entryAccounts"
      :payees="payees"
      :payee-index="payeeByNormalizedName"
      :categories="flatCategories"
      :saving="creating"
      @close="newTransactionDraft = null"
      @submit="save"
    />

    <TransactionBulkEditModal
      v-if="showBulkEditModal"
      :count-label="selectedCountLabel"
      :categories="flatCategories"
      :payees="payees"
      :saving="bulkSaving"
      @close="showBulkEditModal = false"
      @submit="saveBulkEdit"
    />

    <TransactionSplitModal
      v-if="splitTransaction"
      :transaction="splitTransaction"
      :categories="flatCategories"
      :saving="splitSaving"
      :error="splitError"
      @close="closeSplitModal"
      @submit="saveSplit"
    />

    <UndoBar :action="lastAction" :undoing="undoing" :raised="selectedIds.size > 0" @undo="runLastAction" />
  </div>
</template>

<script setup>
import { notify } from '../services/feedback'
import { useLastAction } from '../services/lastAction'
import UndoBar from '../components/UndoBar.vue'
import { ref, computed, watch, nextTick } from 'vue'
import { TransactionsAPI } from '../services/api'
import { dataStore } from '../services/dataStore'
import { restorationSnapshots } from '../services/undoRestore'
import { indexPayeesByName } from '../services/payee'
import TransactionsTable from '../components/TransactionsTable.vue'
import TransactionCreateModal from '../components/TransactionCreateModal.vue'
import TransactionSelectionBar from '../components/TransactionSelectionBar.vue'
import TransactionBulkEditModal from '../components/TransactionBulkEditModal.vue'
import TransactionSplitModal from '../components/TransactionSplitModal.vue'
import { useRowSelection } from '../services/rowSelection'
import { isChronologicalSort } from '../services/transactionSort'
import TransactionsToolbar from '../components/TransactionsToolbar.vue'
import SkeletonRows from '../components/SkeletonRows.vue'
import { monthHeadersByIndex, summarizeByMonth } from '../services/monthGroups'
import Icon from '../components/Icon.vue'
import TransactionsSubNav from './TransactionsSubNav.vue'
import AccountSummaryBar from '../components/AccountSummaryBar.vue'
import { pluralize, toLocalIsoDate } from '../services/format'
import { downloadCsv, safeFileName, transactionsToCsv } from '../services/csvExport'
import { activeAccounts, runningBalanceById } from '../services/accounts'
import { refreshAfterSavedAction } from '../services/errors'
import { accountsById, categoriesById, flatCategories, useSharedDataOnMount } from '../services/sharedData'
import { useProgressiveList } from '../services/progressiveList'
import { useElementHeight } from '../services/elementHeight'
import { useTransactionList } from '../services/transactionList'
import { useTransactionCreation } from '../services/transactionCreation'
import { useTransactionBulkActions } from '../services/transactionBulkActions'
import { useTransactionSplit } from '../services/transactionSplit'
import { useTransactionRowActions } from '../services/transactionRowActions'
import { useTransactionsRouteQuery } from '../services/transactionsRouteQuery'
import { routeAction, useRouteActions } from '../services/routeActions'

/*
 * Barre de filtres collée en haut pendant le défilement (voir
 * TransactionsToolbar.vue) : l'en-tête du tableau et les intertitres de mois,
 * eux aussi collants, se placent juste en dessous grâce à la variable
 * --tx-toolbar-height. Sa hauteur varie (passage sur deux lignes en écran
 * étroit) : un ResizeObserver la tient à jour, sans aucun calcul au scroll.
 */
const toolbarComponent = ref(null)
const toolbarEl = computed(() => toolbarComponent.value?.$el ?? null)
const toolbarHeight = useElementHeight(toolbarEl)
const stickyOffsetStyle = computed(() => ({ '--tx-toolbar-height': `${toolbarHeight.value}px` }))

/** Filtres, recherche et tri (voir services/transactionList.js). */
const {
  filters, transactions, availableYears, uncategorizedCount, drillDownHasSmoothed,
  hasSearch, amountQuery, filteredTransactions, sort, toggleSort, sortedTransactions
} = useTransactionList()
const { searchQuery, pendingOnly, uncategorizedOnly, filterAccount, filterMonth, filterYear, drillDown } = filters

// Donnees issues du cache partage (deja precharge au demarrage de l'app,
// voir App.vue / dataStore.js) : s'affichent instantanement sans attendre
// de nouvel appel reseau.
const accounts = computed(() => dataStore.state.accounts)
// Comptes proposés pour une nouvelle transaction : jamais un compte archivé
// (refusé par le backend, voir ServiceCompte#ensureNotArchived).
const entryAccounts = computed(() => activeAccounts(accounts.value))
const transactionsLoaded = computed(() => dataStore.state.loaded.transactions && dataStore.state.loaded.accounts)
const loadFailed = computed(() => dataStore.state.loadFailed)
const payees = computed(() => dataStore.state.payees)

/** Annulation de la dernière action (voir services/lastAction.js et UndoBar.vue). */
const { lastAction, undoing, setLastAction, runLastAction } = useLastAction()

/** Copies d'un lot de transactions sur le point d'etre supprimees, pour « Annuler » (voir services/undoRestore.js). */
function snapshotsBeforeDeletion(transactionsToDelete) {
  return restorationSnapshots(transactionsToDelete, dataStore.state.transactions)
}

function offerRestore(label, snapshots) {
  setLastAction(label, async () => {
    await TransactionsAPI.restore(snapshots)
    await load()
  }, { retryable: true })
}

/** Nouvelle transaction, vierge ou dupliquée (fenêtre TransactionCreateModal.vue). */
const { newTransactionDraft, openCreate, duplicateTransaction, save, creating } =
  useTransactionCreation({ entryAccounts, filterAccount, load, setLastAction })

/** Édition en ligne, suppression et bascules d'une seule transaction (voir services/transactionRowActions.js). */
const {
  editingId, startEdit, cancelEdit, confirmEdit, remove, togglePeriodic, toggleExceptional, toggleValidated
} = useTransactionRowActions({
  transactions,
  visibleRows: () => pagedTransactions.value,
  load,
  setLastAction,
  offerRestore,
  snapshotsBeforeDeletion
})

/**
 * Sélection multiple (cases à cocher) pour l'édition et la suppression en
 * masse (voir services/rowSelection.js). Persiste volontairement à travers
 * les filtres : on peut cocher sur plusieurs recherches ; seuls « Désélectionner
 * tout », Échap ou une action de masse réussie la vident. Lignes affichées lues
 * à la demande : la liste progressive (pagedTransactions) est déclarée plus bas.
 */
const {
  selectedIds,
  lastSelectedId,
  toggleSelect,
  clearSelection,
  allVisibleSelected: allPagedSelected,
  toggleSelectAllVisible: toggleSelectAllPaged,
  selectedTotal,
  selectedRows: selectedTransactionsSnapshot
} = useRowSelection(computed(() => pagedTransactions.value), () => dataStore.state.transactions, {
  // Échap annule d'abord l'édition d'une ligne.
  escapeBlocked: () => editingId.value !== null
})
const selectedCountLabel = computed(() => pluralize(selectedIds.value.size, 'transaction', 'transactions'))

/** Compte filtré (en-tête AccountSummaryBar), null sur « Tous les comptes ». */
const selectedAccount = computed(() => (filterAccount.value != null ? accountsById.value.get(filterAccount.value) ?? null : null))
const selectedAccountBalance = computed(() => Number(dataStore.state.balances[filterAccount.value] ?? 0))

/** Date de la plus ancienne opération en attente du compte filtré (comparaison de dates ISO). */
const oldestPendingDate = computed(() => {
  let oldest = null
  for (const t of transactions.value) {
    if (!t.validated && t.date && (oldest === null || t.date < oldest)) oldest = t.date
  }
  return oldest
})

/**
 * Exporte les transactions affichées (filtres, recherche et tri compris,
 * toutes pages confondues) au format CSV de HomeBank, réimportable (voir
 * services/csvExport.js). Le nom du fichier reprend le compte filtré.
 */
function exportCsv() {
  if (!sortedTransactions.value.length) {
    notify('Aucune transaction à exporter avec les filtres actuels.', 'warning')
    return
  }
  const accountName = filterAccount.value != null ? accountsById.value.get(filterAccount.value)?.name : null
  const fileName = safeFileName(`transactions ${accountName ?? 'tous comptes'} ${toLocalIsoDate(new Date())}`) + '.csv'
  const csv = transactionsToCsv(sortedTransactions.value, { categoriesById: categoriesById.value, accountsById: accountsById.value })
  downloadCsv(fileName, csv)
  notify(`${pluralize(sortedTransactions.value.length, 'transaction exportée', 'transactions exportées')}.`, 'success')
}

/**
 * Chargement progressif au scroll cote client (voir services/progressiveList.js) :
 * avec un historique de plusieurs milliers de transactions, rendre TOUTES
 * les lignes filtrees a chaque frappe (un composant TransactionRow par
 * ligne) rendait la recherche inutilisable. Lots de 50 lignes (~2-3 ecrans) :
 * 100 lignes rendaient encore la frappe perceptiblement lente (50-100 ms
 * mesures sur ~4 000 transactions).
 */
const {
  visibleItems: pagedTransactions,
  hasMore: hasMoreToShow,
  sentinel: loadMoreSentinel,
  reset: resetVisibleTransactions,
  revealIndex: revealTransactionIndex
} = useProgressiveList(sortedTransactions, { pageSize: 50 })

/**
 * Intertitres de mois : totaux calculés sur TOUTE la liste filtrée (pas
 * seulement le lot affiché), une fois par changement de filtre — jamais
 * recalculés ligne par ligne au rendu.
 */
const monthSummaries = computed(() => summarizeByMonth(filteredTransactions.value))

/** Intertitres par index de ligne du lot affiché : seulement en ordre chronologique (sinon les mois s'entremêlent). */
const monthHeaders = computed(() =>
  isChronologicalSort(sort.value) ? monthHeadersByIndex(pagedTransactions.value, monthSummaries.value) : new Map()
)

/** Base sans aucune opération (premier lancement) : la page vide propose d'importer ou de saisir. */
const hasAnyTransaction = computed(() => dataStore.state.transactions.length > 0)
const NEW_ACCOUNT_ROUTE = routeAction('/accounts', 'new-account')

const emptyListMessage = computed(() => {
  if (!accounts.value.length) return "Créez d'abord un compte pour ajouter des transactions."
  if (hasSearch.value) return 'Aucune transaction ne correspond à cette recherche.'
  if (!hasAnyTransaction.value) return 'Aucune opération pour l\'instant : importez le relevé téléchargé depuis votre banque, ou saisissez une opération.'
  return 'Aucune transaction pour ce filtre.'
})

/**
 * Etend le lot rendu pour que la transaction cochee `id` (voir
 * lastSelectedId) fasse partie du lot actuellement rendu, puis fait defiler
 * la ligne correspondante jusqu'au centre de l'ecran une fois le DOM a jour
 * — pour la retrouver avec les transactions voisines visibles autour d'elle.
 * Si la transaction n'est plus dans la liste filtree courante (ex : filtre
 * "À traiter" actif et transaction validee), retombe simplement sur le
 * premier lot.
 */
function scrollToSelectedTransaction(id) {
  const index = sortedTransactions.value.findIndex(t => t.id === id)
  if (!revealTransactionIndex(index)) {
    resetVisibleTransactions()
    return
  }
  nextTick(() => {
    document.querySelector(`tr[data-transaction-id="${id}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
}

// Revenir au premier lot des qu'un filtre change le resultat, pour ne jamais
// rester bloque sur un decompte devenu incoherent avec la nouvelle liste —
// sauf quand la recherche vient tout juste de se fermer (texte redevenu
// vide) alors qu'une transaction est cochee : on se repositionne alors sur
// elle plutot que de revenir au debut (voir scrollToSelectedTransaction
// ci-dessus).
watch(
  [searchQuery, filterAccount, filterMonth, filterYear, pendingOnly, uncategorizedOnly, drillDown, sort],
  ([newSearch], [oldSearch]) => {
    const searchJustClosed = !!(oldSearch && oldSearch.trim()) && !(newSearch && newSearch.trim())
    if (searchJustClosed && lastSelectedId.value) {
      scrollToSelectedTransaction(lastSelectedId.value)
      return
    }
    resetVisibleTransactions()
  }
)

/**
 * Colonne « Solde » : seulement quand la liste est filtrée sur un compte (un
 * solde cumulé mélangeant plusieurs comptes n'aurait pas de sens). Calculé
 * sur tout l'historique du compte, indépendamment de la période, de la
 * recherche et du tri affichés ; recalculé seulement quand le cache ou le
 * compte change, jamais à la frappe.
 */
const runningBalances = computed(() =>
  selectedAccount.value ? runningBalanceById(dataStore.state.transactions, selectedAccount.value) : null
)

/** Validation et suppression des transactions en attente, édition et suppression des transactions cochées. */
const {
  pendingCount,
  showBulkEditModal, bulkSaving, openBulkEdit, saveBulkEdit,
  validating, validateAll,
  deletingPending, deletePending,
  deletingSelection, deleteSelected
} = useTransactionBulkActions({
  transactions,
  filterAccount,
  accountsById,
  selection: { selectedIds, clearSelection, selectedRows: selectedTransactionsSnapshot },
  load,
  setLastAction,
  offerRestore,
  snapshotsBeforeDeletion
})

/** Division d'une transaction en deux (saisie : TransactionSplitModal.vue). */
const { splitTransaction, splitSaving, splitError, openSplit, closeSplitModal, saveSplit } =
  useTransactionSplit({ load, setLastAction })

/**
 * Recharge le cache partagé après une modification (l'affichage courant reste
 * visible pendant ce temps), soldes des comptes compris (voir dataStore.js).
 * Le filtre compte s'applique ensuite seul, voir `transactions`. Les tiers
 * suivent : une saisie peut en créer un, une suppression en retirer un devenu
 * orphelin, et l'autocomplétion doit le refléter tout de suite. Un échec
 * n'est pas propagé (voir refreshAfterSavedAction).
 */
function load() {
  return refreshAfterSavedAction(() => Promise.all([dataStore.refreshTransactions(), dataStore.refreshPayees()]))
}

/**
 * Categorisation automatique par tiers : un tiers connu (page "Tiers") peut
 * avoir une seule categorie par defaut (Tiers#category cote backend). Quand
 * l'utilisateur saisit/selectionne un tiers reconnu dans le formulaire, ce
 * champ est rempli avec la categorie par defaut du tiers — y COMPRIS si une
 * categorie etait deja renseignee (ex : deja pre-remplie a tort par un tiers
 * homonyme avant la desambiguisation par montant, voir
 * services/payee.js#findPayeeByName) : c'est le fait de choisir/changer explicitement le tiers qui
 * declenche la mise a jour, jamais un rafraichissement en arriere-plan.
 * Ce pre-remplissage est desormais la SEULE source de la categorie par
 * defaut du tiers : le backend (ServiceTransaction#applyPayload) applique la
 * categorie du payload telle quelle, y compris null (transaction rendue non
 * categorisee) — il ne la reapplique plus depuis le tiers, sans quoi effacer
 * volontairement la categorie d'une transaction deja categorisee (bouton ✕ de
 * CategoryAutocomplete) etait silencieusement annule des que son tiers avait
 * une categorie par defaut.
 *
 * Index des tiers par nom normalise, memoise (recalcule uniquement quand la
 * liste des tiers change, pas a chaque frappe) : evite un scan lineaire de
 * tous les tiers a chaque caractere tape dans le champ Tiers. Les homonymes
 * sont departages par montant, voir services/payee.js#findPayeeByName.
 */
const payeeByNormalizedName = computed(() => indexPayeesByName(payees.value))

/** Paramètres d'URL : recherche, filtres et critères du tableau de bord (voir services/transactionsRouteQuery.js). */
const { applyRouteQuery, clearDrillDown } = useTransactionsRouteQuery({
  filters,
  isLoaded: () => dataStore.state.loaded.transactions
})

/**
 * Page prête : données chargées et paramètres d'URL appliqués. Les actions
 * de la palette l'attendent, pour exporter avec les filtres de l'URL et ne
 * pas ouvrir la création avant de connaître les comptes. Jamais résolue si
 * le chargement échoue (l'erreur est déjà affichée) : l'action n'a pas lieu.
 */
let markPageReady
const pageReady = new Promise(resolve => { markPageReady = resolve })

// Données du cache partagé (instantané si le préchargement de l'application
// est terminé), puis paramètres d'URL appliqués.
useSharedDataOnMount(() => {
  applyRouteQuery()
  markPageReady()
})

/** Actions lancées depuis la palette de commandes (Ctrl+K) ou la touche N, voir services/routeActions.js. */
function afterPageReady(action) {
  return async () => {
    await pageReady
    await nextTick()
    action()
  }
}

useRouteActions({
  'new-transaction': afterPageReady(() => {
    if (entryAccounts.value.length) openCreate()
  }),
  'export-csv': afterPageReady(exportCsv)
})
</script>

<style scoped>
/* Sous la barre de filtres collante (hauteur + son écart de 14 px avec le tableau). */
.transactions-page {
  --tx-sticky-top: calc(var(--tx-toolbar-height, 0px) + 14px);
}

/* Place sous la barre de sélection flottante (TransactionSelectionBar.vue) pour ne pas masquer les dernières lignes. */
.transactions-page:has(.bulk-bar) { padding-bottom: 72px; }

.scroll-status {
  margin-top: 12px;
}

/* -----------------------------------------------------------------------
   HomeBank — itération 2 : écran Transactions
   Refonte de présentation uniquement : aucun changement aux filtres,
   événements, appels API, édition inline ou pagination.
   ----------------------------------------------------------------------- */
.transactions-page .page-header {
  align-items: center;
  margin-bottom: 18px;
}

.transactions-page .page-header h1 {
  letter-spacing: -0.035em;
}

/* Mobile : la barre de filtres défile normalement (voir TransactionsToolbar.vue),
   l'en-tête du tableau n'a donc plus à se placer sous elle. */
@media (max-width: 760px) {
  .transactions-page {
    --tx-toolbar-height: 0px !important;
  }
}

.transactions-page .scroll-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 34px;
  padding: 0 4px;
}

@media (max-width: 700px) {
  .transactions-page .page-header {
    align-items: flex-start;
    gap: 12px;
  }
}
</style>
