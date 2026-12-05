<template>
  <div>
    <div class="page-header">
      <div>
        <h1>Transactions</h1>
        <div class="subtitle">Doublons potentiels détectés — même compte, date et montant</div>
      </div>
    </div>

    <TransactionsSubNav />

    <div v-if="loading" class="empty-state" role="status">Analyse des transactions en cours…</div>
    <div v-else-if="loadError" class="empty-state" role="alert">
      <p>Impossible de charger les doublons. Vos transactions n'ont pas été modifiées.</p>
      <button class="btn secondary" type="button" @click="load">Réessayer</button>
    </div>

    <template v-else>
    <div v-if="certainGroups.length" class="duplicate-section">
      <h2 class="duplicate-section-title">Doublons certains ({{ certainGroups.length }})</h2>
      <div class="duplicate-section-subtitle">Même compte, date, montant et tiers (ou même identifiant fourni par la banque) — les occurrences sont interchangeables.</div>

      <div class="duplicate-list">
        <div v-for="group in certainGroups" :key="groupKey(group)" class="duplicate-card">
          <div class="duplicate-header">
            <div class="duplicate-summary">
              <strong>{{ group.transactions[0].payee || 'Sans tiers' }}</strong>
              · {{ formatAmount(group.transactions[0].amount) }}
              · <span class="duplicate-summary-date">{{ formatDate(group.transactions[0].date) }}</span>
            </div>
            <div class="duplicate-count">{{ group.transactions.length }} occurrences identiques</div>
          </div>

          <div class="duplicate-rows">
            <div
              v-for="t in group.transactions"
              :key="t.id"
              class="duplicate-row"
              :class="{ 'duplicate-row-keep': keeperIds.has(t.id) }"
            >
              <div class="duplicate-row-info">
                <span class="duplicate-row-account">{{ accountName(t.accountId) }}</span>
                <span v-if="t.memo" class="duplicate-row-memo">{{ t.memo }}</span>
                <span class="duplicate-row-status" :class="t.validated ? 'validated' : 'pending'">
                  {{ t.validated ? 'Validée' : 'En attente' }}
                </span>
              </div>
              <span v-if="keeperIds.has(t.id)" class="duplicate-keep-badge">Conservée</span>
            </div>
          </div>

          <!--
            Un seul bouton par groupe (pas un par ligne) : les occurrences d'un
            meme groupe sont, par construction, identiques (meme compte, date,
            montant, tiers) — supprimer l'une ou l'autre laisse le meme resultat.
            On conserve automatiquement une occurrence deja validee s'il y en a
            une (plus probablement la "vraie", deja rapprochee en banque), sinon
            la premiere. Pas de confirmation : l'action est peu risquee (il
            reste toujours au moins une occurrence identique) et se repete
            souvent sur cette page.
          -->
          <div class="duplicate-actions">
            <button
              class="btn danger duplicate-remove-btn"
              :disabled="removingGroupKey === groupKey(group)"
              @click="removeDuplicates(group)"
            >
              {{ removingGroupKey === groupKey(group) ? 'Suppression…' : deleteLabel(group) }}
            </button>
            <button
              class="btn secondary duplicate-not-duplicate-btn"
              :disabled="markingGroupKey === groupKey(group)"
              @click="markGroupNotDuplicate(group)"
            >
              {{ markingGroupKey === groupKey(group) ? 'Marquage…' : "Ce n'est pas un doublon" }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="probableGroups.length" class="duplicate-section">
      <h2 class="duplicate-section-title">Doublons probables ({{ probableGroups.length }})</h2>
      <div class="duplicate-section-subtitle">
        Même compte, date et montant, mais tiers différent — souvent le même paiement importé deux fois
        (une fois catégorisé/renommé à la main, une fois avec le libellé brut de la banque). Les occurrences
        ne sont pas interchangeables : vérifiez laquelle garder avant de supprimer.
      </div>

      <div class="duplicate-list">
        <div v-for="group in probableGroups" :key="'p-' + groupKey(group)" class="duplicate-card duplicate-card-probable">
          <div class="duplicate-header">
            <div class="duplicate-summary">
              {{ formatAmount(group.transactions[0].amount) }}
              · {{ formatDate(group.transactions[0].date) }}
            </div>
            <div class="duplicate-count">{{ group.transactions.length }} occurrences similaires</div>
          </div>

          <div class="duplicate-rows">
            <div v-for="t in group.transactions" :key="t.id" class="duplicate-row">
              <div class="duplicate-row-info">
                <span class="duplicate-row-account">{{ accountName(t.accountId) }}</span>
                <strong class="duplicate-row-payee">{{ t.payee || 'Sans tiers' }}</strong>
                <span class="duplicate-row-category" :class="{ uncategorized: !t.categoryId }">
                  {{ categoryName(t.categoryId) }}
                </span>
                <span v-if="t.memo" class="duplicate-row-memo">{{ t.memo }}</span>
                <span class="duplicate-row-status" :class="t.validated ? 'validated' : 'pending'">
                  {{ t.validated ? 'Validée' : 'En attente' }}
                </span>
              </div>
              <div class="duplicate-row-actions">
                <button
                  class="btn secondary small"
                  :disabled="markingId === t.id"
                  @click="markSingleNotDuplicate(t)"
                >
                  {{ markingId === t.id ? 'Marquage…' : 'Non doublon' }}
                </button>
                <button
                  class="btn danger small"
                  :disabled="removingId === t.id"
                  @click="removeSingle(t, group)"
                >
                  {{ removingId === t.id ? 'Suppression…' : 'Supprimer' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="reimbursementGroups.length" class="duplicate-section">
      <h2 class="duplicate-section-title">Dépenses remboursées ({{ reimbursementGroups.length }})</h2>
      <div class="duplicate-section-subtitle">
        Même tiers, montants opposés de même valeur — probablement une dépense déjà remboursée par ce tiers
        (achat annulé, note de frais avancée…). Si c'est bien le cas, vous pouvez supprimer les deux
        transactions (elles s'annulent) ; sinon, ignorez-les pour ne plus les voir ici.
      </div>

      <div class="duplicate-list">
        <div v-for="group in reimbursementGroups" :key="'r-' + groupKey(group)" class="duplicate-card duplicate-card-reimbursement">
          <div class="duplicate-header">
            <div class="duplicate-summary">
              <strong>{{ group.transactions[0].payee || 'Sans tiers' }}</strong>
              · {{ formatAmount(Math.abs(group.transactions[0].amount)) }}
            </div>
            <div class="duplicate-count">{{ group.transactions.length }} occurrences liées</div>
          </div>

          <div class="duplicate-rows">
            <div v-for="t in group.transactions" :key="t.id" class="duplicate-row">
              <div class="duplicate-row-info">
                <span class="duplicate-row-account">{{ accountName(t.accountId) }}</span>
                <span class="amount" :class="t.amount >= 0 ? 'positive' : 'negative'">{{ formatAmount(t.amount) }}</span>
                <span>{{ formatDate(t.date) }}</span>
                <span v-if="t.memo" class="duplicate-row-memo">{{ t.memo }}</span>
              </div>
            </div>
          </div>

          <!--
            Un seul jeu de boutons par groupe (pas par ligne) : les
            transactions du groupe forment une paire depense/remboursement
            indissociable — supprimer ou ignorer l'une sans l'autre n'a pas
            de sens, donc l'action porte sur le groupe entier.
          -->
          <div class="duplicate-actions">
            <button
              class="btn danger duplicate-remove-btn"
              :disabled="removingGroupKey === groupKey(group)"
              @click="removeReimbursementGroup(group)"
            >
              {{ removingGroupKey === groupKey(group) ? 'Suppression…' : `Supprimer les ${group.transactions.length} transactions` }}
            </button>
            <button
              class="btn secondary duplicate-not-duplicate-btn"
              :disabled="markingGroupKey === groupKey(group)"
              @click="markGroupNotDuplicate(group)"
            >
              {{ markingGroupKey === groupKey(group) ? 'Marquage…' : 'Ignorer' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="!hasAnyGroup" class="empty-state">
      Aucun doublon détecté pour l'instant.
    </div>
    </template>

    <UndoBar :action="lastAction" :undoing="undoing" @undo="runLastAction" />
  </div>
</template>

<script setup>
/**
 * Onglet Doublons : groupes calculés par le backend (voir
 * ServiceDoublon#findDuplicateGroups et services/duplicateGroups.js).
 * - certains : occurrences interchangeables, un seul bouton par groupe garde
 *   une occurrence (voir keeperId) et supprime les autres ;
 * - probables : occurrences PAS interchangeables (tiers différent, l'une peut
 *   déjà être catégorisée) : suppression ligne par ligne, l'utilisateur
 *   identifie lui-même laquelle garder ;
 * - remboursements : paire dépense/remboursement, supprimée entière ou ignorée.
 * Pas de confirmation : le bandeau « Annuler » rattrape un clic sur le mauvais
 * groupe ou la mauvaise ligne (actions : services/duplicateActions.js).
 */
import { ref, computed, onMounted } from 'vue'
import { TransactionsAPI } from '../services/api'
import { alertApiError } from '../services/errors'
import { dataStore } from '../services/dataStore'
import { onReconnect } from '../services/reconnect'
import { formatAmount, formatDate } from '../services/format'
import { deleteLabel, groupKey, keeperId, splitDuplicateGroups } from '../services/duplicateGroups'
import { useDuplicateActions } from '../services/duplicateActions'
import { useLastAction } from '../services/lastAction'
import TransactionsSubNav from './TransactionsSubNav.vue'
import UndoBar from '../components/UndoBar.vue'

const groups = ref([])
const loading = ref(false)
const loadError = ref(false)
const splitGroups = computed(() => splitDuplicateGroups(groups.value))
const certainGroups = computed(() => splitGroups.value.certain)
const probableGroups = computed(() => splitGroups.value.probable)
const reimbursementGroups = computed(() => splitGroups.value.reimbursement)
const hasAnyGroup = computed(() => groups.value.length > 0)

/** Occurrences conservées par le bouton de chaque groupe certain, calculées une fois par chargement. */
const keeperIds = computed(() => new Set(certainGroups.value.map(keeperId)))

// Index id -> objet, pour éviter un scan linéaire par ligne affichée.
const accountsById = computed(() => new Map(dataStore.state.accounts.map(a => [a.id, a])))
const categoriesById = computed(() => new Map(dataStore.state.categories.map(c => [c.id, c])))
const payeesById = computed(() => new Map(dataStore.state.payees.map(p => [p.id, p])))

function accountName(accountId) {
  return accountsById.value.get(accountId)?.name ?? '—'
}

/** Affichée sur les doublons « probables » pour aider à distinguer les occurrences. */
function categoryName(categoryId) {
  return categoriesById.value.get(categoryId)?.name ?? 'Non catégorisé'
}

async function load() {
  loading.value = true
  loadError.value = false
  try {
    groups.value = await TransactionsAPI.duplicates()
  } catch (error) {
    loadError.value = true
    alertApiError('Erreur lors du chargement des doublons', error)
  } finally {
    loading.value = false
  }
}

/** Annulation de la dernière action (voir services/lastAction.js). */
const { lastAction, undoing, setLastAction, runLastAction } = useLastAction()

const {
  removingGroupKey, removingId, markingGroupKey, markingId,
  removeDuplicates, removeReimbursementGroup, removeSingle,
  markGroupNotDuplicate, markSingleNotDuplicate
} = useDuplicateActions({ load, setLastAction, payeesById })

onMounted(load)

/** Serveur de nouveau joignable (voir services/reconnect.js) : la liste en échec se recharge d'elle-même. */
onReconnect(() => dataStore.state.loadFailed, () => { if (loadError.value) load() })
</script>

<style scoped>
.duplicate-section + .duplicate-section {
  margin-top: 28px;
}

.duplicate-section-title {
  font-size: 16px;
  margin: 0 0 4px;
}

.duplicate-section-subtitle {
  color: var(--text-muted);
  font-size: 13px;
  margin-bottom: 12px;
}

.duplicate-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.duplicate-card {
  padding: 14px 16px;
  background: var(--ink-900);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
}

/* Doublons "probables" : bordure ambre pour signaler visuellement que
   contrairement aux doublons "certains", les occurrences ne sont pas
   interchangeables (tiers different) et meritent une verification. */
.duplicate-card-probable {
  border-color: var(--amber-dim);
}

/* Groupes "remboursement" : bordure azur, distincte de l'amber des
   "probables" (pas la meme nature d'alerte — ici pas de doublon a nettoyer,
   juste un rapprochement depense/remboursement a reperer). */
.duplicate-card-reimbursement {
  border-color: var(--azure-dim);
}

.duplicate-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}

.duplicate-summary {
  font-size: 15px;
}

.duplicate-summary-date {
  white-space: nowrap;
}

.duplicate-count {
  color: var(--text-muted);
  font-size: 13px;
  white-space: nowrap;
}

.duplicate-rows {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.duplicate-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  background: var(--ink-800);
  border-radius: var(--radius-sm);
}

.duplicate-row-info {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  font-size: 13px;
  color: var(--text-muted);
}

.duplicate-row-account {
  font-weight: 600;
  color: var(--text-primary);
}

.duplicate-row-payee {
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.duplicate-row-category {
  flex-shrink: 0;
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--ink-900);
  border: 1px solid var(--line);
}
.duplicate-row-category.uncategorized {
  color: var(--amber);
  border-color: var(--amber-dim);
}

.duplicate-row-memo {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.duplicate-row-status {
  font-size: 11px;
  text-transform: none;
  letter-spacing: .04em;
  padding: 2px 8px;
  border-radius: 999px;
  flex-shrink: 0;
}

.duplicate-row-status.validated {
  color: var(--mint);
  background: var(--mint-dim);
}

.duplicate-row-status.pending {
  color: var(--amber);
  background: var(--amber-dim);
}

/* Occurrence conservee automatiquement par le bouton du groupe (voir
   keeperId ci-dessus) : légèrement mise en avant pour que l'utilisateur
   voie d'un coup d'œil laquelle restera avant de cliquer. */
.duplicate-row-keep {
  background: var(--azure-dim);
  box-shadow: inset 2px 0 0 var(--azure);
}
.duplicate-keep-badge {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--azure);
}

.duplicate-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.duplicate-remove-btn {
  margin: 0;
}
.duplicate-not-duplicate-btn {
  margin: 0;
}

.duplicate-row-actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

/* Bouton de suppression individuelle sur chaque ligne d'un doublon probable
   (voir removeSingle) : plus discret que .duplicate-remove-btn, qui agit sur
   tout un groupe. */
.btn.small {
  padding: 4px 10px;
  font-size: 12px;
  flex-shrink: 0;
}

@media (max-width: 720px) {
  .duplicate-row {
    flex-direction: column;
    align-items: stretch;
  }
  /* Résumé puis nombre d'occurrences l'un sous l'autre : côte à côte, le
     résumé se coupait au milieu (date seule sur sa ligne). */
  .duplicate-header {
    flex-direction: column;
    gap: 2px;
  }
  /* Détails d'une occurrence (compte, tiers, catégorie, statut) : passent à
     la ligne au lieu de déborder de la carte. */
  .duplicate-row-info {
    flex-wrap: wrap;
    row-gap: 4px;
  }
  /* Boutons de groupe : libellé sur une ligne, empilés s'ils ne tiennent pas côte à côte. */
  .duplicate-actions {
    flex-wrap: wrap;
  }
  .duplicate-actions .btn {
    flex: 1 1 auto;
    white-space: nowrap;
  }
}
</style>
