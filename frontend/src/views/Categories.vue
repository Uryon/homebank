<template>
  <div v-row-nav="'.cat-row[data-category-id]'" class="categories-page">
    <div class="page-header">
      <div>
        <h1>Catégories</h1>
        <div class="subtitle">Cliquez sur une catégorie pour la modifier, ou glissez une sous-catégorie sur une autre catégorie pour la déplacer</div>
      </div>
      <button class="btn" @click="openCreate()"><Icon name="plus" size="sm" /> Nouvelle catégorie</button>
    </div>

    <div class="toolbar">
      <div class="form-field">
        <span class="label-with-help">
          <label for="categories-search">Recherche</label>
          <InfoTip label="recherche">Plusieurs critères séparés par <code>;</code> doivent tous correspondre (ex : <code>Bouygues;29,99</code>). Entre guillemets, le critère doit correspondre exactement au lieu de simplement être contenu (ex : <code>"CAF"</code>).</InfoTip>
        </span>
        <input id="categories-search" v-model="searchQuery" class="toolbar-search" placeholder='Ex : Alimentation ou "CAF"' />
      </div>

      <div v-if="selectedIds.length >= 2" class="form-field toolbar-action">
        <button class="btn" @click="openMergeModal">
          Fusionner ({{ selectedIds.length }} sélectionnées)
        </button>
      </div>
      <div v-if="reparentableIds.length" class="form-field toolbar-action">
        <button class="btn" @click="openReparentModal">
          Changer la catégorie parente ({{ reparentableIds.length }})
        </button>
      </div>
      <div v-if="selectedIds.length > 0" class="form-field toolbar-action">
        <button class="btn secondary" @click="clearSelection">Annuler la sélection</button>
      </div>
    </div>

    <div v-if="expenseRoots.length || incomeRoots.length" class="categories-columns">
      <!-- Colonnes Dépenses et Revenus : même gabarit, voir categoryColumns -->
      <div v-for="column in categoryColumns" :key="column.key" class="card column-card">
        <div class="column-title">
          <input
            type="checkbox"
            :checked="allSelectedIn(column.visibleIds)"
            :title="column.selectAllLabel"
            :aria-label="column.selectAllLabel"
            @change="toggleAllIn(column.visibleIds)"
          />
          <span class="column-dot" :class="column.key"></span> {{ column.title }}
        </div>

        <div v-if="column.roots.length">
          <div v-for="root in column.roots" :key="column.key + '-' + root.id" class="cat-root-group">
            <!-- Ligne racine (absente si la racine elle-meme est masquee, voir hasVisibleContent).
                 Cible de drop pour deplacer une sous-categorie ici par glisser-deposer. -->
            <div
              v-if="!root.hidden"
              class="cat-row"
              :class="{ 'cat-row-editing': editingId === root.id, 'cat-row-dropzone': dragOverRootId === root.id }"
              @click="editingId !== root.id && startEdit(root)"
              :data-category-id="root.id"
              :tabindex="editingId === root.id ? undefined : 0"
              :aria-label="editingId === root.id ? undefined : `${root.name} — Entrée pour modifier`"
              @keydown.enter="onRowEnter($event, root)"
              @keydown.esc="cancelEdit"
              @dragover="onRootDragOver($event, root)"
              @dragleave="onRootDragLeave(root)"
              @drop="onRootDrop($event, root)"
            >
              <template v-if="editingId === root.id">
                <CategoryInlineEditor ref="firstEditField" v-bind="inlineEditorProps" :is-child="false" v-on="inlineEditorEvents" />
              </template>
              <template v-else>
                <div class="cat-row-main">
                  <input type="checkbox" :value="root.id" v-model="selectedIds" :aria-label="'Sélectionner ' + root.name" @click.stop />
                  <strong class="cat-row-name" :title="root.name">{{ iconPrefix(root.icon) }}{{ root.name }}</strong>
                  <!-- Type déjà donné par la colonne : badge seulement pour « Les deux » -->
                  <span v-if="root.type === 'BOTH'" class="badge" :style="typeBadgeStyle(root.type)">{{ typeLabel(root.type) }}</span>
                  <span v-if="root.annualized" class="badge badge-annual" :title="ANNUAL_BADGE_TITLE">Annuelle</span>
                </div>
                <CategoryRowActions :category="root" :transactions-link="transactionsLinkFor(root.id)" can-add-child v-on="rowActionEvents" />
              </template>
            </div>

            <!-- Sous-catégories : glissables vers une autre catégorie racine pour changer leur parent -->
            <div
              v-for="child in filteredChildren(root.id)"
              :key="child.id"
              class="cat-row cat-row-child"
              :class="{ 'cat-row-editing': editingId === child.id, 'cat-row-dragging': draggedCategoryId === child.id }"
              draggable="true"
              @click="editingId !== child.id && startEdit(child)"
              :data-category-id="child.id"
              :tabindex="editingId === child.id ? undefined : 0"
              :aria-label="editingId === child.id ? undefined : `${child.name} — Entrée pour modifier`"
              @keydown.enter="onRowEnter($event, child)"
              @keydown.esc="cancelEdit"
              @dragstart="onDragStart($event, child)"
              @dragend="onDragEnd"
            >
              <template v-if="editingId === child.id">
                <CategoryInlineEditor ref="firstEditField" v-bind="inlineEditorProps" :is-child="true" v-on="inlineEditorEvents" />
              </template>
              <template v-else>
                <div class="cat-row-main cat-row-main-child">
                  <input type="checkbox" :value="child.id" v-model="selectedIds" :aria-label="'Sélectionner ' + child.name" @click.stop />
                  <span class="cat-row-name" :title="child.name">{{ iconPrefix(child.icon) }}{{ child.name }}</span>
                  <span v-if="child.annualized" class="badge badge-annual" :title="ANNUAL_BADGE_TITLE">Annuelle</span>
                </div>
                <CategoryRowActions :category="child" :transactions-link="transactionsLinkFor(child.id)" v-on="rowActionEvents" />
              </template>
            </div>
          </div>
        </div>
        <div v-else class="empty-state">{{ column.emptyLabel }}</div>
      </div>
    </div>
    <div v-else class="empty-state">
      <span>{{ emptyListMessage }}</span>
      <button v-if="hasSearch" type="button" class="btn secondary" @click="searchQuery = ''">Effacer la recherche</button>
      <div v-else class="empty-state-actions">
        <button type="button" class="btn" :disabled="creatingStarter" @click="createStarter">
          {{ creatingStarter ? 'Création…' : 'Créer les catégories courantes' }}
        </button>
        <button type="button" class="btn secondary" @click="openCreate()">Nouvelle catégorie</button>
      </div>
      <p v-if="!hasSearch" class="text-hint">
        Alimentation, Logement, Transport, Santé, Loisirs, Salaire… avec leurs sous-catégories,
        à renommer ou supprimer ensuite à votre goût.
      </p>
    </div>

    <!-- Catégories masquées : encart à part sous les colonnes Dépenses/Revenus -->
    <div v-if="hiddenCategories.length" class="card hidden-categories-card">
      <div class="column-title">
        <span class="column-dot hidden"></span> Catégories masquées ({{ hiddenCategories.length }})
      </div>

      <div
        v-for="item in hiddenCategories"
        :key="'hidden-' + item.id"
        class="cat-row"
        :class="{ 'cat-row-editing': editingId === item.id }"
        @click="editingId !== item.id && startEdit(item)"
        :data-category-id="item.id"
        :tabindex="editingId === item.id ? undefined : 0"
        :aria-label="editingId === item.id ? undefined : `${item.name} (masquée) — Entrée pour modifier`"
        @keydown.enter="onRowEnter($event, item)"
        @keydown.esc="cancelEdit"
      >
        <template v-if="editingId === item.id">
          <CategoryInlineEditor ref="firstEditField" v-bind="inlineEditorProps" :is-child="!!item.parentId" v-on="inlineEditorEvents" />
        </template>
        <template v-else>
          <div class="cat-row-main cat-hidden">
            <span class="cat-row-name" :title="categoryFullLabel(item)">{{ categoryFullLabel(item) }}</span>
            <span class="badge badge-muted">{{ typeLabel(item.type) }}</span>
            <span v-if="item.annualized" class="badge badge-annual" :title="ANNUAL_BADGE_TITLE">Annuelle</span>
          </div>
          <CategoryRowActions :category="item" :transactions-link="transactionsLinkFor(item.id)" v-on="rowActionEvents" />
        </template>
      </div>
    </div>

    <CategoryCreateModal
      v-if="newCategoryParentId !== undefined"
      :roots="roots"
      :root-type-by-id="rootTypeById"
      :initial-parent-id="newCategoryParentId"
      :saving="creatingCategory"
      @save="save"
      @cancel="newCategoryParentId = undefined"
    />

    <!-- Modal fusion -->
    <MergeModal
      v-if="showMergeModal"
      :title="`Fusionner ${selectedIds.length} catégories`"
      description="Choisissez la catégorie à conserver. Toutes les transactions et sous-catégories des autres catégories sélectionnées lui seront réaffectées, puis les catégories fusionnées seront supprimées. Vous pourrez l'annuler juste après avec le bouton « Annuler » (ou Ctrl+Z). (Une sous-catégorie de l'une des catégories sélectionnées ne peut pas être choisie comme cible.)"
      target-label="Catégorie à conserver"
      :items="mergeableTargets"
      :option-label="categoryFullLabel"
      v-model="mergeTargetId"
      :confirming="merging"
      @confirm="confirmMerge"
      @cancel="showMergeModal = false"
    />

    <!-- Modal changement groupé de catégorie parente -->
    <MergeModal
      v-if="showReparentModal"
      :title="`Changer la catégorie parente de ${reparentableIds.length} sous-catégories`"
      description="Toutes les sous-catégories sélectionnées seront déplacées sous la catégorie choisie ci-dessous. Leur type (dépense/revenu) s'aligne automatiquement sur celui de la nouvelle catégorie parente."
      target-label="Nouvelle catégorie parente"
      :items="roots"
      :option-label="rootOptionLabel"
      v-model="reparentTargetId"
      :confirming="reparenting"
      confirm-label="Changer la catégorie parente"
      confirming-label="Déplacement…"
      @confirm="confirmReparent"
      @cancel="showReparentModal = false"
    />

    <UndoBar :action="lastAction" :undoing="undoing" @undo="runLastAction" />
  </div>
</template>

<script setup>
import { notify, askConfirm } from '../services/feedback'
import { ref, computed } from 'vue'
import { useRouteActions } from '../services/routeActions'
import { CategoriesAPI } from '../services/api'
import { snapshotCategoryState } from '../services/categoryRestore'
import { dataStore } from '../services/dataStore'
import { parseSearchTerms } from '../services/search'
import { alertApiError, refreshAfterSavedAction } from '../services/errors'
import { categoriesById as categoryById, flatCategories, useSharedDataOnMount } from '../services/sharedData'
import { categoryIconPrefix as iconPrefix, categoryTypeLabel as typeLabel, childrenByRootId, transactionSearchForCategory } from '../services/categories'
import { useInlineRowEdit } from '../services/inlineRowEdit'
import MergeModal from '../components/MergeModal.vue'
import CategoryCreateModal from '../components/CategoryCreateModal.vue'
import Icon from '../components/Icon.vue'
import InfoTip from '../components/InfoTip.vue'
import CategoryInlineEditor from '../components/CategoryInlineEditor.vue'
import CategoryRowActions from '../components/CategoryRowActions.vue'
import { useFieldErrors } from '../services/fieldErrors'
import { createStarterCategories } from '../services/starterCategories'
import { useLastAction } from '../services/lastAction'
import { useIdSelection } from '../services/selection'
import { categoryFullLabel as fullLabelOf, filterCategoryRoots, hiddenCategoriesMatching, visibleChildrenByRoot } from '../services/categoryFilters'
import { useCategoryStructureActions } from '../services/categoryStructureActions'
import UndoBar from '../components/UndoBar.vue'

/*
 * Catégories lues dans le cache partagé (voir dataStore.js), comme Tiers et
 * Transactions : une catégorie créée, renommée, masquée ou fusionnée ici est
 * aussitôt proposée (ou retirée) dans les autocomplétions des autres pages.
 */
const categories = computed(() => dataStore.state.categories)
const roots = computed(() => categories.value.filter(c => !c.parentId))
const searchQuery = ref('')
/** Fenêtre « Nouvelle catégorie » (CategoryCreateModal.vue) : parente pré-choisie (null = racine), undefined fenêtre fermée. */
const newCategoryParentId = ref(undefined)

/** Édition en ligne (mécanique commune, voir services/inlineRowEdit.js ; enregistrement : saveCategoryEdit). */
const { editingId, editForm, firstEditField, focusFirstField, startEdit, cancelEdit, confirmEdit, onRowEnter } = useInlineRowEdit({
  rowSelector: id => `.cat-row[data-category-id="${id}"]`,
  formFrom: category => ({
    name: category.name,
    parentId: category.parentId ?? null,
    type: category.type,
    icon: category.icon || ''
  }),
  onStart: () => clearEditError(),
  submit: saveCategoryEdit
})

const { selectedIds, selectedIdSet, allSelectedIn, toggleAllIn, keepExisting, clearSelection } = useIdSelection()

// Index Map (parentId -> enfants), precalcule une seule fois quand
// `categories` change, pour eviter un scan lineaire de toute la liste a
// chaque appel de children() (fait plusieurs fois par racine : filteredRoots,
// filteredChildren, et a chaque frappe dans la recherche).
const childrenByParentId = computed(() => childrenByRootId(categories.value))

/** Lien vers les transactions de chaque catégorie (recherche de la page Transactions), recalculé seulement quand les catégories changent. */
const transactionsSearchById = computed(() =>
  new Map(flatCategories.value.map(entry => [entry.id, transactionSearchForCategory(entry)]))
)

function transactionsLinkFor(categoryId) {
  return { path: '/transactions', query: { search: transactionsSearchById.value.get(categoryId) ?? '' } }
}

function children(rootId) {
  return childrenByParentId.value.get(rootId) || []
}

/**
 * Plusieurs critères séparés par ";" sont tous exigés à la fois (ET) — même
 * logique que la recherche de Transactions.vue/Payees.vue, voir
 * parseSearchTerms dans services/search.js.
 */
const searchTerms = computed(() => parseSearchTerms(searchQuery.value))

const filteredRoots = computed(() => filterCategoryRoots(roots.value, searchTerms.value, children))

/**
 * Répartition en deux colonnes : Dépenses à gauche, Revenus à droite.
 * Une catégorie marquée "Les deux" apparaît dans les deux colonnes,
 * puisqu'elle s'applique aux deux contextes. Une racine masquée n'a sa
 * place ici que si au moins une de ses sous-catégories reste visible (sa
 * propre ligne restera alors masquée, voir le v-if sur .cat-row racine
 * dans le template) : sinon elle et tout son groupe basculent entierement
 * dans l'encart "Catégories masquées" plus bas.
 */
function hasVisibleContent(root) {
  return !root.hidden || children(root.id).some(child => !child.hidden)
}
const expenseRoots = computed(() =>
  filteredRoots.value.filter(r => (r.type === 'EXPENSE' || r.type === 'BOTH') && hasVisibleContent(r))
)
const incomeRoots = computed(() =>
  filteredRoots.value.filter(r => (r.type === 'INCOME' || r.type === 'BOTH') && hasVisibleContent(r))
)

/**
 * Sous-catégories visibles de chaque racine (voir visibleChildrenByRoot) :
 * calculé une fois par changement de catégories ou de recherche, et non à
 * chaque rendu pour chaque racine affichée.
 */
const visibleChildrenByRootId = computed(() => visibleChildrenByRoot(roots.value, searchTerms.value, children))

function filteredChildren(rootId) {
  return visibleChildrenByRootId.value.get(rootId) || []
}

/** Catégories masquées (racines et sous-catégories), regroupées dans un encart à part sous les colonnes Dépenses/Revenus. */
const hiddenCategories = computed(() => hiddenCategoriesMatching(categories.value, searchTerms.value, categoryById.value))

/**
 * Ids des catégories (racines + enfants) actuellement affichées dans une
 * colonne (Dépenses ou Revenus), selon le filtre de recherche.
 */
function visibleIds(roots) {
  const ids = new Set()
  for (const root of roots) {
    ids.add(root.id)
    for (const child of filteredChildren(root.id)) ids.add(child.id)
  }
  return [...ids]
}

const visibleExpenseIds = computed(() => visibleIds(expenseRoots.value))
const visibleIncomeIds = computed(() => visibleIds(incomeRoots.value))

/** Colonnes Dépenses et Revenus, rendues par le même gabarit (voir le template). */
const categoryColumns = computed(() => [
  {
    key: 'expense',
    title: 'Dépenses',
    roots: expenseRoots.value,
    visibleIds: visibleExpenseIds.value,
    selectAllLabel: 'Sélectionner / désélectionner toutes les catégories de dépenses actuellement affichées',
    emptyLabel: 'Aucune catégorie de dépense.'
  },
  {
    key: 'income',
    title: 'Revenus',
    roots: incomeRoots.value,
    visibleIds: visibleIncomeIds.value,
    selectAllLabel: 'Sélectionner / désélectionner toutes les catégories de revenus actuellement affichées',
    emptyLabel: 'Aucune catégorie de revenu.'
  }
])

const ANNUAL_BADGE_TITLE = 'Les transactions de cette catégorie sont lissées sur 12 mois dans les rapports'

const hasSearch = computed(() => searchQuery.value.trim() !== '')

const emptyListMessage = computed(() => (hasSearch.value
  ? 'Aucune catégorie ne correspond à cette recherche.'
  : 'Aucune catégorie. Créez-en une pour classer vos transactions.'))

/** Libellé d'une racine dans la fenêtre « Changer la catégorie parente ». */
function rootOptionLabel(root) {
  return iconPrefix(root.icon) + root.name
}

// Index Map (id racine -> type), pour resoudre le type herite d'une
// categorie parente sans logique metier (.find()) dans le template.
const rootTypeById = computed(() => new Map(roots.value.map(r => [r.id, r.type])))

function typeBadgeStyle(type) {
  const colors = { EXPENSE: 'var(--coral)', INCOME: 'var(--mint)', BOTH: 'var(--azure)' }
  return `background: var(--ink-700); color: ${colors[type] || 'var(--text-muted)'}`
}

function categoryFullLabel(category) {
  return fullLabelOf(category, categoryById.value)
}

/**
 * Recharge le cache partagé après une modification, puis purge la sélection
 * des catégories qui n'existent plus. `also` : autres ressources modifiées
 * côté backend par l'action (tiers, transactions), rechargées en parallèle.
 */
async function load(...also) {
  await refreshAfterSavedAction(() => Promise.all([dataStore.refreshCategories(), ...also.map(refresh => refresh())]))
  keepExisting(categories.value.map(c => c.id))
}

function openCreate(parent) {
  newCategoryParentId.value = parent?.id ?? null
}

/** Création en cours (voir CategoryCreateModal.vue) : un double clic n'envoie qu'une création. */
const creatingCategory = ref(false)

/** Enregistre la catégorie saisie dans CategoryCreateModal.vue (nom déjà contrôlé). */
async function save(payload) {
  if (creatingCategory.value) return
  creatingCategory.value = true
  try {
    await CategoriesAPI.create(payload)
    notify('Catégorie créée.', 'success')
    newCategoryParentId.value = undefined
    await load()
  } catch (e) {
    alertApiError('Erreur lors de la création de la catégorie', e)
  } finally {
    creatingCategory.value = false
  }
}

/** Annulation de la dernière suppression ou modification (voir services/lastAction.js). */
const { lastAction, undoing, setLastAction, runLastAction } = useLastAction()

/** Création du jeu de catégories courantes (services/starterCategories.js) en cours. */
const creatingStarter = ref(false)

/**
 * Crée d'un clic les catégories courantes absentes, annulable. Attend le
 * chargement des catégories : lancée par un lien (?action=starter) à
 * l'ouverture de la page, elle ne doit pas recréer celles qui existent.
 */
async function createStarter() {
  if (creatingStarter.value) return
  creatingStarter.value = true
  try {
    await dataStore.ensureLoaded()
    const idsToRemove = await createStarterCategories(dataStore.state.categories, CategoriesAPI.create)
    await load()
    if (!idsToRemove.length) {
      notify('Les catégories courantes existent déjà.', 'info')
      return
    }
    notify('Catégories courantes créées : renommez-les ou supprimez-les à votre goût.', 'success')
    setLastAction('Catégories courantes créées', async () => {
      for (const id of idsToRemove) await CategoriesAPI.remove(id)
      await load()
    })
  } catch (e) {
    alertApiError('Erreur lors de la création des catégories courantes', e)
    await load().catch(() => {})
  } finally {
    creatingStarter.value = false
  }
}

/** Fusion, changement groupé de parente et glisser-déposer (voir services/categoryStructureActions.js). */
const {
  offerStateRestore,
  showMergeModal, mergeTargetId, merging, mergeableTargets, openMergeModal, confirmMerge,
  showReparentModal, reparentTargetId, reparenting, reparentableIds, openReparentModal, confirmReparent,
  draggedCategoryId, dragOverRootId, onDragStart, onDragEnd, onRootDragOver, onRootDragLeave, onRootDrop
} = useCategoryStructureActions({
  roots,
  categoryById,
  children,
  selection: { selectedIds, selectedIdSet, clearSelection },
  load,
  setLastAction
})

async function remove(category) {
  // Les sous-catégories partent avec leur parent (cascade côté backend, voir
  // ServiceCategorie#delete) : la confirmation doit le dire explicitement.
  const subCount = children(category.id).length
  let subWarning = ''
  if (subCount === 1) subWarning = ' Sa sous-catégorie sera supprimée avec elle.'
  else if (subCount > 1) subWarning = ` Ses ${subCount} sous-catégories seront supprimées avec elle.`
  if (!(await askConfirm(`Supprimer la catégorie "${category.name}" ?${subWarning}`))) return
  // Photographie prise avant suppression : sous-catégories et tiers liés
  // sont perdus côté backend une fois la catégorie supprimée.
  const before = snapshotCategoryState(dataStore.state)
  try {
    await CategoriesAPI.remove(category.id)
    // Refusée si des transactions l'utilisent ; retire en revanche la
    // catégorie par défaut des tiers concernés (voir ServiceCategorie#delete).
    await load(dataStore.refreshPayees)
    notify('Catégorie supprimée.', 'success')
    offerStateRestore('Catégorie supprimée', before)
  } catch (e) {
    alertApiError('Erreur lors de la suppression', e)
  }
}

/**
 * Masque/réaffiche une catégorie qui n'est plus utilisée : elle disparaît
 * des suggestions d'autocomplete (transactions, tiers) mais reste visible
 * ici et sur les transactions/tiers qui l'utilisent déjà.
 */
function toggleHidden(category) {
  return runToggle(category, CategoriesAPI.toggleHidden, {
    done: category.hidden ? 'Catégorie réaffichée' : 'Catégorie masquée',
    error: 'Erreur lors du changement de visibilité'
  })
}

/** Catégorie dont une bascule (masquage, lissage) est en cours : un double clic la refaisait aussitôt. */
let togglingId = null

/**
 * Bascule (masquage, lissage annuel) d'une catégorie, annulable comme les
 * autres actions de la page : rebasculer suffit à revenir en arrière.
 */
async function runToggle(category, toggle, { done, error }) {
  if (togglingId === category.id) return
  togglingId = category.id
  try {
    await toggle(category.id)
    await load()
    notify(done + '.', 'success')
    setLastAction(done, async () => {
      await toggle(category.id)
      await load()
    })
  } catch (e) {
    alertApiError(error, e)
  } finally {
    togglingId = null
  }
}

/**
 * Bascule le caractere "annuel" d'une categorie : toute transaction qui lui
 * est affectee sera desormais (ou ne sera plus) lissee sur 12 mois dans les
 * rapports du tableau de bord (voir AttributionTransactions#attributedTransactions),
 * sans avoir a le cocher transaction par transaction.
 */
function toggleAnnualized(category) {
  return runToggle(category, CategoriesAPI.toggleAnnualized, {
    done: category.annualized ? 'Lissage annuel désactivé' : 'Lissage annuel activé',
    error: 'Erreur lors du changement du lissage annuel'
  })
}

/** Boutons d'action des lignes (voir CategoryRowActions.vue). */
const rowActionEvents = {
  'add-child': openCreate,
  'toggle-annualized': toggleAnnualized,
  'toggle-hidden': toggleHidden,
  remove
}

/* --- Édition inline --- */

/**
 * Erreur de l'édition en ligne, sous le champ Nom. Le curseur est replacé via
 * la ref du champ : une catégorie « Les deux » apparaît dans les deux colonnes,
 * l'id peut donc exister deux fois pendant son édition.
 */
const {
  errors: editErrors,
  check: checkEdit,
  clear: clearEditError,
  invalidAttrs: editInvalidAttrs
} = useFieldErrors({ name: 'category-edit-name' }, { focus: focusFirstField })

/** Props et événements communs aux trois emplacements de l'édition en ligne (racine, sous-catégorie, encart des masquées). */
const inlineEditorProps = computed(() => ({
  form: editForm.value,
  roots: roots.value,
  rootTypeById: rootTypeById.value,
  nameError: editErrors.name,
  nameAttrs: editInvalidAttrs('name')
}))
const inlineEditorEvents = {
  'update-field': updateEditField,
  'name-input': () => clearEditError('name'),
  confirm: confirmEdit,
  cancel: cancelEdit
}

/** Saisie d'un champ de l'édition en ligne (voir CategoryInlineEditor.vue). */
function updateEditField(key, value) {
  if (editForm.value) editForm.value[key] = value
}

/** Enregistre la ligne éditée ; false garde l'édition ouverte (voir useInlineRowEdit). */
async function saveCategoryEdit(id, form) {
  if (!checkEdit({ name: form.name.trim() ? '' : 'Saisissez le nom de la catégorie.' })) return false
  const payload = {
    name: form.name,
    type: form.type,
    parentId: form.parentId,
    icon: form.icon || null
  }
  const before = categoryById.value.get(id)
  const previous = before && { name: before.name, type: before.type, parentId: before.parentId, icon: before.icon || null }
  try {
    await CategoriesAPI.update(id, payload)
    notify('Catégorie modifiée.', 'success')
  } catch (e) {
    alertApiError('Erreur lors de la modification', e)
    return false
  }
  return async () => {
    await load()
    if (previous) {
      // Le type d'origine est réappliqué à toute la descendance (voir
      // ServiceCategorie#update) : elle partageait déjà ce type avant.
      setLastAction('Catégorie modifiée', async () => {
        await CategoriesAPI.update(id, previous)
        await load()
      })
    }
  }
}

// Données du cache partagé, puis revalidation silencieuse (voir services/sharedData.js).
useSharedDataOnMount()

// Actions lancées depuis la palette de commandes (Ctrl+K), voir services/routeActions.js.
useRouteActions({ 'new-category': () => openCreate(), starter: createStarter })
</script>

<style scoped>
.categories-page .page-header { margin-bottom: 20px; }
.categories-page .toolbar { padding: 14px 16px; background: var(--ink-900); border: 1px solid var(--line); border-radius: var(--radius-lg); margin-bottom: 20px; }
.categories-page .column-card { border: 1px solid var(--line); box-shadow: 0 2px 8px rgba(20, 30, 50, .035); }
.categories-page .column-title { font-size: 11px; letter-spacing: .075em; }
.categories-page .cat-row { min-height: 34px; padding: 2px 8px; border-radius: var(--radius-sm); transition: background .14s ease; }
.categories-page .cat-row:hover { background: var(--row-hover); }
/* Retrait des sous-catégories : même spécificité que la règle ci-dessus, sinon son padding l'annulait. */
.categories-page .cat-row-child { padding-left: 32px; }
/* Ligne atteinte au clavier (Tab) : cadre visible, et ses actions apparaissent (voir .hover-actions dans style.css). */
.categories-page .cat-row:focus-visible { outline: 2px solid var(--azure); outline-offset: -2px; border-radius: var(--radius-sm); }
.categories-page .cat-row:has(input[type="checkbox"]:checked) { background: var(--azure-dim); }
.categories-page .hidden-categories-card { border: 1px solid var(--line); }
.categories-columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
  align-items: start;
}
@media (max-width: 860px) {
  .categories-columns {
    grid-template-columns: 1fr;
  }
}

.column-card {
  min-width: 0;
}

.column-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 650;
  text-transform: none;
  color: var(--text-muted);
  margin-bottom: 14px;
  padding-bottom: 10px;
  border-bottom: 2px solid var(--line);
}
.column-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}
.column-dot.expense { background: var(--coral); }
.column-dot.income { background: var(--mint); }
.column-dot.hidden { background: var(--text-faint); }

.hidden-categories-card {
  margin-top: 20px;
}

.cat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  row-gap: 6px;
  cursor: pointer;
  border-bottom: 1px solid var(--line);
}

.cat-row-editing {
  cursor: default;
  background: var(--ink-800);
  box-shadow: inset 3px 0 0 var(--azure);
}
.cat-row[draggable="true"] {
  cursor: grab;
}
.cat-row-dragging {
  opacity: 0.4;
}
.cat-row-dropzone {
  background: var(--azure-dim);
  box-shadow: inset 0 0 0 2px var(--azure);
  border-radius: var(--radius-sm);
}
/* Catégorie masquée atténuée par la couleur (--text-faint, ≥ 4,5:1), pas par
   l'opacité : à 0,55 son nom tombait à 3,9:1 et son badge de type à 2,3:1. */
.cat-hidden {
  color: var(--text-faint);
}
.badge-muted {
  color: var(--text-faint);
  background: var(--ink-800);
}
.cat-root-group { margin-bottom: 6px; }
/* Contenu d'une ligne hors édition : case, nom, badges. */
.cat-row-main {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 4px 0;
}
/* Colonne étroite : nom coupé par « … » (complet au survol) plutôt que
   renvoyé à la ligne, ce qui doublait la hauteur de la ligne. */
.cat-row-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cat-row-main > input,
.cat-row-main > .badge {
  flex-shrink: 0;
}
/* Hors édition : nom et boutons sur une seule ligne (voir CategoryRowActions.vue). */
.cat-row:not(.cat-row-editing) {
  flex-wrap: nowrap;
  column-gap: 8px;
}
/* Avec une souris : boutons affichés par-dessus la fin de la ligne, au survol
   seulement. Masqués, ils ne prennent plus de place, et les noms ne sont plus
   coupés pour leur en laisser. Le bouton « annuelle » actif disparaît aussi
   hors survol : le badge « Annuelle » le signale déjà. Fond dégradé, sur la
   couleur de la carte puis celle de la ligne, pour couvrir proprement le nom. */
@media (hover: hover) {
  .cat-row:not(.cat-row-editing) {
    position: relative;
  }
  .cat-row:not(.cat-row-editing) .cat-actions {
    position: absolute;
    top: 50%;
    right: 8px;
    transform: translateY(-50%);
    padding-left: 16px;
    background:
      linear-gradient(to right, transparent, var(--row-hover) 16px),
      linear-gradient(to right, transparent, var(--ink-900) 16px);
    visibility: hidden;
  }
  .cat-row:has(input[type="checkbox"]:checked) .cat-actions {
    background:
      linear-gradient(to right, transparent, var(--azure-dim) 16px),
      linear-gradient(to right, transparent, var(--ink-900) 16px);
  }
  .cat-row:hover .cat-actions,
  .cat-row:focus-within .cat-actions {
    visibility: visible;
  }
}
.cat-row-main-child { color: var(--text-muted); }
.badge-annual { background: var(--amber-dim); color: var(--amber); }

</style>
