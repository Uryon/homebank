import { ref } from 'vue'
import { TransactionsAPI } from './api'
import { askConfirm, notify } from './feedback'
import { alertApiError } from './errors'
import { dataStore } from './dataStore'
import { previousTransactionPayload } from './undoRestore'
import { neighborRowId, restoreFocusToRow } from './rowKeyboard'

/**
 * Actions sur une seule ligne de la page Transactions, toutes annulables :
 * édition en ligne, suppression et bascule des drapeaux (validée, dépense
 * périodique, exceptionnelle).
 *
 * Le formulaire d'édition vit dans TransactionRow.vue (état local) : seul
 * l'id de la ligne en cours d'édition est tenu ici, pour garantir qu'une
 * seule ligne est éditée à la fois.
 *
 * - `transactions` : liste courante (ref), pour retrouver l'état d'avant
 *   modification ;
 * - `visibleRows()` : lignes affichées, pour rendre le focus à la voisine
 *   d'une ligne supprimée ;
 * - `load`, `setLastAction`, `offerRestore`, `snapshotsBeforeDeletion` :
 *   rechargement et annulation, partagés avec le reste de la page.
 */
export function useTransactionRowActions({
  transactions, visibleRows, load, setLastAction, offerRestore, snapshotsBeforeDeletion
}) {
  const editingId = ref(null)

  function startEdit(transaction) {
    // Un virement est modifiable : date, montant, mémo et validation sont
    // répercutés sur l'autre côté par le backend (voir ServiceTransaction#syncTransferTwin).
    editingId.value = transaction.id
  }

  function cancelEdit() {
    editingId.value = null
  }

  /**
   * L'édition n'est fermée qu'après le succès de l'appel : sinon un échec
   * (validation, réseau) la refermait sans rien enregistrer ni l'expliquer.
   * Tant qu'elle reste ouverte, TransactionRow garde la saisie en cours.
   */
  async function confirmEdit(payload) {
    if (!editingId.value) return
    const id = editingId.value
    const before = transactions.value.find(t => t.id === id)
    let saved
    try {
      saved = await TransactionsAPI.update(id, payload)
    } catch (e) {
      alertApiError('Erreur lors de la modification', e)
      return
    }
    editingId.value = null
    dataStore.showSavedTransaction(saved)
    await load()
    if (before) {
      const previousPayload = previousTransactionPayload(before)
      setLastAction('Transaction modifiée', async () => {
        await TransactionsAPI.update(id, previousPayload)
        await load()
      })
    }
  }

  async function remove(transaction) {
    if (!(await askConfirm('Supprimer cette transaction ?'))) return
    const snapshots = snapshotsBeforeDeletion([transaction])
    const nextFocusId = neighborRowId(visibleRows(), transaction.id)
    try {
      await TransactionsAPI.remove(transaction.id)
      dataStore.hideDeletedTransactions([transaction.id])
      await load()
      if (nextFocusId != null) restoreFocusToRow(`tr[data-transaction-id="${nextFocusId}"]`)
      notify('Transaction supprimée.', 'success')
      offerRestore('Transaction supprimée', snapshots)
    } catch (e) {
      alertApiError('Erreur lors de la suppression de la transaction', e)
    }
  }

  /**
   * Bascule d'un drapeau booléen (une bascule étant sa propre inverse,
   * l'annulation rejoue le même appel). Aucun solde ne change : seule la
   * transaction renvoyée est appliquée, sans retélécharger toute la liste.
   */
  async function toggleFlag(apiCall, transaction, label) {
    const toggle = async () => dataStore.applyTransactionUpdate(await apiCall(transaction.id))
    try {
      await toggle()
      setLastAction(label, toggle)
    } catch (e) {
      alertApiError('Erreur lors de la modification de la transaction', e)
    }
  }

  const togglePeriodic = transaction =>
    toggleFlag(TransactionsAPI.togglePeriodicExpense, transaction, 'Statut "dépense périodique" modifié')
  const toggleExceptional = transaction =>
    toggleFlag(TransactionsAPI.toggleExceptional, transaction, 'Statut "exceptionnelle" modifié')
  const toggleValidated = transaction =>
    toggleFlag(TransactionsAPI.toggleValidated, transaction, 'Statut "validée" modifié')

  return { editingId, startEdit, cancelEdit, confirmEdit, remove, togglePeriodic, toggleExceptional, toggleValidated }
}
