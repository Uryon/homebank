import { PayeesAPI } from './api'
import { askConfirm, notify } from './feedback'
import { alertApiError, refreshAfterSavedAction } from './errors'
import { dataStore } from './dataStore'
import { useFieldErrors } from './fieldErrors'
import { pluralize } from './format'
import { useInlineRowEdit } from './inlineRowEdit'
import { usageOf } from './payeeUsage'

/**
 * Actions sur un seul tiers de la page Tiers, annulables : édition en ligne et
 * suppression.
 *
 * - `payees` : tiers de la page (ref) ;
 * - `payeeUsage` : utilisation par tiers (ref, voir payeeUsage.js) ;
 * - `refreshAfterMutation`, `setLastAction` : revalidation et annulation.
 *
 * `editing` regroupe ce dont PayeesTable.vue a besoin pour la ligne éditée.
 */
export function usePayeeRowActions({ payees, payeeUsage, refreshAfterMutation, setLastAction }) {
  async function remove(payee) {
    // Même règle que le backend (ServiceTiers#delete) : prévenue ici pour ne
    // pas demander une confirmation qui aboutirait forcément à un refus.
    const usedBy = usageOf(payeeUsage.value, payee.id).count
    if (usedBy > 0) {
      notify(`Le tiers "${payee.name}" est utilisé par ${pluralize(usedBy, 'transaction', 'transactions')} : fusionnez-le avec un autre tiers plutôt que de le supprimer.`, 'warning', 6000)
      return
    }
    if (!(await askConfirm(`Supprimer le tiers "${payee.name}" ?`))) return
    try {
      await PayeesAPI.remove(payee.id)
      await refreshAfterMutation()
      notify('Tiers supprimé.', 'success')
      // Un tiers supprimable n'a aucune transaction : le recréer à l'identique
      // (motif, montant, catégorie par défaut) suffit à revenir en arrière.
      const { name, pattern, amount, categoryId } = payee
      setLastAction('Tiers supprimé', async () => {
        await PayeesAPI.restore({ name, pattern, amount, categoryId })
        await refreshAfterMutation()
      })
    } catch (e) {
      alertApiError('Erreur lors de la suppression du tiers', e)
    }
  }

  /** Erreurs de l'édition en ligne, affichées sous les champs de la ligne. */
  const {
    errors: editErrors,
    check: checkEdit,
    clear: clearEditError,
    invalidAttrs: editInvalidAttrs
  } = useFieldErrors({ name: 'payee-edit-name', pattern: 'payee-edit-pattern' })

  /** Enregistre la ligne éditée ; false garde l'édition ouverte (voir useInlineRowEdit). */
  async function savePayeeEdit(id, form) {
    const valid = checkEdit({
      name: form.name.trim() ? '' : 'Saisissez le nom du tiers.',
      pattern: form.pattern.trim() ? '' : 'Saisissez le texte à reconnaître.'
    })
    if (!valid) return false
    const payload = { ...form }
    // Le tiers affiché sur une transaction est le nom du tiers lu par le backend
    // (voir MappeurTransaction#payeeLabel) : un renommage change donc aussi les
    // transactions déjà en cache. Motif, montant et catégorie, eux, ne
    // modifient aucune transaction existante.
    const before = payees.value.find(p => p.id === id)
    const renamed = before?.name !== payload.name.trim()
    const previous = before && { name: before.name, pattern: before.pattern, amount: before.amount, categoryId: before.categoryId }
    try {
      await PayeesAPI.update(id, payload)
      notify('Tiers modifié.', 'success')
    } catch (e) {
      alertApiError('Erreur lors de la modification', e)
      return false
    }
    const refresh = () => Promise.all([refreshAfterMutation(), renamed && refreshAfterSavedAction(dataStore.refreshTransactions)])
    return async () => {
      await refresh()
      if (previous) {
        setLastAction('Tiers modifié', async () => {
          await PayeesAPI.update(id, previous)
          await refresh()
        })
      }
    }
  }

  /** Édition en ligne (mécanique commune, voir services/inlineRowEdit.js ; enregistrement : savePayeeEdit). */
  const inlineEdit = useInlineRowEdit({
    rowSelector: id => `tr[data-payee-id="${id}"]`,
    formFrom: payee => ({ name: payee.name, pattern: payee.pattern, amount: payee.amount, categoryId: payee.categoryId }),
    onStart: () => clearEditError(),
    submit: savePayeeEdit
  })

  const { editingId, editForm, firstEditField, startEdit, cancelEdit, confirmEdit, onRowEnter } = inlineEdit

  return {
    editing: {
      editingId, editForm, firstEditField, startEdit, cancelEdit, confirmEdit, onRowEnter,
      editErrors, clearEditError, editInvalidAttrs
    },
    remove
  }
}
