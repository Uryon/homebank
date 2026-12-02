import { ref } from 'vue'
import { PayeesAPI, TransactionsAPI } from './api'
import { askText, notify } from './feedback'
import { alertApiError, refreshAfterSavedAction } from './errors'
import { dataStore } from './dataStore'
import { pluralize } from './format'
import { groupKey, keeperId, patternSuggestionFor, patternWithLabel } from './duplicateGroups'
import { restorationSnapshots } from './undoRestore'

/** Copies de transactions pour annuler leur suppression (voir undoRestore.js). */
function snapshotsOf(transactions) {
  return restorationSnapshots(transactions, [...transactions, ...dataStore.state.transactions])
}

/**
 * Actions de l'onglet Doublons (TransactionsDuplicates.vue), toutes sans
 * confirmation mais annulables par le bandeau « Annuler » :
 * - doublons certains : garder une occurrence (voir keeperId), supprimer les autres ;
 * - doublons probables : suppression ou marquage « non doublon » ligne par ligne ;
 * - remboursements : suppression de la paire entière ;
 * - tout groupe : marquage « non doublon » (le groupe disparaît, rien n'est supprimé).
 *
 * - `load` : recharge les groupes de la page ;
 * - `setLastAction` : enregistre l'annulation (voir lastAction.js) ;
 * - `payeesById` : Map id -> tiers (ref/computed), pour l'apprentissage du motif.
 */
export function useDuplicateActions({ load, setLastAction, payeesById }) {
  // Clé du groupe (voir groupKey) ou id de la transaction en cours de
  // traitement, pour désactiver et étiqueter uniquement le bouton concerné.
  const removingGroupKey = ref(null)
  const removingId = ref(null)
  const markingGroupKey = ref(null)
  const markingId = ref(null)

  /**
   * Annulation d'une suppression. Copies prises avant le rafraîchissement du
   * cache qui suit la suppression (voir undoRestore.js) ; le lot
   * est ajouté aux transactions du cache pour retrouver la jumelle d'un
   * virement même si le cache n'est pas encore chargé.
   */
  function restoreAction(snapshots) {
    return async () => {
      await TransactionsAPI.restore(snapshots)
      await refreshAfterChange()
    }
  }

  /** Resynchronise le cache et la page ; un échec ici n'annule pas l'action déjà faite. */
  async function refreshAfterChange() {
    await refreshAfterSavedAction(dataStore.refreshTransactions)
    await load()
  }

  /**
   * Supprime des transactions d'un groupe en parallèle. Si une suppression
   * échoue, celles déjà faites restent annulables (seules les supprimées
   * sont restaurées) et l'écran est resynchronisé malgré tout.
   */
  async function removeFromGroup(group, toRemove, labelFor, errorMessage) {
    removingGroupKey.value = groupKey(group)
    try {
      const results = await Promise.allSettled(toRemove.map(t => TransactionsAPI.remove(t.id)))
      const removed = toRemove.filter((_, i) => results[i].status === 'fulfilled')
      const failure = results.find(r => r.status === 'rejected')
      if (failure) alertApiError(errorMessage, failure.reason)
      if (removed.length) {
        const label = labelFor(removed.length)
        // Cache pas encore rafraîchi : les copies reflètent l'état d'avant suppression.
        setLastAction(label, restoreAction(snapshotsOf(removed)), { retryable: true })
        notify(`${label}.`)
      }
      await refreshAfterChange()
    } finally {
      removingGroupKey.value = null
    }
  }

  /** Doublons certains : occurrences identiques, on garde celle de keeperId. */
  function removeDuplicates(group) {
    const keepId = keeperId(group)
    const toRemove = group.transactions.filter(t => t.id !== keepId)
    return removeFromGroup(group, toRemove,
      count => pluralize(count, 'doublon supprimé', 'doublons supprimés'),
      'Erreur lors de la suppression des doublons')
  }

  /**
   * Remboursements : paire dépense/remboursement indissociable, supprimée
   * entière. Rien à apprendre pour le motif : la paire partage le même tiers.
   */
  function removeReimbursementGroup(group) {
    return removeFromGroup(group, group.transactions,
      count => pluralize(count, 'transaction supprimée', 'transactions supprimées'),
      'Erreur lors de la suppression')
  }

  /**
   * Doublon probable : suppression d'une seule occurrence (non
   * interchangeables, l'utilisateur choisit laquelle), puis proposition
   * d'apprendre son libellé dans le motif du tiers conservé.
   */
  async function removeSingle(transaction, group) {
    removingId.value = transaction.id
    const snapshots = snapshotsOf([transaction])
    try {
      try {
        await TransactionsAPI.remove(transaction.id)
      } catch (error) {
        alertApiError('Erreur lors de la suppression', error)
        return
      }
      setLastAction('Transaction supprimée', restoreAction(snapshots), { retryable: true })
      notify('Transaction supprimée.')
      try {
        await suggestPatternUpdate(transaction, group)
      } catch (error) {
        alertApiError('Transaction supprimée, mais le motif du tiers n’a pas pu être mis à jour', error)
      }
      await refreshAfterChange()
    } finally {
      removingId.value = null
    }
  }

  /**
   * Propose d'ajouter le libellé de l'occurrence supprimée au motif du tiers
   * conservé (voir patternSuggestionFor). Le motif actuel est modifiable dans
   * la fenêtre ; annuler ne modifie rien.
   */
  async function suggestPatternUpdate(deletedTransaction, group) {
    const suggestion = patternSuggestionFor(deletedTransaction, group, payeesById.value)
    if (!suggestion) return
    const { payee, label } = suggestion

    const editedPattern = await askText(
      `Motif du tiers « ${payee.name} ». Le libellé de la transaction supprimée sera ajouté à la fin.`,
      payee.pattern || '',
      { title: 'Mettre à jour le motif du tiers', placeholder: 'Motif de reconnaissance' }
    )
    if (editedPattern === null) return // saisie annulée

    const newPattern = patternWithLabel(editedPattern, label)
    if (!newPattern) return

    await PayeesAPI.update(payee.id, {
      name: payee.name,
      pattern: newPattern,
      amount: payee.amount,
      categoryId: payee.categoryId
    })
    await refreshAfterSavedAction(dataStore.refreshPayees)
  }

  /** Marquage « non doublon » (voir ServiceDoublon#markAsNotDuplicate), annulable. */
  async function markNotDuplicate(ids, { notice, undoLabel }) {
    await TransactionsAPI.markNotDuplicate(ids)
    notify(notice)
    setLastAction(undoLabel, async () => {
      await TransactionsAPI.unmarkNotDuplicate(ids)
      await load()
    })
    await load()
  }

  /** Groupe entier marqué : il disparaît de la page, sans rien supprimer. */
  async function markGroupNotDuplicate(group) {
    markingGroupKey.value = groupKey(group)
    try {
      await markNotDuplicate(group.transactions.map(t => t.id),
        { notice: 'Groupe marqué comme non doublon.', undoLabel: 'Groupe ignoré' })
    } catch (error) {
      alertApiError('Erreur lors du marquage', error)
    } finally {
      markingGroupKey.value = null
    }
  }

  /**
   * Une seule occurrence d'un doublon probable : suffit à faire disparaître
   * le groupe (qui exige au moins 2 occurrences, voir ServiceDoublon#findDuplicateGroups).
   */
  async function markSingleNotDuplicate(transaction) {
    markingId.value = transaction.id
    try {
      await markNotDuplicate([transaction.id],
        { notice: 'Transaction marquée comme non doublon.', undoLabel: 'Marquée comme non doublon' })
    } catch (error) {
      alertApiError('Erreur lors du marquage', error)
    } finally {
      markingId.value = null
    }
  }

  return {
    removingGroupKey, removingId, markingGroupKey, markingId,
    removeDuplicates, removeReimbursementGroup, removeSingle,
    markGroupNotDuplicate, markSingleNotDuplicate
  }
}
