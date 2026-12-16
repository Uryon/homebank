<template>
  <div>
    <div class="page-header">
      <div>
        <h1>Import CSV/QIF</h1>
        <div class="subtitle">Importez le relevé téléchargé depuis votre banque (CSV ou QIF)</div>
        <div v-if="lastImportText" class="last-import" role="status">
          <Icon name="calendar" size="sm" /> Dernier import : {{ lastImportText }}
        </div>
      </div>
    </div>

    <!-- « Aucun compte » seulement si les comptes ont bien été chargés (sinon :
         serveur injoignable, signalé par le bandeau global d'App.vue). -->
    <div v-if="accountsLoaded && !accounts.length" class="empty-state" role="status">
      <span>Aucun compte n'est encore créé. Créez d'abord le compte qui recevra les opérations du relevé.</span>
      <div class="empty-state-actions">
        <RouterLink class="btn" :to="NEW_ACCOUNT_ROUTE">Créer un compte</RouterLink>
      </div>
    </div>
    <div v-else-if="accounts.length" class="import-layout">
      <section class="card import-card">
        <div class="import-step">
          <label class="step-label" for="import-account"><span class="step-num">1</span> Compte de destination</label>
          <select id="import-account" v-model.number="accountId">
            <option v-for="a in accounts" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </div>

        <div class="import-step">
          <div class="step-label"><span class="step-num">2</span> Fichier</div>
          <label
            class="dropzone"
            :class="{ dragging, filled: !!file }"
            for="import-file"
            @dragover.prevent="dragging = true"
            @dragleave="onDragLeave"
            @drop.prevent="onDrop"
          >
            <Icon name="import" size="lg" />
            <template v-if="file">
              <strong>{{ file.name }}</strong>
              <span>{{ fileSize }} · format {{ formatLabel }} détecté · cliquez pour changer de fichier</span>
            </template>
            <template v-else>
              <strong>Déposez votre relevé ici</strong>
              <span>ou cliquez pour parcourir — CSV ou QIF, format détecté automatiquement</span>
            </template>
            <input id="import-file" class="dropzone-input" type="file" :accept="IMPORT_FILE_ACCEPT" @change="onFileChange" />
          </label>
        </div>

        <div class="import-actions">
          <button class="btn" :disabled="!file || !accountId || loading" @click="doImport">
            {{ loading ? 'Import en cours…' : 'Importer' }}
          </button>
        </div>
      </section>

      <aside class="card import-help">
        <h2>Avant d'importer</h2>
        <ul>
          <li>
            Où trouver le fichier : dans l'espace client de votre banque, rubrique de téléchargement
            ou d'export des opérations ; choisissez le format CSV (ou QIF) et la période voulue.
          </li>
          <li>Les opérations importées arrivent « à traiter » : vérifiez-les et classez-les ensuite dans la page Transactions.</li>
          <li>Les transactions déjà présentes sont détectées et ignorées : vous pouvez réimporter un relevé sans crainte.</li>
          <li>Les lignes en erreur sont listées avec leur détail après l'import.</li>
          <li>Format reconnu d'après le contenu du fichier, quelle que soit son extension : CSV ou QIF (Quicken).</li>
          <li>
            CSV au format HomeBank, celui de l'export CSV de la page Transactions :
            <code>date;<wbr>paymode;<wbr>info;<wbr>payee;<wbr>memo;<wbr>amount;<wbr>category;<wbr>tags</code>
          </li>
          <li>
            CSV téléchargé depuis votre banque, colonnes reconnues par leur nom
            (lignes d'informations du compte ignorées) :
            <code>Date;<wbr>Libellé;<wbr>Montant</code> ou
            <code>Date;<wbr>Libellé;<wbr>Débit;<wbr>Crédit</code>
          </li>
          <li>Séparateur détecté automatiquement : point-virgule, virgule ou tabulation.</li>
        </ul>
      </aside>
    </div>

    <div v-if="result" class="card import-result">
      <div class="card-title">Résultat de l'import</div>
      <div class="result-tiles">
        <div class="result-tile">
          <div class="result-value" :class="{ 'amount positive': result.imported > 0 }">{{ result.imported }}</div>
          <div class="result-label">{{ tileLabels.imported }}</div>
        </div>
        <div class="result-tile">
          <div class="result-value">{{ result.duplicates ?? 0 }}</div>
          <div class="result-label">{{ tileLabels.duplicates }}</div>
        </div>
        <div class="result-tile">
          <div class="result-value" :class="{ 'amount negative': result.skipped > 0 }">{{ result.skipped }}</div>
          <div class="result-label">{{ tileLabels.skipped }}</div>
        </div>
      </div>
      <!-- Suite logique d'un import : passer en revue ce qui vient d'arriver. -->
      <div v-if="result.imported > 0" class="result-next">
        <RouterLink class="btn" :to="{ path: '/transactions', query: { pending: '1', account: String(importedAccountId) } }">
          Voir les transactions à traiter
        </RouterLink>
        <RouterLink v-if="uncategorizedCount" class="btn secondary" :to="{ path: '/transactions', query: { uncategorized: '1' } }">
          Catégoriser ({{ uncategorizedCount }})
        </RouterLink>
        <button
          v-if="result.importedIds?.length"
          type="button"
          class="btn secondary result-undo"
          :disabled="undoingImport"
          @click="undoImport"
        >
          {{ undoingImport ? 'Annulation…' : 'Annuler cet import' }}
        </button>
        <InfoTip v-if="result.importedIds?.length" label="annuler cet import">
          Supprime les transactions créées par cet import (par exemple si le mauvais compte était choisi) ;
          le relevé pourra ensuite être réimporté.
        </InfoTip>
      </div>
      <!-- Lignes du relevé non reprises car supprimées à la main lors d'un import
           précédent : à ressaisir si la suppression était une erreur. -->
      <div v-if="previouslyDeleted.length" class="result-deleted">
        <div class="step-label">
          {{ pluralize(previouslyDeleted.length, 'ligne non reprise car supprimée', 'lignes non reprises car supprimées') }} auparavant
        </div>
        <p class="result-deleted-hint">
          Vous les aviez supprimées après un import précédent. Si c'était une erreur, ressaisissez-les depuis l'écran Transactions.
        </p>
        <ul>
          <li v-for="(line, i) in previouslyDeleted" :key="i">
            <span class="result-deleted-date">{{ formatDate(line.date) }}</span>
            <span class="result-deleted-payee">{{ line.payee || 'Sans tiers' }}</span>
            <Money :value="Number(line.amount)" />
          </li>
        </ul>
      </div>
      <div v-if="result.errors?.length" class="result-errors">
        <div class="step-label">Détails des erreurs ({{ result.errors.length }})</div>
        <ul>
          <li v-for="(e, i) in visibleErrors" :key="i">{{ e }}</li>
        </ul>
        <button v-if="hiddenErrorCount" type="button" class="btn secondary result-errors-more" @click="showAllErrors = true">
          Afficher les {{ hiddenErrorCount }} autres erreurs
        </button>
      </div>
    </div>

    <BackupCard />
  </div>
</template>

<script setup>
import { askConfirm, notify } from '../services/feedback'
import { computed, onMounted, ref } from 'vue'
import { ImportAPI, TransactionsAPI } from '../services/api'
import { dataStore } from '../services/dataStore'
import { needsCategory } from '../services/categories'
import { activeAccounts } from '../services/accounts'
import { alertApiError, refreshAfterSavedAction } from '../services/errors'
import { VISIBLE_ERRORS_LIMIT, formatFileSize, importFileProblem, importOutcome, lastImportLabel, resultTileLabels } from '../services/importResult'
import { importFormatLabel, readImportFormat } from '../services/importFormat'
import Icon from '../components/Icon.vue'
import InfoTip from '../components/InfoTip.vue'
import BackupCard from '../components/BackupCard.vue'
import Money from '../components/Money.vue'
import { formatDate, pluralize } from '../services/format'
import { routeAction } from '../services/routeActions'

/** Page vide (aucun compte) : lien qui ouvre directement la création d'un compte. */
const NEW_ACCOUNT_ROUTE = routeAction('/accounts', 'new-account')

// Import impossible vers un compte archivé (refusé par le backend, voir
// ServiceCompte#ensureNotArchived) : seuls les comptes actifs sont proposés.
const accounts = computed(() => activeAccounts(dataStore.state.accounts))
const accountsLoaded = computed(() => dataStore.state.loaded.accounts)
/** Transactions encore sans catégorie (rafraîchies après l'import) : raccourci « Catégoriser ». */
const uncategorizedCount = computed(() => dataStore.state.transactions.filter(needsCategory).length)
const accountId = ref(null)
/** Format du fichier choisi, détecté d'après son contenu (voir services/importFormat.js). */
const format = ref(null)
const formatLabel = computed(() => importFormatLabel(format.value))
const file = ref(null)
/**
 * Extensions proposées par le sélecteur de fichier (« Tous les fichiers »
 * reste possible) : le format est de toute façon détecté d'après le contenu.
 */
const IMPORT_FILE_ACCEPT = '.csv,.qif,.txt'
const loading = ref(false)
const result = ref(null)
/** Compte du dernier import : « Voir les transactions à traiter » s'ouvre filtré dessus (le choix du compte peut changer ensuite). */
const importedAccountId = ref(null)
const tileLabels = computed(() => resultTileLabels(result.value))
const dragging = ref(false)

// Liste d'erreurs repliée au-delà de VISIBLE_ERRORS_LIMIT : un fichier
// entièrement mal formé en produit une par ligne (des milliers).
const showAllErrors = ref(false)
const visibleErrors = computed(() => {
  const errors = result.value?.errors || []
  return showAllErrors.value ? errors : errors.slice(0, VISIBLE_ERRORS_LIMIT)
})
const hiddenErrorCount = computed(() => (result.value?.errors?.length || 0) - visibleErrors.value.length)

const previouslyDeleted = computed(() => result.value?.previouslyDeleted || [])
const fileSize = computed(() => formatFileSize(file.value?.size))

/** Date-heure du dernier import réussi (null si aucun), pour savoir quand refaire un import. */
const lastImportAt = ref(null)
const lastImportLoaded = ref(false)
const lastImportText = computed(() => lastImportLabel(lastImportAt.value) || (lastImportLoaded.value ? "aucun pour l'instant" : null))

async function loadLastImport() {
  try {
    lastImportAt.value = (await ImportAPI.last()).dateTime
    lastImportLoaded.value = true
  } catch {
    // Information secondaire : en cas d'échec, la ligne n'est simplement pas
    // affichée (l'erreur serveur éventuelle est déjà signalée par App.vue).
  }
}

/**
 * Le survol ne s'arrête qu'en quittant vraiment la zone : dragleave est aussi
 * émis en passant sur l'icône ou le texte qu'elle contient, ce qui faisait
 * clignoter son surlignage pendant le glisser.
 */
function onDragLeave(event) {
  if (!event.currentTarget.contains(event.relatedTarget)) dragging.value = false
}

/** Dépôt par glisser-déposer : même chemin que le sélecteur de fichier (onFileChange). */
function onDrop(e) {
  dragging.value = false
  if (!e.dataTransfer?.files?.[0]) return
  const input = document.getElementById('import-file')
  if (input) input.files = e.dataTransfer.files
  onFileChange({ target: { files: e.dataTransfer.files } })
}

/** Numéro du dernier fichier choisi : une détection plus lente d'un fichier précédent est ignorée. */
let fileChoice = 0

/**
 * Fichier choisi (sélecteur ou glisser-déposer) : son format est détecté
 * d'après son contenu, et il est refusé tout de suite s'il ne peut pas être
 * importé (vide, trop gros, OFX, Excel ou PDF…), plutôt qu'après l'envoi au
 * serveur.
 */
async function onFileChange(e) {
  const chosen = e.target.files?.[0] || null
  const choice = ++fileChoice
  let detected = null
  if (chosen?.size) {
    try {
      detected = await readImportFormat(chosen)
    } catch {
      // Fichier illisible (supprimé ou déplacé entre-temps) : signalé ci-dessous.
    }
  }
  if (choice !== fileChoice) return
  const problem = importFileProblem(chosen, detected)
  if (problem) {
    notify(problem, 'error', 6000)
    resetSelectedFile()
    return
  }
  // Ici, un fichier présent a un format importable (sinon importFileProblem l'a refusé) ;
  // sélecteur annulé : plus de fichier choisi.
  file.value = chosen
  format.value = detected
  result.value = null
}

function resetSelectedFile() {
  file.value = null
  format.value = null
  result.value = null
  const input = document.getElementById('import-file')
  if (input) input.value = ''
}

const undoingImport = ref(false)

/**
 * Supprime les transactions créées par le dernier import, sans empreinte de
 * suppression (voir ServiceSuppressionTransaction#undoCreation) : le relevé peut ensuite
 * être réimporté, par exemple sur le bon compte. Les catégories créées par
 * l'import restent.
 */
async function undoImport() {
  const ids = result.value?.importedIds ?? []
  if (!ids.length) return
  const what = ids.length === 1 ? 'la transaction créée' : `les ${ids.length} transactions créées`
  const confirmed = await askConfirm(`Supprimer ${what} par cet import ? Le relevé pourra être réimporté.`, {
    confirmLabel: 'Annuler l’import',
    cancelLabel: 'Garder l’import'
  })
  if (!confirmed) return
  undoingImport.value = true
  try {
    const { deleted } = await TransactionsAPI.undoCreation(ids)
    result.value = null
    await refreshAfterSavedAction(dataStore.refreshAll)
    notify(`Import annulé : ${pluralize(deleted, 'transaction supprimée', 'transactions supprimées')}.`, 'success')
  } catch (e) {
    alertApiError("Erreur lors de l'annulation de l'import", e)
  } finally {
    undoingImport.value = false
  }
}

async function doImport() {
  loading.value = true
  result.value = null
  showAllErrors.value = false
  const targetAccountId = accountId.value
  try {
    result.value = format.value === 'qif'
        ? await ImportAPI.qif(file.value, targetAccountId)
        : await ImportAPI.csv(file.value, targetAccountId)
  } catch (e) {
    alertApiError("Erreur lors de l'import", e)
    loading.value = false
    return
  }
  importedAccountId.value = targetAccountId
  const outcome = importOutcome(result.value)
  notify(outcome.message, outcome.type, outcome.type === 'success' ? undefined : 6000)
  loadLastImport()
  // L'import change les soldes et peut créer des tiers et des catégories :
  // rafraîchit tout le cache partagé (sidebar, pages Comptes, Transactions...).
  // Un échec ici n'annule pas l'import, déjà enregistré : il ne doit pas être
  // annoncé comme une « erreur lors de l'import ».
  try {
    await dataStore.refreshAll()
  } catch (e) {
    alertApiError("Import enregistré, mais l'actualisation des données a échoué", e)
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  loadLastImport()
  try {
    await dataStore.ensureLoaded()
  } catch (e) {
    alertApiError('Erreur lors du chargement des données', e)
    return
  }
  // Compte courant par defaut (le plus souvent le compte cible d'un import
  // de releve bancaire), sinon le premier compte de la liste — meme critere
  // de priorite que le tri des comptes dans la sidebar/Comptes.vue.
  const checkingAccount = accounts.value.find(a => a.type === 'CHECKING')
  if (checkingAccount) accountId.value = checkingAccount.id
  else if (accounts.value.length) accountId.value = accounts.value[0].id
})
</script>

<style scoped>
.last-import {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-muted);
}
.import-layout {
  display: grid;
  grid-template-columns: minmax(0, 620px) minmax(0, 320px);
  gap: 20px;
  align-items: start;
}
@media (max-width: 1000px) { .import-layout { grid-template-columns: 1fr; } }
/* Même largeur que les deux colonnes d'import au-dessus (620 + 20 + 320 px)
   et que le résultat d'import : la carte ne déborde plus seule jusqu'au bord. */
.backup-card { max-width: 960px; }

.import-card { display: flex; flex-direction: column; gap: 24px; padding: 24px; }
.import-step { display: flex; flex-direction: column; gap: 10px; }
.step-label { display: flex; align-items: center; gap: 10px; font-size: 14px; font-weight: 600; color: var(--text-primary); }
.step-num {
  display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; border-radius: 50%;
  background: var(--ink-700); color: var(--text-muted);
  font-size: 12px; font-weight: 700;
}

.import-step select {
  background: var(--ink-900);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  padding: 9px 11px;
  color: var(--text-primary);
  font-size: 14px;
  box-shadow: var(--shadow-xs);
}
.import-step select:focus { outline: none; border-color: var(--azure); box-shadow: 0 0 0 3px var(--azure-dim); }

.dropzone {
  position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 4px; min-height: 148px; padding: 20px; text-align: center;
  border: 1.5px dashed var(--ink-600); border-radius: var(--radius-lg);
  background: var(--surface-sunken); color: var(--text-muted); cursor: pointer;
  transition: border-color 0.12s, background 0.12s;
}
.dropzone .icon { margin-bottom: 6px; color: var(--text-faint); }
.dropzone strong { color: var(--text-primary); font-size: 14px; word-break: break-all; }
.dropzone span { font-size: 13px; }
.dropzone:hover, .dropzone.dragging { border-color: var(--azure); background: var(--azure-dim); }
.dropzone.filled { border-style: solid; border-color: var(--line-strong); background: var(--ink-900); }
.dropzone.filled .icon { color: var(--mint); }
.dropzone:focus-within { outline: 2px solid var(--azure); outline-offset: 2px; }
.dropzone-input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }

.import-actions { display: flex; justify-content: flex-end; }

.import-help h2 { margin: 0 0 10px; font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }
.import-help ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 10px; color: var(--text-muted); font-size: 13.5px; }
.import-help code { display: block; margin-top: 6px; padding: 6px 8px; white-space: normal; } /* coupures seulement aux <wbr> après les « ; » */

.import-result { margin-top: 20px; max-width: 960px; }
.card-title { font-size: 15px; font-weight: 600; letter-spacing: -0.01em; margin-bottom: 14px; }
.result-tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.result-tile { padding: 14px 16px; border-radius: var(--radius-md); background: var(--ink-800); }
.result-value { font-size: 26px; font-weight: 650; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; line-height: 1.2; }
.result-label { margin-top: 2px; font-size: 13px; color: var(--text-muted); }
.result-errors { margin-top: 18px; }
.result-deleted { margin-top: 18px; padding: 12px 14px; border-radius: var(--radius-md); background: var(--amber-dim); border-left: 3px solid var(--amber); }
.result-deleted-hint { margin: 4px 0 8px; color: var(--text-muted); font-size: 13px; }
.result-deleted ul { margin: 0; padding: 0; list-style: none; max-height: 200px; overflow-y: auto; }
.result-deleted li { display: grid; grid-template-columns: 90px 1fr auto; gap: 12px; align-items: center; padding: 4px 0; font-size: 13px; }
.result-deleted-date { color: var(--text-muted); font-variant-numeric: tabular-nums; }
.result-deleted-payee { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.result-errors-more { margin-top: 10px; }
.result-next { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; }
/* Action d'annulation à l'écart des suites logiques de l'import. */
.result-undo { margin-left: auto; }
.result-errors ul { margin: 8px 0 0; padding-left: 18px; color: var(--text-muted); font-size: 13px; max-height: 200px; overflow-y: auto; }
</style>
