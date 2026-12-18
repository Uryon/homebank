<template>
  <div class="table-scroll">
    <table v-row-nav="'tr[data-transaction-id]'" class="transactions-table" :class="{ 'with-balance': showBalance }">
      <colgroup>
        <col class="col-select" />
        <col class="col-status" />
        <col class="col-date" />
        <col class="col-account" />
        <col class="col-payee" />
        <col class="col-category" />
        <col class="col-memo" />
        <col class="col-amount" />
        <col class="col-amount" />
        <col v-if="showBalance" class="col-amount" />
        <col class="col-monthly" />
        <col class="col-monthly" />
        <col class="col-actions" />
      </colgroup>
      <thead>
        <tr>
          <th class="num">
            <input
              type="checkbox"
              :checked="allSelected"
              title="Sélectionner/désélectionner toutes les transactions actuellement affichées"
              aria-label="Sélectionner/désélectionner toutes les transactions actuellement affichées"
              @change="emit('toggle-select-all')"
            />
          </th>
          <th title="Statut de validation (rapprochement bancaire)"><span class="sr-only">Statut</span></th>
          <SortHeader :sort="sort" sort-key="date" label="Date" title="Trier par date" @sort="emit('sort', $event)" />
          <th>Compte</th>
          <SortHeader :sort="sort" sort-key="payee" label="Tiers" title="Trier par tiers (A→Z)" @sort="emit('sort', $event)" />
          <th>Catégorie</th>
          <th>Mémo</th>
          <SortHeader class="num" :sort="sort" sort-key="expense" label="Dépense" title="Trier par dépense (la plus grosse en premier)" @sort="emit('sort', $event)" />
          <SortHeader class="num" :sort="sort" sort-key="income" label="Revenu" title="Trier par revenu (le plus gros en premier)" @sort="emit('sort', $event)" />
          <th v-if="showBalance" class="num" title="Solde du compte après chaque opération, dans l'ordre chronologique (solde initial compris)">Solde</th>
          <th class="num th-icon" title="Dépense périodique récurrente">
            <Icon name="refresh" size="sm" /><span class="sr-only">Récurrent</span>
          </th>
          <th class="num th-icon" title="Transaction exceptionnelle : exclue des tableaux de bord (ex : achat d'une voiture)">
            <Icon name="eyeOff" size="sm" /><span class="sr-only">Exception</span>
          </th>
          <th></th>
        </tr>
      </thead>

      <tbody>
        <template v-for="(t, index) in rows" :key="t.id">
        <!-- Intertitre à chaque changement de mois (liste triée par date décroissante) -->
        <tr v-if="monthHeaders.has(index)" class="month-row">
          <th :colspan="tableColumnCount" scope="rowgroup">
            <span class="month-row-label">{{ monthHeaders.get(index).label }}</span>
            <span class="month-row-meta">
              {{ pluralize(monthHeaders.get(index).count, 'transaction', 'transactions') }}
              · solde
              <span class="amount" :class="monthHeaders.get(index).total >= 0 ? 'positive' : 'negative'">{{ formatAmount(monthHeaders.get(index).total) }}</span>
            </span>
          </th>
        </tr>
        <TransactionRow
          :transaction="t"
          :is-editing="editingId === t.id"
          :accounts="accounts"
          :payees="payees"
          :flat-categories="flatCategories"
          :accounts-by-id="accountsById"
          :categories-by-id="categoriesById"
          :payee-index="payeeIndex"
          :today-iso="todayIso"
          :selected="selectedIds.has(t.id)"
          :show-balance="showBalance"
          :balance-after="runningBalances?.get(t.id) ?? null"
          @start-edit="emit('start-edit', t)"
          @cancel-edit="emit('cancel-edit')"
          @confirm-edit="emit('confirm-edit', $event)"
          @toggle-validated="emit('toggle-validated', $event)"
          @toggle-periodic="emit('toggle-periodic', $event)"
          @toggle-exceptional="emit('toggle-exceptional', $event)"
          @toggle-select="(transaction, options) => emit('toggle-select', transaction, options)"
          @remove="emit('remove', $event)"
          @split="emit('split', $event)"
          @duplicate="emit('duplicate', $event)"
        />
        </template>
      </tbody>
    </table>
  </div>
</template>

<script setup>
/**
 * Tableau de la page Transactions (en carte sur téléphone) : en-têtes
 * triables, intertitres de mois et une TransactionRow par opération. Aucune
 * donnée modifiée ici : toutes les actions sont émises vers Transactions.vue.
 */
import { computed } from 'vue'
import Icon from './Icon.vue'
import SortHeader from './SortHeader.vue'
import TransactionRow from './TransactionRow.vue'
import { formatAmount, pluralize, toLocalIsoDate } from '../services/format'
import { accountsById, categoriesById, flatCategories } from '../services/sharedData'
import { hasId, isString, noPayload } from '../services/emitValidators'

const props = defineProps({
  /** Transactions affichées (lot courant de la liste progressive). */
  rows: { type: Array, required: true },
  /** Intertitres de mois par index de ligne (voir services/monthGroups.js), vide hors ordre chronologique. */
  monthHeaders: { type: Map, required: true },
  /** Tri courant { key, dir } (voir services/transactionSort.js). */
  sort: { type: Object, default: null },
  /** Transaction en cours d'édition, null sinon. */
  editingId: { type: Number, default: null },
  /** Ids des transactions cochées. */
  selectedIds: { type: Set, required: true },
  /** Vrai si toutes les lignes affichées sont cochées. */
  allSelected: { type: Boolean, default: false },
  /** Solde du compte après chaque opération (Map par id), null sans colonne Solde. */
  runningBalances: { type: Map, default: null },
  accounts: { type: Array, required: true },
  payees: { type: Array, required: true },
  /** Tiers indexés par nom normalisé (voir services/payee.js#indexPayeesByName). */
  payeeIndex: { type: Map, required: true }
})

const emit = defineEmits({
  /** Clé de la colonne cliquée. */
  sort: isString,
  'toggle-select-all': noPayload,
  'start-edit': hasId,
  'cancel-edit': noPayload,
  /** Champs saisis (voir TransactionRow.vue). */
  'confirm-edit': (payload) => !!payload && typeof payload === 'object',
  'toggle-validated': hasId,
  'toggle-periodic': hasId,
  'toggle-exceptional': hasId,
  /** (transaction, { range }), voir TransactionRow.vue. */
  'toggle-select': hasId,
  remove: hasId,
  split: hasId,
  duplicate: hasId
})

const showBalance = computed(() => props.runningBalances !== null)

/** Colonnes du tableau (voir le colgroup) : 13 avec la colonne Solde, 12 sinon. */
const tableColumnCount = computed(() => (showBalance.value ? 13 : 12))

/** Une transaction dont la date (ISO) est postérieure à aujourd'hui est « prévue » (voir TransactionRow.vue). */
const todayIso = toLocalIsoDate()
</script>

<style scoped>
/* Colonnes étroites de sélection et de statut : la troncature des cellules (…)
   s'y déclenchait pour un simple espace et affichait un point après la case. */
.transactions-table thead th:first-child,
.transactions-table :deep(td:is(.cell-select, .cell-status)) { text-overflow: clip; }
/*
 * Volontairement pas d'overflow-x ici : un position:sticky sur le thead
 * (ci-dessous) ne colle au scroll de la PAGE que si aucun ancêtre entre lui
 * et le viewport n'a d'overflow non-visible (même overflow-x seul suffit à
 * casser la stickiness, voir memoire du projet). Si le tableau est trop
 * large pour l'ecran, c'est donc toute la page qui scrolle horizontalement
 * plutot qu'un scroll confine au tableau.
 */
.table-scroll {
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  background: var(--ink-900);
  box-shadow: var(--shadow-sm);
}
/* Largeurs calibrées pour tenir sans défilement horizontal sur un écran de
   1440 px (sidebar comprise) ; en dessous, c'est la page qui défile. */
.transactions-table {
  min-width: 1130px;
  width: 100%;
  table-layout: fixed;
}
/* Tiers et Catégorie sont les colonnes qu'on lit : elles prennent la place
   gagnée sur les cases à cocher (en-têtes en icônes) et sur le compte. */
.col-select { width: 36px; }
/* Assez large pour la date suivie du badge « Prévu » (transactions futures). */
.col-date { width: 146px; }
.col-status { width: 40px; }
.col-account { width: 84px; }
.col-payee { width: 200px; }
/* La catégorie prend toute la place restante ; le mémo, peu rempli, reste étroit. */
.col-category { width: auto; }
.col-memo { width: 56px; }
/* Sur grand écran, la catégorie a largement de quoi s'afficher : le mémo et
   le compte récupèrent de la place pour être lisibles sans troncature. */
@media (min-width: 1700px) {
  .col-memo { width: 200px; }
  .col-account { width: 150px; }
}
/* Assez large pour « -100 000,00 € » : jamais de troncature sur un montant. */
.col-amount { width: 104px; }
.col-monthly { width: 46px; }
.col-actions { width: 108px; } /* 3 boutons de 28 px (dupliquer, diviser, supprimer) + écarts et marges */
/* Portables (1 366 à 1 439 px) : le tableau tient sans barre de défilement
   horizontale, en prenant un peu sur le tiers. La colonne Solde réclame plus. */
@media (min-width: 601px) and (max-width: 1439px) {
  .transactions-table { min-width: 1060px; }
  .transactions-table.with-balance { min-width: 1110px; }
  .col-payee { width: 170px; }
  /* Colonne Catégorie étroite : la sous-catégorie seule reste lisible, le parent est dans l'infobulle. */
  .transactions-table :deep(td.col-cat .cat-parent) { display: none; }
}
@media (min-width: 601px) and (max-width: 1535px) {
  .transactions-table.with-balance .col-payee { width: 170px; }
  .transactions-table.with-balance :deep(td.col-cat .cat-parent) { display: none; }
}

/* Intertitre de mois : reste collé sous l'en-tête du tableau (43 px) pendant
   le défilement, pour toujours savoir quel mois on est en train de lire. */
.transactions-table .month-row th {
  position: sticky;
  top: calc(var(--tx-sticky-top) + 43px);
  z-index: 5;
  padding: 7px 12px;
  background: var(--surface-sunken);
  border-top: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line);
  text-align: left;
  white-space: nowrap;
  overflow: visible;
}
.month-row-label {
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 650;
  letter-spacing: -0.01em;
}
.month-row-meta {
  margin-left: 10px;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 500;
}
.month-row-meta .amount { font-size: 12px; }

.transactions-table th.th-icon {
  text-align: center;
  color: var(--text-faint);
}

.transactions-table th {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.transactions-table thead th {
  position: sticky;
  top: var(--tx-sticky-top);
  z-index: 6;
}

/*
 * La colonne Actions reste toujours visible même si le tableau déborde
 * horizontalement (beaucoup de colonnes) : on la fixe à droite plutôt que
 * de forcer l'utilisateur à scroller jusqu'au bout pour supprimer/valider
 * une ligne. Le style des cellules (td) correspondantes vit desormais dans
 * TransactionRow.vue, qui gere sa propre ligne. z-index plus eleve que le
 * thead sticky "simple" ci-dessus car cette cellule cumule top:0 ET right:0
 * (coin haut-droit) et doit rester au-dessus des td sticky (right:0) du
 * corps du tableau pendant le scroll.
 */
.transactions-table th:last-child {
  position: sticky;
  right: 0;
  background: var(--surface-sunken);
  z-index: 7;
  box-shadow: var(--sticky-edge-shadow);
}

.transactions-page .transactions-table {
  font-size: 13px;
  border-spacing: 0;
}

.transactions-page .transactions-table thead th {
  height: 43px;
  padding: 10px 8px;
  background: var(--table-head-bg);
  color: var(--table-head-text);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: .055em;
  text-transform: none;
  border-bottom: 1px solid var(--table-head-border);
}

/* Téléphone : chaque transaction devient une carte de deux lignes, au lieu d'un
   tableau de 12 colonnes où le montant sortait de l'écran.
     ligne 1 : sélection | tiers           | montant
     ligne 2 : statut    | date            | catégorie
   Compte, mémo, solde, cases périodique/exceptionnelle et actions restent accessibles
   en touchant la ligne (édition, où toutes les cellules s'empilent). */
@media (max-width: 600px) {
  .transactions-page .transactions-table {
    display: block;
    min-width: 0; /* annule les 640 px imposés aux tableaux mobiles (style.css) */
  }
  .transactions-table colgroup,
  .transactions-table thead { display: none; }
  .transactions-table tbody { display: block; }
  .transactions-table tbody :deep(tr) {
    display: grid;
    grid-template-columns: 34px minmax(0, 1fr) auto;
    align-items: center;
    border-bottom: 1px solid var(--line);
  }
  .transactions-table .month-row th { grid-column: 1 / -1; }
  /* Fond d'état (prévue, sélectionnée) porté par la carte entière : posé sur
     chaque cellule, il laissait des bandes blanches là où la grille n'est pas
     couverte (catégorie calée à droite, cellules de hauteurs différentes). */
  .transactions-page .transactions-table tbody :deep(tr:is(.row-future, .row-selected) td) { background: transparent; }
  .transactions-page .transactions-table tbody :deep(tr.row-future) { background: var(--ink-800); }
  .transactions-page .transactions-table tbody :deep(tr.row-selected) { background: var(--row-selected); }
  .transactions-page .transactions-table tbody :deep(td) {
    border-bottom: 0;
    padding: 5px 8px;
  }
  .transactions-table :deep(tr:not(.row-editing) td:is(.cell-account, .cell-memo, .cell-balance, .cell-periodic, .cell-exceptional, .cell-actions)),
  .transactions-table :deep(td:is(.cell-expense, .cell-income):empty) { display: none; }
  .transactions-table :deep(td.cell-select) { grid-area: 1 / 1; padding-bottom: 0; }
  .transactions-table :deep(td.col-payee) { grid-area: 1 / 2; padding-bottom: 0; font-size: 13.5px; font-weight: 600; }
  .transactions-table :deep(td:is(.cell-expense, .cell-income)) { grid-area: 1 / 3; padding-bottom: 0; font-size: 13.5px; }
  .transactions-table :deep(td.cell-status) { grid-area: 2 / 1; padding-top: 2px; }
  .transactions-table :deep(td.col-date) { grid-area: 2 / 2; padding-top: 2px; color: var(--text-muted); }
  .transactions-table :deep(td.col-cat) { grid-area: 2 / 3; padding-top: 2px; justify-self: end; max-width: 52vw; }
  /* Sous-catégorie seule : la catégorie parente (dans l'infobulle) tronquait les deux noms. */
  .transactions-table :deep(td.col-cat .cat-parent) { display: none; }
  /* Édition : un champ par ligne, sur toute la largeur. */
  .transactions-table :deep(tr.row-editing td) { grid-column: 1 / -1; }
  .transactions-table :deep(tr.row-editing td.cell-select) { display: none; }
  .transactions-table :deep(tr.row-editing td[data-label]) {
    display: flex;
    align-items: center;
    gap: 8px;
    text-align: left;
  }
  .transactions-table :deep(tr.row-editing td[data-label] input) { width: auto; flex: 0 0 auto; margin: 0; }
  .transactions-table :deep(tr.row-editing td[data-label]::after) {
    content: attr(data-label);
    font-size: 13px;
    color: var(--text-muted);
  }
}
</style>
