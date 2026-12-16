<template>
  <div class="toolbar transactions-toolbar">
    <div class="form-field">
      <label for="tx-filter-account">Compte</label>
      <select id="tx-filter-account" v-model="filterAccount">
        <option :value="null">Tous les comptes</option>
        <option v-for="a in accounts" :key="a.id" :value="a.id">{{ accountOptionLabel(a) }}</option>
      </select>
    </div>

    <div class="form-field">
      <span class="form-field-label">Période</span>
      <MonthYearFilter
        :month="filterMonth"
        :year="filterYear"
        :available-years="availableYears"
        @update:month="filterMonth = $event"
        @update:year="filterYear = $event"
      />
    </div>

    <div class="toolbar-divider" aria-hidden="true"></div>

    <div class="toolbar-actions">
      <button
        class="chip"
        :class="{ active: pendingOnly }"
        :aria-pressed="pendingOnly"
        @click="pendingOnly = !pendingOnly"
        :title="pendingOnly ? 'Revenir à toutes les transactions' : 'N\'afficher que les transactions à traiter'"
      >
        À traiter <span class="chip-count">{{ pendingCount }}</span>
      </button>

      <button
        class="chip"
        :class="{ active: uncategorizedOnly }"
        :aria-pressed="uncategorizedOnly"
        @click="uncategorizedOnly = !uncategorizedOnly"
        :title="uncategorizedOnly ? 'Revenir à toutes les transactions' : 'N\'afficher que les transactions sans catégorie'"
      >
        Sans catégorie <span class="chip-count">{{ uncategorizedCount }}</span>
      </button>

      <!-- Actions en masse affichées seulement s'il y a des transactions à traiter. -->
      <template v-if="pendingCount > 0">
        <button
          class="btn"
          :disabled="validating"
          @click="emit('validate-all')"
        >
          {{ validating ? 'Validation…' : `Tout valider (${pendingCount})` }}
        </button>

        <button
          class="btn danger"
          :disabled="deletingPending"
          @click="emit('delete-pending')"
        >
          {{ deletingPending ? 'Suppression…' : `Supprimer les non validées` }}
        </button>
      </template>
    </div>

    <div v-if="drillDown" class="drill-down-filter" role="status">
      <span class="form-field-label">Depuis le tableau de bord</span>
      <span class="chip active drill-down-chip">
        {{ drillDown.label }}
        <button type="button" class="drill-down-clear" title="Retirer ce filtre" aria-label="Retirer le filtre du tableau de bord" @click="emit('clear-drill-down')">
          <Icon name="x" size="sm" />
        </button>
      </span>
      <span v-if="drillDownHasSmoothed" class="drill-down-note">
        Le tableau de bord lisse les catégories annuelles sur 12 mois : le total ici peut donc différer.
      </span>
    </div>

    <div class="form-field search-field">
      <span class="label-with-help">
        <label for="tx-search">Rechercher</label>
        <InfoTip label="recherche">
          Tapez un tiers, une catégorie, un mémo ou un montant. Plusieurs critères séparés par <code>;</code> doivent tous correspondre (ex : <code>Bouygues;29,99</code>). Entre guillemets, le critère doit correspondre exactement au lieu de simplement être contenu (ex : <code>"CAF"</code>).
          Un montant précédé de <code>&gt;</code>, <code>&lt;</code> ou <code>=</code> compare les montants (ex : <code>&gt; 100</code>, <code>&lt;= -20</code>).
        </InfoTip>
      </span>
      <input id="tx-search" v-model="searchQuery" placeholder="Tiers, catégorie, mémo, montant… ex : > 100" />
      <div v-if="foundCount !== null" class="text-hint">
        {{ pluralize(foundCount, 'transaction trouvée', 'transactions trouvées') }}
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * Barre de filtres de la page Transactions : compte, période, « À traiter »,
 * « Sans catégorie », actions sur les transactions en attente, critère reçu
 * du tableau de bord et recherche. Collée en haut pendant le défilement (la
 * page mesure sa hauteur pour placer l'en-tête du tableau dessous).
 */
import Icon from './Icon.vue'
import InfoTip from './InfoTip.vue'
import MonthYearFilter from './MonthYearFilter.vue'
import { accountOptionLabel } from '../services/accounts'
import { pluralize } from '../services/format'

const filterAccount = defineModel('filterAccount', { type: Number, default: null })
const filterMonth = defineModel('filterMonth', { type: Number, default: null })
const filterYear = defineModel('filterYear', { type: Number, default: null })
const pendingOnly = defineModel('pendingOnly', { type: Boolean, default: false })
const uncategorizedOnly = defineModel('uncategorizedOnly', { type: Boolean, default: false })
const searchQuery = defineModel('searchQuery', { type: String, default: '' })

defineProps({
  accounts: { type: Array, required: true },
  availableYears: { type: Array, required: true },
  pendingCount: { type: Number, required: true },
  uncategorizedCount: { type: Number, required: true },
  validating: { type: Boolean, default: false },
  deletingPending: { type: Boolean, default: false },
  /** Critère reçu du tableau de bord (voir services/drillDown.js), null sinon. */
  drillDown: { type: Object, default: null },
  drillDownHasSmoothed: { type: Boolean, default: false },
  /** Nombre de transactions trouvées par une recherche de montant (« > 100 »), null sinon. */
  foundCount: { type: Number, default: null }
})

const emit = defineEmits(['validate-all', 'delete-pending', 'clear-drill-down'])
</script>

<style scoped>
/* Recherche : poussée à droite de la barre d'outils. */
.search-field { margin-left: auto; }
/* Filtre reçu du tableau de bord : pastille active avec bouton de retrait. */
.drill-down-filter { display: flex; flex-direction: column; gap: 6px; }
.drill-down-chip { gap: 6px; padding-right: 4px; cursor: default; }
.drill-down-clear {
  display: inline-flex;
  border: 0;
  border-radius: 50%;
  padding: 2px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.drill-down-note { font-size: 12px; color: var(--amber); max-width: 320px; }
.drill-down-clear:hover { background: color-mix(in srgb, var(--brand-text) 20%, transparent); }

/*
 * Separe visuellement les filtres (Compte, Periode) des actions en masse
 * (À traiter / Non categorisees / Tout valider) dans la barre d'outils :
 * sans ca, les 6 champs/boutons se suivaient avec le meme poids visuel et le
 * groupe "actions" se noyait parmi les filtres.
 */
.toolbar-divider {
  align-self: stretch;
  width: 1px;
  margin: 2px 3px 0;
  background: var(--line-strong);
}
.toolbar-actions {
  display: flex;
  align-items: center;
  align-self: flex-end;
  gap: 7px;
  flex-wrap: wrap;
}

.text-hint {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 4px;
  line-height: 1.4;
}

/*
 * Barre de filtres toujours visible : collée en haut pendant le défilement.
 * La 2e ombre, pleine et de la couleur du fond de page, masque les lignes qui
 * défilent dans l'écart de 14 px entre la barre et l'en-tête du tableau.
 */
.transactions-toolbar {
  position: sticky;
  top: 0;
  z-index: 8;
  align-items: flex-end;
  gap: 14px;
  padding: 16px;
  margin: 0 0 14px;
  background: var(--ink-900);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm), 0 15px 0 0 var(--ink-950);
}

/* Mobile : la barre (sur plusieurs lignes) prendrait la moitié de l'écran ;
   elle défile normalement (la page annule alors sa hauteur réservée). */
@media (max-width: 760px) {
  .transactions-toolbar {
    position: static;
    box-shadow: var(--shadow-sm);
  }
}

.transactions-toolbar .form-field {
  min-width: 150px;
}

.transactions-toolbar .form-field select,
.transactions-toolbar .form-field input {
  min-height: 38px;
}

.transactions-toolbar .form-field:has(#tx-search) {
  min-width: 230px;
  flex: 1 1 260px;
}

.transactions-toolbar #tx-search {
  width: 100%;
  min-width: 0 !important;
}

.transactions-toolbar .toolbar-actions .btn {
  min-height: 36px;
  white-space: nowrap;
}

.transactions-toolbar .chip {
  min-height: 34px;
  background: var(--surface-sunken);
}

.transactions-toolbar .chip.active {
  background: var(--brand);
  color: var(--brand-text);
}

@media (max-width: 1180px) {
  .transactions-toolbar {
    align-items: stretch;
  }
  .transactions-toolbar .toolbar-divider {
    display: none;
  }
  .transactions-toolbar .toolbar-actions {
    flex: 1 1 100%;
    align-self: auto;
  }
  .transactions-toolbar .form-field:has(#tx-search) {
    flex: 1 1 240px;
  }
}

@media (max-width: 700px) {
  .transactions-toolbar {
    padding: 12px;
    gap: 10px;
  }
  .transactions-toolbar .form-field,
  .transactions-toolbar .form-field:has(#tx-search) {
    flex: 1 1 100%;
    min-width: 0;
  }
  .transactions-toolbar .toolbar-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .transactions-toolbar .toolbar-actions .btn {
    white-space: normal;
  }
}
</style>
