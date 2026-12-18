<template>
  <div class="payees-page">
    <div class="page-header">
      <div>
        <h1>Tiers</h1>
        <div class="subtitle">Cliquez sur un tiers pour le modifier — catégorisation automatique à l'import</div>
      </div>
      <div class="header-actions">
        <span class="label-with-help">
          <button
            class="btn secondary"
            :disabled="autoCategorizing"
            @click="runAutoCategorize"
          >
            {{ autoCategorizing ? 'Catégorisation…' : 'Catégoriser automatiquement' }}
          </button>
          <InfoTip label="catégoriser automatiquement">
            Donne une catégorie à chaque tiers qui n'en a pas, quand toutes ses opérations déjà classées
            sont dans la même catégorie, puis l'applique à ses opérations encore sans catégorie.
            Une catégorie déjà choisie n'est jamais modifiée.
          </InfoTip>
        </span>
        <button class="btn" @click="openCreate"><Icon name="plus" size="sm" /> Nouveau tiers</button>
      </div>
    </div>

    <div class="toolbar">
      <div class="form-field">
        <span class="label-with-help">
          <label for="payees-search">Recherche</label>
          <InfoTip label="recherche">Tapez un nom, un motif, une catégorie ou un montant. Plusieurs critères séparés par <code>;</code> doivent tous correspondre (ex : <code>Bouygues;29,99</code>). Entre guillemets, le critère doit correspondre exactement au lieu de simplement être contenu (ex : <code>"CAF"</code>).</InfoTip>
        </span>
        <input id="payees-search" v-model="searchQuery" class="toolbar-search" placeholder='Ex : Bouygues;29,99 ou "CAF"' />
      </div>

      <div class="form-field toolbar-action">
        <button
          class="btn"
          :class="{ secondary: !withoutCategoryOnly }"
          @click="withoutCategoryOnly = !withoutCategoryOnly"
          :title="withoutCategoryOnly ? 'Revenir à tous les tiers' : 'N\'afficher que les tiers sans catégorie associée'"
        >
          Sans catégorie ({{ withoutCategoryCount }})
        </button>
      </div>

      <div class="form-field toolbar-action">
        <button
          class="btn"
          :class="{ secondary: !unusedOnly }"
          @click="unusedOnly = !unusedOnly"
          :title="unusedOnly ? 'Revenir à tous les tiers' : 'N\'afficher que les tiers sans aucune transaction (supprimables)'"
        >
          Inutilisés ({{ unusedCount }})
        </button>
      </div>

      <div v-if="selectedIds.length >= 2" class="form-field toolbar-action">
        <button class="btn" @click="openMergeModal">
          Fusionner ({{ selectedIds.length }} sélectionnés)
        </button>
      </div>
      <div v-if="selectedIds.length > 0 && selectionIsUnused" class="form-field toolbar-action">
        <button class="btn danger" :disabled="removingSelection" @click="removeSelected">
          {{ removingSelection ? 'Suppression…' : `Supprimer (${selectedIds.length})` }}
        </button>
      </div>
      <div v-if="selectedIds.length > 0" class="form-field toolbar-action">
        <button class="btn secondary" @click="clearSelection">Annuler la sélection</button>
      </div>
    </div>

    <div v-if="autoCategorizeResult" class="auto-categorize-result">
      <span>
        {{ pluralize(autoCategorizeResult.payeesUpdated, 'tiers catégorisé', 'tiers catégorisés') }}, {{ pluralize(autoCategorizeResult.transactionsUpdated, 'transaction mise', 'transactions mises') }} à jour.
      </span>
      <button type="button" class="auto-categorize-result-close" title="Fermer" aria-label="Fermer ce message" @click="autoCategorizeResult = null"><Icon name="x" size="sm" /></button>
    </div>

    <div v-if="cleanupItems.length" class="cleanup-notice">
      <span>{{ cleanupNotice }}</span>
      <button type="button" class="btn secondary" @click="showCleanupModal = true">Voir l'aperçu</button>
    </div>

    <div class="table-scroll" v-if="filteredPayees.length">
      <PayeesTable
        v-model:selected-ids="selectedIds"
        :payees="visiblePayees"
        :usage="payeeUsage"
        :sort="sort"
        :editing="editing"
        :all-selected="allFilteredSelected"
        :suggestions="suggestionByPayeeId"
        :applying-suggestion-id="applyingSuggestionId"
        @sort="toggleSort"
        @toggle-select-all="toggleAllIn(filteredPayeeIds)"
        @apply-suggestion="applySuggestion"
        @remove="remove"
      />
      <div v-if="hasMorePayees" ref="payeesSentinel" class="load-more-sentinel">Chargement…</div>
    </div>
    <div v-else-if="!payeesLoaded && loadFailed" class="empty-state">
      Tiers indisponibles tant que le serveur ne répond pas.
    </div>
    <SkeletonRows v-else-if="!payeesLoaded" label="Chargement des tiers…" :columns="['4%', '20%', '24%', '8%', '28%']" />
    <div v-else class="empty-state">
      <span>{{ emptyListMessage }}</span>
      <button v-if="hasSearch" type="button" class="btn secondary" @click="searchQuery = ''">Effacer la recherche</button>
    </div>

    <PayeeCreateModal
      v-if="newPayeeDraft"
      :initial="newPayeeDraft"
      :categories="flatCategories"
      :saving="creatingPayee"
      @save="save"
      @cancel="newPayeeDraft = null"
    />

    <PayeeMergeModal
      v-if="showMergeModal"
      :payees="selectedPayeeObjects"
      :confirming="merging"
      @confirm="confirmMerge"
      @cancel="showMergeModal = false"
    />

    <PayeeCleanupModal
      v-if="showCleanupModal"
      :items="cleanupItems"
      :confirming="cleaning"
      @confirm="confirmCleanup"
      @cancel="showCleanupModal = false"
    />

    <UndoBar :action="lastAction" :undoing="undoing" @undo="runLastAction" />
  </div>
</template>

<script setup>
import { notify } from '../services/feedback'
import { ref, onMounted, computed, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useRouteActions } from '../services/routeActions'
import { PayeesAPI } from '../services/api'
import { dataStore } from '../services/dataStore'
import { categoriesById, categoryLabelById, flatCategories, useSharedDataOnMount } from '../services/sharedData'
import { nextSort, sortPayees, usageByPayeeId, usageOf } from '../services/payeeUsage'
import { pluralize } from '../services/format'
import { alertApiError, refreshAfterSavedAction } from '../services/errors'
import { useProgressiveList } from '../services/progressiveList'
import PayeesTable from '../components/PayeesTable.vue'
import PayeeCreateModal from '../components/PayeeCreateModal.vue'
import PayeeMergeModal from '../components/PayeeMergeModal.vue'
import PayeeCleanupModal from '../components/PayeeCleanupModal.vue'
import Icon from '../components/Icon.vue'
import InfoTip from '../components/InfoTip.vue'
import SkeletonRows from '../components/SkeletonRows.vue'
import UndoBar from '../components/UndoBar.vue'
import { useLastAction } from '../services/lastAction'
import { useIdSelection } from '../services/selection'
import { buildPayeeSearchIndex, filterPayees } from '../services/payeeFilters'
import { usePayeeAutoCategorize, usePayeeCategorySuggestions } from '../services/payeeAutoCategorize'
import { usePayeeRowActions } from '../services/payeeRowActions'
import { usePayeeSelectionActions } from '../services/payeeSelectionActions'
import { usePayeeCleanup } from '../services/payeeCleanupActions'

const route = useRoute()
const router = useRouter()

// Donnees issues du cache partage (voir App.vue / dataStore.js), comme sur
// Transactions.vue : cette page avait auparavant son propre chargement local
// (PayeesAPI.list()/CategoriesAPI.list() a part), deconnecte du cache
// partage — une modification faite ici (edition, fusion) ne se repercutait
// donc pas ailleurs (ex : autocomplete tiers de la page Transactions) tant
// que le cache partage n'etait pas revalide par autre chose (navigation,
// F5...).
const payees = computed(() => dataStore.state.payees)
const payeesLoaded = computed(() => dataStore.state.loaded.payees)
const loadFailed = computed(() => dataStore.state.loadFailed)
const searchQuery = ref('')
const withoutCategoryOnly = ref(false)
/** Valeurs de départ de la fenêtre « Nouveau tiers » (PayeeCreateModal.vue), null fenêtre fermée. */
const newPayeeDraft = ref(null)

const { selectedIds, selectedIdSet, allSelectedIn, toggleAllIn, keepExisting, clearSelection } = useIdSelection()

const withoutCategoryCount = computed(() => payees.value.filter(p => !p.categoryId).length)

/** Filtre « Inutilisés » (voir isUnused). */
const unusedOnly = ref(false)
const unusedCount = computed(() => payees.value.filter(isUnused).length)

/** Champs de recherche normalisés par tiers, recalculés seulement quand tiers ou catégories changent (voir services/payeeFilters.js). */
const payeeSearchIndexById = computed(() => buildPayeeSearchIndex(payees.value, categoryLabel))

/** Filtres « Sans catégorie » / « Inutilisés » puis recherche (« Bouygues;29,99 », "CAF" exact). */
const filteredPayees = computed(() => filterPayees(payees.value, {
  query: searchQuery.value,
  withoutCategoryOnly: withoutCategoryOnly.value,
  unusedOnly: unusedOnly.value,
  isUnused,
  searchIndex: payeeSearchIndexById.value
}))

const hasSearch = computed(() => searchQuery.value.trim() !== '')

const emptyListMessage = computed(() => hasSearch.value
  ? 'Aucun tiers ne correspond à cette recherche.'
  : 'Aucun tiers enregistré. Créez-en un pour catégoriser automatiquement vos imports (ex : nom "Carrefour", motif Carrefour, catégorie "Alimentation").')

/** Libellé « Parent : Enfant » d'une catégorie, lu dans l'index partagé (voir services/sharedData.js) : aucun scan par tiers à la frappe. */
function categoryLabel(categoryId) {
  if (!categoryId) return '—'
  return categoryLabelById.value.get(categoryId) || '—'
}

/* --- Utilisation et tri (voir services/payeeUsage.js) --- */

/** Nombre de transactions et dernière date par tiers, recalculé seulement quand les transactions changent. */
const payeeUsage = computed(() => usageByPayeeId(dataStore.state.transactions))

/** Tiers sans aucune transaction : les seuls supprimables (voir ServiceTiers#delete). */
function isUnused(payee) {
  return !usageOf(payeeUsage.value, payee.id).count
}

/**
 * Tri choisi en cliquant sur un en-tête ({ key, dir }, null = ordre d'origine).
 * Recliquer la même colonne inverse le sens (voir nextSort).
 */
const sort = ref(null)
const displayedPayees = computed(() => sortPayees(filteredPayees.value, sort.value, payeeUsage.value))

/**
 * Affichage progressif (voir services/progressiveList.js) : les ~500 tiers
 * rendus d'un coup coutaient 30-60 ms a chaque changement de la recherche.
 */
const {
  visibleItems: visiblePayees,
  hasMore: hasMorePayees,
  sentinel: payeesSentinel,
  reset: resetVisiblePayees,
  revealIndex: revealPayeeIndex
} = useProgressiveList(displayedPayees, { pageSize: 50 })

watch([searchQuery, withoutCategoryOnly, unusedOnly, sort], resetVisiblePayees)

function toggleSort(key) {
  sort.value = nextSort(sort.value, key)
}

/** Revalide le cache partage des tiers apres creation/edition/suppression/fusion, et purge la selection des tiers qui n'existent plus. */
async function refreshAfterMutation() {
  await refreshAfterSavedAction(dataStore.refreshPayees)
  keepExisting(payees.value.map(p => p.id))
}

function openCreate() {
  newPayeeDraft.value = {}
}

/** Création en cours (voir PayeeCreateModal.vue) : un double clic n'envoie qu'une création. */
const creatingPayee = ref(false)

/** Enregistre le tiers saisi dans PayeeCreateModal.vue (champs obligatoires déjà contrôlés). */
async function save(form) {
  if (creatingPayee.value) return
  creatingPayee.value = true
  try {
    await PayeesAPI.create(form)
    notify('Tiers créé.', 'success')
    newPayeeDraft.value = null
    await refreshAfterMutation()
  } catch (e) {
    alertApiError('Erreur lors de la création du tiers', e)
  } finally {
    creatingPayee.value = false
  }
}

/** Annulation de la dernière suppression ou modification (voir services/lastAction.js). */
const { lastAction, undoing, setLastAction, runLastAction } = useLastAction()

/** Suggestion de catégorie d'un tiers, et sa version en masse (voir services/payeeAutoCategorize.js). */
const { suggestionByPayeeId, applyingSuggestionId, applySuggestion } =
  usePayeeCategorySuggestions({ payees, categoriesById, categoryLabel, refreshAfterMutation, setLastAction })
const { autoCategorizing, autoCategorizeResult, runAutoCategorize } =
  usePayeeAutoCategorize({ payees, refreshAfterMutation, setLastAction })

/** Édition en ligne et suppression d'un seul tiers (voir services/payeeRowActions.js). */
const { editing, remove } = usePayeeRowActions({ payees, payeeUsage, refreshAfterMutation, setLastAction })

/** Ids des tiers actuellement affichés (selon le filtre), pour la case « tout sélectionner ». */
const filteredPayeeIds = computed(() => filteredPayees.value.map(p => p.id))
const allFilteredSelected = computed(() => allSelectedIn(filteredPayeeIds.value))

/** Fusion et suppression groupée des tiers cochés (voir services/payeeSelectionActions.js). */
const {
  selectedPayeeObjects, selectionIsUnused, removingSelection, removeSelected,
  showMergeModal, merging, openMergeModal, confirmMerge
} = usePayeeSelectionActions({
  payees,
  selection: { selectedIds, selectedIdSet, clearSelection },
  isUnused,
  refreshAfterMutation,
  setLastAction
})

/** Nettoyage des faux tiers (voir ServiceNettoyageTiers et services/payeeCleanupActions.js). */
const { cleanupItems, showCleanupModal, cleaning, cleanupNotice, loadCleanupItems, confirmCleanup } =
  usePayeeCleanup({ refreshAfterMutation, setLastAction })

onMounted(loadCleanupItems)
// Données du cache partagé (instantané si le préchargement de l'application
// est terminé), puis tiers demandé par la palette de commandes (?editId=).
useSharedDataOnMount(() => editPayeeFromRoute(route.query.editId))

/**
 * Arrivée depuis la palette de commandes (Ctrl+K, `?editId=<id>`) : le tiers
 * est ouvert en édition et défilé à l'écran.
 *
 * Le paramètre est retiré de l'URL aussitôt (comme `?action=`, voir
 * services/routeActions.js) : resté en place, il empêchait de rouvrir le même
 * tiers depuis la palette (même URL, aucune navigation), et rouvrait la ligne
 * en écrasant la saisie en cours à chaque autre changement de l'URL.
 * Surveillé aussi après le montage : la page n'est pas remontée quand on y
 * navigue alors qu'elle est déjà affichée.
 */
function editPayeeFromRoute(editId) {
  if (!editId) return
  const rest = { ...route.query }
  delete rest.editId
  router.replace({ query: rest })
  const target = payees.value.find(p => p.id === Number(editId))
  if (!target) {
    notify("Ce tiers n'existe plus.", 'warning')
    return
  }
  searchQuery.value = ''
  withoutCategoryOnly.value = false
  unusedOnly.value = false
  editing.startEdit(target)
  // Après le watch qui remet l'affichage progressif au premier lot (filtres
  // effacés ci-dessus) : on étend alors le lot jusqu'au tiers, puis on défile.
  nextTick(async () => {
    revealPayeeIndex(displayedPayees.value.findIndex(p => p.id === target.id))
    await nextTick()
    document.querySelector(`tr[data-payee-id="${target.id}"]`)?.scrollIntoView({ block: 'center' })
  })
}

watch(() => route.query.editId, (editId) => {
  if (payeesLoaded.value) editPayeeFromRoute(editId)
})

// Actions lancées depuis la palette de commandes (Ctrl+K), voir services/routeActions.js.
useRouteActions({ 'new-payee': openCreate })
</script>

<style scoped>
.auto-categorize-result {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  margin-bottom: 10px;
  background: var(--mint-dim);
  border: 1px solid var(--mint);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font-size: 14px;
}
.cleanup-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 12px;
  padding: 10px 14px;
  margin-bottom: 10px;
  background: var(--amber-dim);
  border: 1px solid var(--amber);
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font-size: 14px;
}
.auto-categorize-result-close {
  flex-shrink: 0;
  display: inline-flex;
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  font-size: 13px;
  padding: 4px;
  border-radius: 50%;
}
.auto-categorize-result-close:hover {
  color: var(--text-primary);
  background: var(--ink-800);
}

/*
 * Volontairement pas d'overflow-x ici : un position:sticky sur le thead
 * (ci-dessous) ne colle au scroll de la PAGE que si aucun ancêtre entre lui
 * et le viewport n'a d'overflow non-visible (même overflow-x seul suffit à
 * casser la stickiness, voir memoire du projet). Si le tableau est trop
 * large pour l'ecran, c'est donc toute la page qui scrolle horizontalement
 * plutot qu'un scroll confine au tableau.
 */
.table-scroll {
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
}
/* Exemples de recherche dans l'aide « ? » (même pastille que les motifs, voir PayeesTable.vue). */
.payees-page code { border-radius: 5px; padding: 3px 6px; background: var(--ink-800); color: var(--text-muted); }
@media (max-width: 760px) { .payees-page .page-header { align-items: flex-start; flex-direction: column; } .payees-page .toolbar { align-items: stretch; } }
@media (max-width: 600px) {
  .payees-page .table-scroll { overflow: visible; }
}
</style>
