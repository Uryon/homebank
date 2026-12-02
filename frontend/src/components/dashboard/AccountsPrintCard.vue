<template>
  <div v-if="rows.length" class="card accounts-print-card">
    <div class="accounts-print-header">
      <span class="stat-label">Comptes</span>
      <span class="accounts-print-count">{{ countLabel }}</span>
    </div>
    <ul class="accounts-print-list">
      <li v-for="entry in rows" :key="entry.account.id" class="accounts-print-item">
        <span class="accounts-print-dot" :class="entry.typeClass"></span>
        <span class="accounts-print-name">{{ entry.account.name }}</span>
        <span class="accounts-print-balance amount" :class="entry.balanceClass">
          {{ entry.formattedBalance }}
        </span>
      </li>
    </ul>
  </div>
</template>

<script setup>
/**
 * Liste des comptes réservée à l'export PDF : masquée à l'écran, où la
 * sidebar l'affiche déjà (la sidebar est justement retirée du PDF, voir
 * style.css). Comptes actifs seulement, comme la sidebar qu'elle remplace.
 */
import { computed } from 'vue'
import { accountBalanceRows, accountCountLabel, activeAccounts, sortAccountsForDisplay } from '../../services/accounts'

const props = defineProps({
  /** Comptes du cache partagé (dataStore.state.accounts). */
  accounts: { type: Array, required: true },
  /** Soldes par id de compte (dataStore.state.balances). */
  balances: { type: Object, required: true }
})

const rows = computed(() => accountBalanceRows(sortAccountsForDisplay(activeAccounts(props.accounts)), props.balances))
const countLabel = computed(() => accountCountLabel(rows.value.length))
</script>

<style scoped>
/* N'existe qu'a l'impression. Volontairement compacte — padding reduit,
   3 colonnes (colonnes CSS : l'ordre de lecture descend dans chaque colonne,
   les courants d'abord), une ligne fine par compte — pour ne pas repousser
   les graphiques suivants sur la page 2. Chaque compte reste insecable
   (break-inside) pour ne jamais etre coupe entre deux colonnes. */
.accounts-print-card {
  display: none;
}
@media print {
  .accounts-print-card {
    display: block;
    padding: 10px 16px 6px;
    margin-bottom: 14px;
  }
  .accounts-print-header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: 4px;
  }
  .accounts-print-header .stat-label {
    margin-bottom: 0;
  }
  .accounts-print-count {
    font-size: 11px;
    color: var(--text-faint);
  }
  .accounts-print-list {
    list-style: none;
    margin: 0;
    padding: 0;
    column-count: 3;
    column-gap: 22px;
    column-rule: 1px solid var(--line);
  }
  .accounts-print-item {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 4px 0;
    border-bottom: 1px solid var(--line);
    break-inside: avoid;
    page-break-inside: avoid;
    font-size: 11.5px;
    line-height: 1.25;
  }
  .accounts-print-dot {
    flex: 0 0 7px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--text-faint);
  }
  .accounts-print-dot.checking { background: var(--azure); }
  .accounts-print-dot.savings { background: var(--mint); }
  .accounts-print-dot.cash { background: var(--amber); }
  .accounts-print-dot.credit_card { background: var(--coral); }
  .accounts-print-name {
    flex: 1 1 auto;
    min-width: 0;
    color: var(--text-primary);
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .accounts-print-balance {
    flex: 0 0 auto;
    font-size: 11.5px;
    font-weight: 600;
    white-space: nowrap;
  }
}

/* PDF au format téléphone (page étroite, voir export/export-dashboard.mjs) :
   une colonne de comptes, sinon leurs noms seraient réduits à une lettre. */
@media print and (max-width: 600px) {
  .accounts-print-list {
    column-count: 1;
  }
}
</style>
