<template>
  <table v-row-nav="'tr[data-payee-id]'" class="payees-table">
    <colgroup>
      <col class="col-select" />
      <col class="col-name" />
      <col class="col-pattern" />
      <col class="col-amount" />
      <col class="col-count" />
      <col class="col-last-date" />
      <col />
      <col class="col-actions" />
    </colgroup>
    <thead>
      <tr>
        <th>
          <input
            type="checkbox"
            :checked="allSelected"
            title="Sélectionner / désélectionner tous les tiers actuellement affichés"
            aria-label="Sélectionner / désélectionner tous les tiers actuellement affichés"
            @change="emit('toggle-select-all')"
          />
        </th>
        <SortHeader :sort="sort" sort-key="name" label="Nom" @sort="emit('sort', $event)" />
        <th>
          Motif de reconnaissance
          <InfoTip label="motif de reconnaissance">
            Le texte qui retrouve ce tiers dans le libellé bancaire, quelle que soit la casse :
            <code>Carrefour</code> reconnaît « CB CARREFOUR MARKET 12/03 ». Utilisé à l'import
            et pour reprendre la catégorie du tiers.
          </InfoTip>
        </th>
        <th class="num">
          Montant
          <InfoTip label="montant associé">
            Vide : le tiers est reconnu quel que soit le montant. Rempli : seulement pour ce montant
            (utile pour distinguer deux abonnements chez le même opérateur).
          </InfoTip>
        </th>
        <SortHeader class="num" :sort="sort" sort-key="count" label="Transactions" title="Trier par nombre de transactions" @sort="emit('sort', $event)" />
        <SortHeader class="num" :sort="sort" sort-key="lastDate" label="Dernière" title="Trier par date de la dernière transaction" @sort="emit('sort', $event)" />
        <th>Catégorie associée</th>
        <th></th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="p in payees"
        :key="p.id"
        :data-payee-id="p.id"
        :class="{ 'row-editing': editingId === p.id }"
        :tabindex="editingId === p.id ? undefined : 0"
        :aria-label="editingId === p.id ? undefined : `${p.name} — Entrée pour modifier`"
        @click="editingId !== p.id && startEdit(p)"
        @keydown.enter="onRowEnter($event, p)"
        @keydown.esc="cancelEdit"
      >
        <td class="cell-select" @click.stop><input type="checkbox" :value="p.id" v-model="selectedIds" :aria-label="'Sélectionner ' + p.name" /></td>

        <template v-if="editingId === p.id">
          <td class="cell-name" data-label="Nom" @click.stop>
            <input id="payee-edit-name" v-model="editForm.name" maxlength="255" ref="firstEditField" aria-label="Nom" v-bind="editInvalidAttrs('name')" @input="clearEditError('name')" />
            <FieldError id="payee-edit-name-error" :message="editErrors.name" />
          </td>
          <td class="cell-pattern" data-label="Motif de reconnaissance" @click.stop>
            <input id="payee-edit-pattern" v-model="editForm.pattern" aria-label="Motif de reconnaissance" placeholder="Ex : Carrefour" v-bind="editInvalidAttrs('pattern')" @input="clearEditError('pattern')" />
            <FieldError id="payee-edit-pattern-error" :message="editErrors.pattern" />
          </td>
          <td class="num cell-amount" data-label="Montant (vide : tous)" @click.stop>
            <AmountInput v-model="editForm.amount" aria-label="Montant" placeholder="Tous" title="Vide : le tiers est reconnu quel que soit le montant" />
          </td>
          <td class="num usage-cell">{{ usageOf(usage, p.id).count }}</td>
          <td class="num usage-cell usage-date">{{ lastUsageLabel(p.id) }}</td>
          <td class="cell-category" data-label="Catégorie associée" @click.stop>
            <label for="payee-edit-category" class="sr-only">Catégorie associée</label>
            <CategoryAutocomplete
              id="payee-edit-category"
              v-model="editForm.categoryId"
              :categories="flatCategories"
              placeholder="Aucune"
            />
          </td>
          <td @click.stop class="row-actions">
            <button class="btn btn-icon" title="Enregistrer (Entrée)" aria-label="Enregistrer" @click="confirmEdit"><Icon name="check" /></button>
            <button class="btn secondary btn-icon" title="Annuler (Échap)" aria-label="Annuler" @click="cancelEdit"><Icon name="x" /></button>
          </td>
        </template>
        <template v-else>
          <td class="cell-name">
            <span class="cell-name-text">{{ p.name }}</span>
            <!-- Téléphone seulement (colonne Montant masquée) : distingue deux tiers de même nom. -->
            <span v-if="p.amount != null" class="cell-name-amount" :title="'Reconnu seulement pour ' + formatAmount(p.amount)">{{ formatAmount(p.amount) }}</span>
          </td>
          <td class="cell-pattern">
            <span class="pattern-segments">
              <code v-for="(segment, index) in patternSegmentsById.get(p.id)" :key="index">{{ segment }}</code>
            </span>
          </td>
          <td class="num cell-amount">{{ p.amount != null ? formatAmount(p.amount) : '' }}</td>
          <td class="num usage-cell" :class="{ unused: !usageOf(usage, p.id).count }">
            <RouterLink
              v-if="usageOf(usage, p.id).count"
              class="usage-link"
              :to="{ path: '/transactions', query: { search: transactionSearchForPayee(p) } }"
              :title="'Voir les transactions de ' + p.name"
              :aria-label="usageLinkLabel(p)"
              @click.stop
            >
              <span class="usage-count">{{ usageOf(usage, p.id).count }}</span>
              <span class="usage-unit">{{ usageUnitLabel(usageOf(usage, p.id).count) }}</span>
            </RouterLink>
            <template v-else>
              <span class="usage-count">0</span>
              <span class="usage-unit">{{ usageUnitLabel(0) }}</span>
            </template>
          </td>
          <td class="num usage-cell usage-date">{{ lastUsageLabel(p.id) }}</td>
          <td class="cell-category">
            <CategoryChip v-if="p.categoryId" :category-id="p.categoryId" :categories-by-id="categoriesById" />
            <button
              v-else-if="suggestions.has(p.id)"
              type="button"
              class="category-suggestion"
              :disabled="applyingSuggestionId === p.id"
              :title="suggestions.get(p.id).title"
              :aria-label="`Suggestion : ${suggestions.get(p.id).path} — appliquer à ${p.name}`"
              @click.stop="emit('apply-suggestion', p)"
            >
              {{ applyingSuggestionId === p.id ? 'Application…' : `Suggestion : ${suggestions.get(p.id).path}` }}
            </button>
            <template v-else>—</template>
          </td>
          <td class="row-actions" @click.stop>
            <div class="hover-actions">
              <button
                class="icon-btn danger"
                :title="deleteTitle(p)"
                :aria-label="'Supprimer ' + p.name"
                :aria-disabled="usageOf(usage, p.id).count ? 'true' : undefined"
                @click="emit('remove', p)"
              ><Icon name="trash" /></button>
            </div>
          </td>
        </template>
      </tr>
    </tbody>
  </table>
</template>

<script setup>
/**
 * Tableau de la page Tiers (en cartes sur téléphone), édition en ligne
 * comprise. Les actions sont émises vers Payees.vue ; l'édition vient de
 * services/payeeRowActions.js.
 */
import { computed } from 'vue'
import AmountInput from './AmountInput.vue'
import CategoryAutocomplete from './CategoryAutocomplete.vue'
import CategoryChip from './CategoryChip.vue'
import FieldError from './FieldError.vue'
import Icon from './Icon.vue'
import InfoTip from './InfoTip.vue'
import SortHeader from './SortHeader.vue'
import { transactionSearchForPayee } from '../services/categories'
import { hasId, isString, noPayload } from '../services/emitValidators'
import { formatAmount, formatDate, pluralize } from '../services/format'
import { splitPatternSegments } from '../services/payee'
import { usageOf } from '../services/payeeUsage'
import { categoriesById, flatCategories } from '../services/sharedData'

const props = defineProps({
  /** Tiers affichés (lot courant de la liste progressive). */
  payees: { type: Array, required: true },
  /** Utilisation par tiers (voir services/payeeUsage.js#usageByPayeeId). */
  usage: { type: Map, required: true },
  /** Tri courant { key, dir }, null = ordre d'origine. */
  sort: { type: Object, default: null },
  /** Édition en ligne (voir services/payeeRowActions.js), la même pendant toute la vie de la page. */
  editing: { type: Object, required: true },
  /** Vrai si tous les tiers filtrés sont cochés. */
  allSelected: { type: Boolean, default: false },
  /** Catégorie suggérée par tiers : Map id -> { path, title }. */
  suggestions: { type: Map, required: true },
  /** Tiers dont la suggestion est en cours d'application, null sinon. */
  applyingSuggestionId: { type: Number, default: null }
})

/** Ids des tiers cochés. */
const selectedIds = defineModel('selectedIds', { type: Array, required: true })

const emit = defineEmits({
  /** Clé de la colonne cliquée. */
  sort: isString,
  'toggle-select-all': noPayload,
  'apply-suggestion': hasId,
  remove: hasId
})

const {
  editingId, editForm, firstEditField, startEdit, cancelEdit, confirmEdit, onRowEnter,
  editErrors, clearEditError, editInvalidAttrs
} = props.editing

/** Segments du motif de chaque tiers, découpés une seule fois (affichés en pastilles séparées). */
const patternSegmentsById = computed(() => new Map(props.payees.map(p => [p.id, splitPatternSegments(p.pattern)])))

/** Date de la dernière transaction du tiers, « — » s'il n'en a aucune. */
function lastUsageLabel(payeeId) {
  const { lastDate } = usageOf(props.usage, payeeId)
  return lastDate ? formatDate(lastDate) : '—'
}

/**
 * Info-bulle du bouton Supprimer : un tiers utilisé ne peut pas être supprimé
 * (voir remove), le bouton apparaît alors désactivé et en donne la raison.
 */
function deleteTitle(payee) {
  const usedBy = usageOf(props.usage, payee.id).count
  return usedBy
    ? `Utilisé par ${pluralize(usedBy, 'transaction', 'transactions')} : fusionnez-le avec un autre tiers plutôt que de le supprimer`
    : 'Supprimer le tiers'
}

/** Unité affichée après le nombre de transactions, seulement en disposition carte (téléphone) où la colonne n'a plus d'en-tête. */
function usageUnitLabel(count) {
  return count > 1 ? 'transactions' : 'transaction'
}

/**
 * Nom accessible du lien vers les transactions du tiers : sans lui, un
 * lecteur d'écran lisait « 9transactions » (nombre et unité collés, l'unité
 * étant d'ailleurs masquée sur grand écran), sans dire de quel tiers.
 */
function usageLinkLabel(payee) {
  return `Voir ${pluralize(usageOf(props.usage, payee.id).count, 'transaction', 'transactions')} de ${payee.name}`
}
</script>

<style scoped>
.payees-page .payees-table tbody tr {
  cursor: pointer;
}
/* Ligne atteinte au clavier (Tab) : cadre visible à l'intérieur de la ligne. */
.payees-page .payees-table tbody tr:focus-visible {
  outline: 2px solid var(--azure);
  outline-offset: -2px;
}
.payees-table tbody tr.row-editing {
  cursor: default;
  box-shadow: inset 3px 0 0 var(--azure);
  position: relative;
  z-index: 5;
}
.payees-table tbody tr.row-editing input,
.payees-table tbody tr.row-editing select {
  width: 100%;
}
/* Permet au menu deroulant de l'autocompletion de categorie de deborder
   de la cellule/ligne sans etre coupe. */
.payees-table tbody tr.row-editing td {
  overflow: visible;
}
/*
 * Bouton de suggestion de categorie (voir la prop suggestions) : bordure en
 * pointilles + teinte ambre pour bien le distinguer d'une categorie deja
 * assignee (texte simple) — signale visuellement "proposition a valider",
 * pas une valeur deja actee.
 */
.category-suggestion {
  /* Suggestion trop longue pour la colonne : tronquée (texte complet dans
     l'infobulle) au lieu de passer sous la colonne d'actions fixe. Pas
     d'inline-flex : les points de suspension ne s'y appliquent pas. */
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: middle;
  border: 1px dashed var(--amber);
  background: var(--amber-dim);
  color: var(--amber);
  border-radius: var(--radius-sm);
  padding: 3px 9px;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
/* Téléphone : hauteur minimale d'une zone de toucher. */
@media (max-width: 600px) {
  .category-suggestion { min-height: 24px; }
}
.category-suggestion:hover:not(:disabled) {
  background: var(--amber);
  color: var(--on-accent);
}
.category-suggestion:disabled {
  opacity: 0.6;
  cursor: default;
}

/* Pas de display:flex sur la cellule elle-même : elle cesserait d'être une
   cellule de tableau et ne s'étirerait plus à la hauteur de la ligne
   (bande décalée dans la colonne fixe à droite). */
td.row-actions {
  text-align: right;
  white-space: nowrap;
}
td.row-actions > .btn + .btn {
  margin-left: 4px;
}
/* En édition, Enregistrer + Annuler (2 × 30 px) occupent toute la colonne (72 px) */
tr.row-editing td.row-actions {
  padding-left: 4px;
  padding-right: 4px;
}
.payees-table tbody tr:has(input[type="checkbox"]:checked) {
  background: var(--azure-dim);
}

.payees-page .payees-table thead th {
  position: sticky;
  top: 0;
  z-index: 6;
  background: var(--table-head-bg);
  color: var(--table-head-text);
  font-size: 12.5px;
  font-weight: 600;
  text-transform: none;
}
.payees-table th:last-child,
.payees-table td:last-child {
  position: sticky;
  right: 0;
  background: var(--ink-900);
  box-shadow: var(--sticky-edge-shadow);
}
/*
 * z-index plus eleve que le thead sticky "simple" ci-dessus car cette
 * cellule cumule top:0 ET right:0 (coin haut-droit), et doit rester
 * au-dessus de tr.row-editing (z-index: 5) et des td sticky (right:0) du
 * corps du tableau pendant le scroll.
 */
.payees-table thead th:last-child {
  z-index: 7;
}
.payees-table tbody tr:hover td:last-child {
  background: var(--ink-800);
}
.payees-table tbody tr.row-editing td:last-child {
  background: var(--ink-800);
}

/* Largeurs des colonnes (colgroup), la catégorie prend la place restante. */
.col-select { width: 44px; }
.col-name { width: 21%; }
.col-pattern { width: 18%; }
.col-amount { width: 100px; }
/* Montant repris dans la cellule du nom, sur téléphone seulement (voir @media plus bas). */
.cell-name-amount { display: none; }
.col-count { width: 118px; }
.col-last-date { width: 104px; }
.col-actions { width: 72px; }
/* table-layout fixed : les largeurs du <colgroup> sont respectées (sinon le
   navigateur les répartit selon le contenu et le nom s'étale sur 4 lignes). */
.payees-page .payees-table { border-collapse: separate; border-spacing: 0; table-layout: fixed; width: 100%; min-width: 1000px; }
.payees-page .payees-table tbody td { padding-top: 13px; padding-bottom: 13px; border-bottom: 1px solid var(--line); }
.payees-page .payees-table tbody tr:last-child td { border-bottom: 0; }
.payees-page .payees-table tbody tr:hover { background: var(--row-hover); }
.payees-page .payees-table tbody tr.row-editing { background: var(--azure-dim); }
.payees-page code { border-radius: 5px; padding: 3px 6px; background: var(--ink-800); color: var(--text-muted); }
/* Utilisation : nombre de transactions et date de la dernière, tiers inutilisés atténués. */
.usage-cell { white-space: nowrap; font-variant-numeric: tabular-nums; }
.usage-count { font-weight: 600; color: var(--text-primary); }
/* Nombre de transactions cliquable : ouvre la liste filtrée sur ce tiers. */
.usage-link { color: inherit; text-decoration: none; }
.usage-link:hover .usage-count, .usage-link:focus-visible .usage-count { color: var(--azure); text-decoration: underline; }
.usage-date { color: var(--text-muted); font-size: 13px; }
.usage-cell.unused .usage-count { color: var(--text-faint); font-weight: 500; }

/* Un segment de motif = une pastille : jamais coupée au milieu, les segments passent à la ligne entre eux. */
.pattern-segments { display: flex; flex-wrap: wrap; gap: 4px; }
.pattern-segments code { white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.usage-unit { display: none; }

/* Téléphone : chaque tiers devient une carte de deux lignes, au lieu d'un
   tableau de 1000 px où seul le nom restait visible.
     ligne 1 : sélection | nom                              | suppression
     ligne 2 :           | catégorie (ou suggestion)
     ligne 3 :           | n transactions · dernière le …
   Motif et montant restent accessibles en touchant la carte (édition, où les
   champs s'empilent avec leur libellé). Même principe que Transactions.vue. */
@media (max-width: 600px) {
  .payees-page .payees-table { display: block; min-width: 0; }
  .payees-table colgroup,
  .payees-table thead { display: none; }
  .payees-table tbody { display: block; }
  .payees-table tbody tr {
    display: grid;
    grid-template-columns: 34px max-content minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 4px;
    border-bottom: 1px solid var(--line);
  }
  .payees-table tbody tr:last-child { border-bottom: 0; }
  .payees-page .payees-table tbody td {
    border-bottom: 0;
    padding: 6px 8px;
    text-align: left;
  }
  /* La colonne d'actions n'est plus collée au bord droit (plus de défilement horizontal). */
  .payees-table td:last-child,
  .payees-table tbody tr:hover td:last-child { position: static; box-shadow: none; background: transparent; }
  .payees-table tr:not(.row-editing) td:is(.cell-pattern, .cell-amount) { display: none; }
  .payees-table td.cell-select { grid-area: 1 / 1; }
  .payees-table td.cell-name { grid-area: 1 / 2 / 2 / 4; font-weight: 600; min-width: 0; }
  /* Nom tronqué au besoin, montant du tiers (colonne masquée ici) toujours visible à sa suite. */
  .payees-table tr:not(.row-editing) td.cell-name { display: flex; align-items: baseline; gap: 6px; }
  .cell-name-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cell-name-amount { display: inline; flex-shrink: 0; font-weight: 500; font-variant-numeric: tabular-nums; color: var(--text-muted); }
  .payees-table td.row-actions { grid-area: 1 / 4; padding-top: 0; padding-bottom: 0; }
  .payees-table td.cell-category { grid-area: 2 / 2 / 3 / 5; padding-top: 0; padding-bottom: 2px; min-width: 0; }
  .payees-table td.usage-cell { grid-area: 3 / 2; padding-top: 2px; padding-right: 0; font-size: 13px; }
  .payees-table td.usage-date { grid-area: 3 / 3 / 4 / 5; padding-left: 0; overflow: hidden; text-overflow: ellipsis; }
  .payees-table td.usage-date::before { content: '· dernière le '; }
  .usage-unit { display: inline; margin-left: 0.25em; color: var(--text-muted); font-weight: 400; }
  /* Survol absent sur téléphone : bouton de suppression toujours visible. */
  .payees-table .hover-actions .icon-btn { opacity: 1; }

  /* Édition : un champ par ligne, sur toute la largeur, avec son libellé. */
  .payees-table tbody tr.row-editing td { grid-column: 1 / -1; grid-row: auto; justify-self: stretch; max-width: none; }
  .payees-table tr.row-editing td:is(.cell-select, .usage-cell) { display: none; }
  .payees-table tr.row-editing td[data-label]::before {
    content: attr(data-label);
    display: block;
    margin-bottom: 4px;
    font-size: 12px;
    font-weight: 500;
    color: var(--text-muted);
  }
  .payees-table tr.row-editing td.row-actions { text-align: right; padding-bottom: 10px; }
}
</style>
