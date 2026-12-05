<template>
  <tr
    ref="rowRef"
    :data-transaction-id="transaction.id"
    :class="{
      'row-editing': isEditing,
      'row-pending': !isEditing && !transaction.validated,
      'row-future': !isEditing && isFutureTransaction,
      'row-selected': !isEditing && selected
    }"
    :tabindex="isEditing ? undefined : 0"
    :aria-label="isEditing ? undefined : rowLabel"
    @click="!isEditing && $emit('start-edit')"
    @keydown.esc="$emit('cancel-edit')"
    @keydown.enter="onEnter"
    @keydown="onActionKey"
  >
    <!-- Mode édition -->
    <template v-if="isEditing && editForm">
      <td class="num cell-select" @click.stop>
        <input type="checkbox" :checked="selected" title="Sélectionner cette transaction" aria-label="Sélectionner cette transaction" @change="$emit('toggle-select', transaction)" />
      </td>
      <!-- data-label : libellé affiché à côté de la case sur téléphone, où les en-têtes de colonnes sont masqués -->
      <td class="num" data-label="Validée" @click.stop>
        <input type="checkbox" v-model="editForm.validated" title="Transaction validée (rapprochement bancaire)" aria-label="Transaction validée (rapprochement bancaire)" />
      </td>
      <td @click.stop>
        <input id="tx-edit-date" v-model="editForm.date" type="date" :min="MIN_DATE" :max="MAX_DATE" ref="firstEditField" aria-label="Date" v-bind="invalidAttrs('date')" @input="clear('date')" />
        <FieldError id="tx-edit-date-error" :message="errors.date" />
      </td>
      <td @click.stop>
        <select id="tx-edit-account" v-model.number="editForm.accountId" aria-label="Compte" v-bind="invalidAttrs('accountId')" @change="clear('accountId')">
          <option v-for="a in editableAccounts" :key="a.id" :value="a.id">{{ accountOptionLabel(a) }}</option>
        </select>
        <FieldError id="tx-edit-account-error" :message="errors.accountId" />
      </td>
      <td @click.stop>
        <label for="tx-edit-payee" class="sr-only">Tiers</label>
        <PayeeAutocomplete id="tx-edit-payee" v-model="editForm.payee" :payees="payees" />
      </td>
      <td @click.stop>
        <label for="tx-edit-category" class="sr-only">Catégorie</label>
        <CategoryAutocomplete
          id="tx-edit-category"
          v-model="editForm.categoryId"
          :categories="flatCategories"
          :transaction-type="editAmountType"
          placeholder="Aucune"
        />
      </td>
      <td @click.stop>
        <input v-model="editForm.memo" maxlength="255" aria-label="Mémo" placeholder="Note libre" />
      </td>
      <td class="num" colspan="2" @click.stop>
        <AmountInput id="tx-edit-amount" v-model="editForm.amount" aria-label="Montant" v-bind="invalidAttrs('amount')" @input="clear('amount')" />
        <FieldError id="tx-edit-amount-error" :message="errors.amount" />
      </td>
      <td v-if="showBalance"></td>
      <td class="num" data-label="Dépense périodique" @click.stop>
        <input type="checkbox" v-model="editForm.periodicExpense" title="Dépense périodique récurrente" aria-label="Dépense périodique récurrente" />
      </td>
      <td class="num" data-label="Exceptionnelle (exclue des tableaux de bord)" @click.stop>
        <input type="checkbox" v-model="editForm.exceptional" title="Transaction exceptionnelle : exclue des tableaux de bord (ex : achat d'une voiture)" aria-label="Transaction exceptionnelle" />
      </td>
      <td @click.stop>
        <span class="row-actions">
          <button class="btn btn-icon" title="Enregistrer (Entrée)" aria-label="Enregistrer" @click="confirmEdit"><Icon name="check" /></button>
          <button class="btn secondary btn-icon" title="Annuler (Échap)" aria-label="Annuler" @click="$emit('cancel-edit')"><Icon name="x" /></button>
        </span>
      </td>
    </template>

    <!-- Mode lecture -->
    <template v-else>
      <td class="num cell-select" @click.stop>
        <label :for="'tx-select-' + transaction.id" class="sr-only">Sélectionner cette transaction</label>
        <input :id="'tx-select-' + transaction.id" type="checkbox" :checked="selected" title="Sélectionner cette transaction (Maj+clic : toute la plage depuis la dernière cochée)" :aria-label="`Sélectionner ${transactionRef}`" @mousedown="preventShiftTextSelection" @click="onSelectClick" />
      </td>
      <td class="num cell-status" @click.stop>
        <button
          type="button"
          class="status-dot"
          :class="statusDot.tone"
          :title="statusDot.title"
          :aria-label="statusDot.ariaLabel"
          :aria-pressed="transaction.validated"
          @click="$emit('toggle-validated', transaction)"
        >
          <Icon v-if="transaction.validated" name="check" />
        </button>
      </td>
      <td class="col-date">
        {{ formatDate(transaction.date) }}
        <span v-if="isFutureTransaction" class="future-badge" title="Transaction prévue à une date future : elle n'a pas encore réellement eu lieu et n'est pas comptée dans les statistiques.">Prévu</span>
      </td>
      <td class="cell-account">{{ accountName(transaction.accountId) }}</td>
      <!-- Texte complet au survol s'il est tronqué : infobulle globale (OverflowTooltip.vue) -->
      <td class="col-payee" :title="bankLabelTitle">{{ transaction.payee }}</td>
      <td class="col-cat">
        <CategoryChip v-if="categoryPath" :category-id="transaction.categoryId" :categories-by-id="categoriesById" />
        <span v-else-if="awaitsCategory" class="cat-none">Sans catégorie</span>
        <span v-else class="cat-none" title="Virement entre comptes ou ajustement de solde : ni dépense ni revenu, pas de catégorie">—</span>
      </td>
      <td class="text-muted cell-memo">{{ displayMemo(transaction.memo) }}</td>
      <td class="num amount negative cell-expense"><Money v-if="transaction.amount < 0" :value="transaction.amount" :currency="accountCurrency" /></td>
      <td class="num amount positive cell-income"><Money v-if="transaction.amount > 0" :value="transaction.amount" :currency="accountCurrency" /></td>
      <td v-if="showBalance" class="num amount cell-balance" :class="{ negative: balanceAfter < 0 }"><Money v-if="balanceAfter != null" :value="balanceAfter" :currency="accountCurrency" /></td>
      <td class="num cell-periodic" @click.stop>
        <label :for="'tx-periodic-' + transaction.id" class="sr-only">Dépense périodique récurrente</label>
        <input
          :id="'tx-periodic-' + transaction.id"
          type="checkbox"
          :checked="transaction.periodicExpense"
          title="Dépense périodique récurrente"
          :aria-label="`Dépense périodique récurrente — ${payeeLabel}`"
          @change="$emit('toggle-periodic', transaction)"
        />
      </td>
      <td class="num cell-exceptional" @click.stop>
        <label :for="'tx-exceptional-' + transaction.id" class="sr-only">Transaction exceptionnelle</label>
        <input
          :id="'tx-exceptional-' + transaction.id"
          type="checkbox"
          :checked="transaction.exceptional"
          title="Transaction exceptionnelle : exclue des tableaux de bord (ex : achat d'une voiture)"
          :aria-label="`Transaction exceptionnelle — ${payeeLabel}`"
          @change="$emit('toggle-exceptional', transaction)"
        />
      </td>
      <td class="cell-actions" @click.stop>
        <span class="row-actions">
          <button
            class="icon-btn"
            :title="duplicateBlockedReason || 'Dupliquer : nouvelle transaction pré-remplie, datée d’aujourd’hui'"
            :aria-label="`Dupliquer ${transactionRef}`"
            :aria-disabled="duplicateBlockedReason ? 'true' : undefined"
            @click="$emit('duplicate', transaction)"
          ><Icon name="copy" /></button>
          <button
            class="icon-btn"
            :title="splitBlockedReason || 'Diviser cette transaction en deux'"
            :aria-label="`Diviser ${transactionRef}`"
            :aria-disabled="splitBlockedReason ? 'true' : undefined"
            @click="$emit('split', transaction)"
          ><Icon name="split" /></button>
          <button class="icon-btn danger" title="Supprimer cette transaction" :aria-label="`Supprimer ${transactionRef}`" @click="$emit('remove', transaction)"><Icon name="trash" /></button>
        </span>
      </td>
    </template>
  </tr>
</template>

<script setup>
/**
 * Une ligne de la table Transactions, en composant a part entiere : c'est
 * ce qui permet a l'edition inline de rester fluide meme sur un tres grand
 * historique (des milliers de transactions).
 *
 * Avant ce composant, l'etat d'edition (editForm) vivait dans Transactions.vue :
 * chaque frappe au clavier modifiait une donnee reactive lue par LE TEMPLATE
 * PARENT (qui boucle sur toutes les transactions), donc Vue devait
 * reexecuter le rendu de la table ENTIERE (et recalculer libelles de
 * categorie/compte pour chaque ligne) a chaque caractere tape, meme si une seule
 * ligne changeait visuellement.
 *
 * Ici, `editForm` est un etat 100% local a l'instance de ce composant : une
 * frappe ne declenche plus que le re-rendu de CETTE ligne. Les autres lignes
 * ne sont meme pas revisitees par Vue tant que leurs props (transaction,
 * isEditing) ne changent pas reellement.
 */
import { ref, computed, watch, nextTick } from 'vue'
import PayeeAutocomplete from './PayeeAutocomplete.vue'
import CategoryAutocomplete from './CategoryAutocomplete.vue'
import AmountInput from './AmountInput.vue'
import FieldError from './FieldError.vue'
import Icon from './Icon.vue'
import Money from './Money.vue'
import CategoryChip from './CategoryChip.vue'
import { MAX_DATE, MIN_DATE, amountFieldError, dateFieldError, formatAmount, formatDate, displayMemo } from '../services/format'
import { findPayeeByName } from '../services/payee'
import { accountOptionLabel } from '../services/accounts'
import { categoryChipInfo, needsCategory } from '../services/categories'
import { useFieldErrors } from '../services/fieldErrors'
import { handleRowEnter, transactionRowAction } from '../services/rowKeyboard'
import { hasId, noPayload } from '../services/emitValidators'
import { duplicateBlockedReason as duplicateBlocked, splitBlockedReason as splitBlocked } from '../services/transactionRules'

const props = defineProps({
  transaction: { type: Object, required: true },
  isEditing: { type: Boolean, default: false },
  accounts: { type: Array, required: true },
  payees: { type: Array, required: true },
  // Categories a plat { id, label, type }, pour CategoryAutocomplete.
  flatCategories: { type: Array, required: true },
  // Index Map precalcules cote parent (id -> objet), pour eviter un scan
  // lineaire de accounts/categories a chaque ligne affichee.
  accountsById: { type: Map, required: true },
  categoriesById: { type: Map, required: true },
  // Map (nom de tiers normalise -> tiers[]) — plusieurs tiers peuvent
  // partager le meme nom pour des montants differents, voir Tiers#amount —
  // pour la categorisation automatique par tiers pendant l'edition.
  payeeIndex: { type: Map, required: true },
  todayIso: { type: String, required: true },
  selected: { type: Boolean, default: false },
  // Colonne « Solde » (liste filtrée sur un compte, voir services/accounts.js#runningBalanceById).
  showBalance: { type: Boolean, default: false },
  // Solde du compte juste après cette transaction (ordre chronologique), null si inconnu.
  balanceAfter: { type: Number, default: null }
})

/**
 * Comptes proposés en édition : les comptes actifs, plus le compte actuel de
 * la transaction même s'il est archivé (modifier une transaction déjà
 * présente reste permis, seul un déplacement VERS un compte archivé est
 * refusé — voir ServiceTransaction#applyPayload). Calculé seulement pour la
 * ligne en cours d'édition (le <select> n'existe que dans ce mode).
 */
const editableAccounts = computed(() =>
  props.accounts.filter(a => !a.archived || a.id === props.transaction.accountId)
)

// Les actions de ligne émettent la transaction affichée (voir hasId).
const emit = defineEmits({
  'start-edit': noPayload,
  'cancel-edit': noPayload,
  /** Champs saisis (voir buildEditForm), déjà validés par confirmEdit. */
  'confirm-edit': (payload) => !!payload && typeof payload === 'object',
  'toggle-validated': hasId,
  'toggle-periodic': hasId,
  'toggle-exceptional': hasId,
  /** (transaction, { range }) : Maj+clic ou Maj+Espace sélectionne la plage depuis la dernière ligne cochée. */
  'toggle-select': hasId,
  remove: hasId,
  split: hasId,
  duplicate: hasId
})

const editForm = ref(null)
const firstEditField = ref(null)
/** Erreurs de saisie de la ligne en édition, sous les champs (une seule ligne est éditée à la fois : ids uniques). */
const { errors, check, clear, invalidAttrs } = useFieldErrors({
  date: 'tx-edit-date',
  accountId: 'tx-edit-account',
  amount: 'tx-edit-amount'
})
const rowRef = ref(null)

function buildEditForm(t) {
  return {
    accountId: t.accountId,
    date: t.date,
    payee: t.payee || '',
    amount: t.amount,
    categoryId: t.categoryId ?? null,
    paymentMode: t.paymentMode || 'NONE',
    memo: displayMemo(t.memo),
    transferTransactionId: t.transferTransactionId ?? null,
    periodicExpense: !!t.periodicExpense,
    exceptional: !!t.exceptional,
    validated: !!t.validated
  }
}

// Valeur du champ Tiers au moment ou l'edition commence (voir le watch sur
// editForm.value?.payee plus bas) : sert a distinguer un VRAI changement de
// tiers (saisi/choisi par l'utilisateur pendant l'edition) du simple echo
// reactif declenche par le remplissage initial de editForm ci-dessous — ce
// dernier ne doit jamais a lui seul ecraser une categorie deja renseignee.
let payeeAtEditStart = null

watch(() => props.isEditing, (editing, wasEditing) => {
  if (editing) {
    clear()
    editForm.value = buildEditForm(props.transaction)
    payeeAtEditStart = editForm.value.payee
    nextTick(() => firstEditField.value?.focus?.())
  } else {
    editForm.value = null
    // Uniquement à la sortie d'une édition (pas au premier affichage) : le
    // focus était dans un champ de la ligne, qui vient de disparaître ; on le
    // rend à la ligne pour qu'un utilisateur clavier reprenne là où il était.
    if (!wasEditing) return
    const focusWasInRow = rowRef.value?.contains(document.activeElement)
    nextTick(() => {
      const lost = !document.activeElement || document.activeElement === document.body
      if (focusWasInRow || lost) rowRef.value?.focus({ preventScroll: true })
    })
  }
}, { immediate: true })

// Type ('EXPENSE'/'INCOME') deduit du signe du montant en cours d'edition,
// pour ne proposer dans CategoryAutocomplete que des categories du bon sens
// (jamais une categorie de revenu sur une depense ou l'inverse). Null tant
// que le montant est vide/nul : les deux groupes restent alors visibles.
const editAmountType = computed(() => {
  const amount = editForm.value?.amount
  if (amount == null || amount === 0 || amount === '') return null
  return amount < 0 ? 'EXPENSE' : 'INCOME'
})

/**
 * Categorisation automatique par tiers (voir Transactions.vue pour le detail
 * du raisonnement), sur CETTE ligne. Deux cas :
 * - categorie encore vide : rempli des l'ouverture de l'edition (ce watch se
 *   declenche aussi tout seul, par simple echo reactif, quand editForm vient
 *   d'etre rempli ci-dessus) — comportement historique, rien a perdre.
 * - categorie deja renseignee : n'est ecrasee que si le tiers a REELLEMENT
 *   change depuis l'ouverture de l'edition (voir payeeAtEditStart), jamais
 *   par le seul fait d'ouvrir la ligne — sinon rouvrir une transaction pour
 *   corriger juste la date, par exemple, ecraserait silencieusement une
 *   categorie choisie a la main. Corrige en revanche le cas d'une categorie
 *   deja mal pre-remplie par un tiers homonyme avant la desambiguisation par
 *   montant (voir findPayeeByName) : re-choisir/retaper le tiers suffit.
 */
watch(() => editForm.value?.payee, (payeeName) => {
  if (!editForm.value) return
  const payeeActuallyChanged = payeeName !== payeeAtEditStart
  if (editForm.value.categoryId && !payeeActuallyChanged) return
  const payee = findPayeeByName(props.payeeIndex, payeeName, editForm.value.amount)
  if (payee?.categoryId) editForm.value.categoryId = payee.categoryId
})

function accountName(id) {
  return props.accountsById.get(id)?.name || '—'
}

/** « Sans catégorie » seulement si une catégorie est attendue (pas pour un virement interne ou un ajustement). */
const awaitsCategory = computed(() => needsCategory(props.transaction))

/**
 * Raisons pour lesquelles la transaction ne peut pas être divisée ou
 * dupliquée (voir services/transactionRules.js), vides sinon : le bouton
 * reste cliquable — le clic explique le refus, utile sans info-bulle
 * (tactile) — mais apparaît désactivé, avec la raison en info-bulle.
 */
const splitBlockedReason = computed(() => splitBlocked(props.transaction))
const duplicateBlockedReason = computed(() => duplicateBlocked(props.transaction))

/** Devise du compte de la transaction : le montant s'affiche dans la monnaie réelle du compte. */
const accountCurrency = computed(() => props.accountsById.get(props.transaction.accountId)?.currency)

/** Info-bulle du tiers : libellé exact du relevé pour une transaction importée (utile quand le tiers a été renommé). */
const bankLabelTitle = computed(() => {
  const label = props.transaction.bankLabel
  return label && label !== props.transaction.payee ? `Libellé bancaire : ${label}` : undefined
})

/** Chemin « Parent › Catégorie », vide si la transaction n'a pas de catégorie connue. */
const categoryPath = computed(() => categoryChipInfo(props.transaction.categoryId, props.categoriesById)?.path || '')

/** Transaction prévue : date strictement postérieure à aujourd'hui (comparaison de dates ISO). */
const isFutureTransaction = computed(() => !!props.transaction.date && props.transaction.date > props.todayIso)

/** Tiers pour les libellés d'accessibilité. */
const payeeLabel = computed(() => props.transaction.payee || 'sans tiers')

/**
 * Transaction désignée dans le nom accessible des actions de la ligne
 * (« Supprimer la transaction Carrefour du 22/12/2026 ») : la liste des
 * boutons d'un lecteur d'écran affichait 50 « Supprimer cette transaction »
 * impossibles à distinguer.
 */
const transactionRef = computed(() => `la transaction ${payeeLabel.value} du ${formatDate(props.transaction.date)}`)

/** Pastille de statut : validée, prévue (rien à rapprocher) ou en attente de validation. */
const statusDot = computed(() => {
  if (props.transaction.validated) {
    return { tone: 'validated', title: 'Validée', ariaLabel: `Annuler la validation de ${transactionRef.value}` }
  }
  const ariaLabel = `Valider ${transactionRef.value}`
  return isFutureTransaction.value
    ? { tone: 'future', title: "Prévue — n'a pas encore eu lieu, pas de rapprochement à faire", ariaLabel }
    : { tone: 'pending', title: 'En attente de validation — cliquer pour valider', ariaLabel }
})

/** Libellé de la ligne pour les lecteurs d'écran quand elle reçoit le focus clavier. */
const rowLabel = computed(() => {
  const t = props.transaction
  const parts = [formatDate(t.date), payeeLabel.value, formatAmount(t.amount, accountCurrency.value), categoryPath.value || 'sans catégorie']
  return `${parts.join(', ')} — Entrée pour modifier, Espace pour sélectionner, V pour valider, D pour dupliquer`
})

/** Espace / V / Suppr sur la ligne qui a le focus : mêmes actions que ses cases et boutons (voir transactionRowAction). */
function onActionKey(event) {
  const action = transactionRowAction(event, props.isEditing)
  if (!action) return
  event.preventDefault()
  // Maj+Espace : sélection de la plage depuis la dernière ligne cochée.
  if (action === 'toggle-select') emit(action, props.transaction, { range: event.shiftKey })
  else emit(action, props.transaction)
}

/**
 * Clic sur la case de sélection (Maj : plage, voir services/rowSelection.js#toggleSelect).
 * La case est ensuite recalée sur l'état réel : un Maj+clic sur une case déjà
 * cochée la décoche nativement alors que la plage la garde sélectionnée, et
 * Vue ne la corrigerait pas (la prop `selected` n'a pas changé).
 */
function onSelectClick(event) {
  emit('toggle-select', props.transaction, { range: event.shiftKey })
  const checkbox = event.target
  nextTick(() => { checkbox.checked = props.selected })
}

/** Maj+clic sur la case : empêche le navigateur de surligner le texte entre les deux clics. */
function preventShiftTextSelection(event) {
  if (event.shiftKey) event.preventDefault()
}

/** Entrée : enregistre en mode édition, sinon ouvre l'édition si la ligne elle-même a le focus (voir rowKeyboard.js). */
function onEnter(event) {
  handleRowEnter(event, {
    isEditing: props.isEditing,
    confirm: confirmEdit,
    startEdit: () => emit('start-edit')
  })
}

function confirmEdit() {
  if (!editForm.value) return
  const valid = check({
    date: dateFieldError(editForm.value.date),
    accountId: editForm.value.accountId ? '' : 'Choisissez un compte.',
    amount: amountFieldError(editForm.value.amount, props.transaction.amount)
  })
  if (!valid) return
  // Copie : exactement les champs de buildEditForm, sans lien avec l'état local de la ligne.
  emit('confirm-edit', { ...editForm.value })
}
</script>

<style scoped>
tr {
  cursor: pointer;
}
/* Ligne atteinte au clavier (Tab) : cadre visible, à l'intérieur pour ne pas être rogné par le tableau. */
tr:focus-visible {
  outline: 2px solid var(--azure);
  outline-offset: -2px;
}
tr.row-editing {
  cursor: default;
  background: var(--ink-800);
  box-shadow: inset 3px 0 0 var(--azure);
}
tr.row-pending {
  box-shadow: inset 2px 0 0 var(--amber);
}
tr.row-selected td {
  background: var(--azure-dim);
}
tr.row-selected:hover td {
  background: var(--azure-dim);
}
/* En édition, chaque pixel compte (colonnes à largeur fixe) : marges
   réduites pour que la date, le compte et le mémo restent lisibles. */
tr.row-editing td {
  overflow: visible;
  padding-left: 4px;
  padding-right: 4px;
}
tr.row-editing input,
tr.row-editing select {
  width: 100%;
}
tr.row-editing input:not([type="checkbox"]),
tr.row-editing select {
  padding-left: 7px;
  padding-right: 6px;
  font-size: 13px;
}
tr.row-editing input[type="date"]::-webkit-calendar-picker-indicator {
  margin-left: 0;
  padding: 0;
}

td {
  padding-top: 10px;
  padding-bottom: 10px;
  /* Marges latérales resserrées : la place va au texte (tiers, catégorie). */
  padding-left: 8px;
  padding-right: 8px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Montants : jamais tronqués ni remplacés par « … », le montant exact doit
   toujours être lisible (la colonne est dimensionnée en conséquence). */
td.amount {
  overflow: visible;
  text-overflow: clip;
}
td:nth-child(5) {
  white-space: normal;
}

/*
 * Transaction future (date > aujourd'hui) : prevue mais pas encore
 * reellement survenue, dans l'esprit YNAB. Fond attenue + texte plus clair
 * pour la distinguer immediatement des transactions deja effectuees, tout
 * en restant lisible et sans bloquer l'edition/les actions habituelles.
 */
tr.row-future td {
  background: var(--ink-800);
  color: var(--text-faint);
}
/* Montant prévu en teinte neutre (--text-faint, ≥ 4,5:1) : le vert ou le rouge
   pâli à 55 % tombait à 2,2:1, illisible ; le signe reste écrit. */
tr.row-future td.amount.negative,
tr.row-future td.amount.positive {
  color: var(--text-faint);
}
tr.row-future:hover td {
  background: var(--ink-700);
}
.future-badge {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--ink-700);
  color: var(--text-muted);
  font-size: 11px;
  font-weight: 600;
  vertical-align: middle;
}

.status-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
}
.status-dot.validated {
  background: var(--mint-dim);
  color: var(--mint);
}
.status-dot.pending {
  background: transparent;
  border: 2px solid var(--amber);
  width: 18px;
  height: 18px;
}
/*
 * Transaction future en attente : ne reprend pas l'anneau ambre de .pending
 * (reserve aux transactions deja effectuees qui attendent un rapprochement
 * bancaire) — une transaction prevue n'a rien a rapprocher, l'ambre serait
 * trompeur. Teinte neutre alignee sur .row-future ci-dessous.
 */
.status-dot.future {
  background: var(--ink-700);
  border: 2px solid var(--ink-600);
}

/*
 * .row-actions est un <span> A L'INTERIEUR du <td>, pas sur le <td>
 * lui-meme : mettre display:flex directement sur un <td> lui fait perdre
 * son comportement de cellule de tableau (dont le centrage vertical
 * automatique dans la ligne), ce qui remontait le bouton en haut de la
 * ligne des qu'une autre colonne (ex : tiers sur plusieurs lignes) la
 * rendait plus haute que prevu. En restant un <span> inline-flex ordinaire,
 * le <td> parent garde son vertical-align:middle natif et centre le
 * contenu quelle que soit la hauteur de la ligne.
 */
.row-actions {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

/*
 * La colonne Actions reste toujours visible même si le tableau déborde
 * horizontalement (beaucoup de colonnes) : on la fixe à droite plutôt que
 * de forcer l'utilisateur à scroller jusqu'au bout pour supprimer/valider
 * une ligne.
 */
td:last-child {
  max-width: none;
  overflow: visible;
  text-align: center;
  position: sticky;
  right: 0;
  background: var(--ink-900);
  box-shadow: var(--sticky-edge-shadow);
}
tr:hover td:last-child {
  background: var(--ink-800);
}
tr.row-editing td:last-child {
  padding-left: 4px;
  padding-right: 4px;
  background: var(--ink-800);
}
/* Enregistrer / Annuler (.btn-icon, 30 px) tiennent dans la colonne
   d'actions (108 px) sans déborder du tableau. */
tr.row-editing .row-actions { gap: 4px; }
tr.row-future td:last-child {
  background: var(--ink-800);
}
/* Cellule d'actions fixe d'une ligne sélectionnée (survolée ou non) : même
   teinte que la ligne, mais OPAQUE (mélange avec la surface) pour ne pas
   laisser voir les colonnes qui défilent dessous. */
tr.row-selected td:last-child,
tr.row-selected:hover td:last-child {
  background: color-mix(in srgb, var(--azure) 14%, var(--ink-900));
}

.text-muted {
  color: var(--text-muted);
}

/*
 * Actions de ligne : boutons-icônes discrets, visibles seulement au survol
 * (ou au focus clavier, ou si la ligne est sélectionnée) pour alléger un
 * tableau consulté en permanence. Sur écran tactile (pas de survol), ils
 * restent toujours visibles.
 */
/* Styles communs des boutons-icônes dans style.css (.icon-btn) ; seulement plus compacts ici. */
.icon-btn { width: 28px; height: 28px; }
@media (hover: hover) {
  tr:not(.row-editing) .row-actions { opacity: 0; transition: opacity 0.12s; }
  tr:hover .row-actions,
  tr:focus-within .row-actions,
  tr.row-selected .row-actions { opacity: 1; }
}

.cat-none { color: var(--text-faint); font-size: 13px; }
/* Pastille neutre (niveaux de gris) plutôt que transparente : l'opacité la faisait
   tomber à 3,3:1, le gris garde la luminance de ses couleurs, donc leur contraste. */
tr.row-future .cat-chip { filter: grayscale(1); }

td.col-date { color: var(--text-muted); font-variant-numeric: tabular-nums; }
.col-payee { font-weight: 500; }
.status-dot .icon { width: 12px; height: 12px; stroke-width: 2.8; }
/* Téléphone : zone de toucher agrandie sans changer le dessin ; un doigt qui
   manquait la pastille ouvrait l'édition de la ligne. */
@media (max-width: 600px) {
  td.cell-status { overflow: visible; }
  .status-dot { position: relative; }
  .status-dot::after { content: ''; position: absolute; inset: -6px; }
}
</style>
