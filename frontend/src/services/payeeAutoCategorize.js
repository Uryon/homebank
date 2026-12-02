import { computed, ref } from 'vue'
import { PayeesAPI, TransactionsAPI } from './api'
import { alertApiError, refreshAfterSavedAction } from './errors'
import { dataStore } from './dataStore'
import { categoryChipInfo } from './categories'
import { categoryIdsByPayeeId, suggestedCategoryIdFor } from './payeeFilters'

/**
 * Catégorisation automatique en masse (voir ServiceCategorisationAuto#autoCategorize
 * côté backend) : catégorise en une fois tous les tiers éligibles, et propage
 * la catégorie ainsi déterminée aux transactions de ces tiers encore sans
 * catégorie. Annulable.
 *
 * - `payees` : tiers de la page (ref), photographiés avant l'opération ;
 * - `refreshAfterMutation` : revalidation des tiers de la page ;
 * - `setLastAction` : enregistrement de l'annulation (voir lastAction.js).
 */
export function usePayeeAutoCategorize({ payees, refreshAfterMutation, setLastAction }) {
  const autoCategorizing = ref(false)
  const autoCategorizeResult = ref(null)

  /**
   * Annule une catégorisation automatique : tiers et transactions concernés
   * étaient tous sans catégorie avant, ils le redeviennent.
   */
  async function undoAutoCategorize({ payeeIds = [], transactionIds = [] }, payeesBefore) {
    const payeeUpdates = payeeIds
      .map(id => payeesBefore.get(id))
      .filter(Boolean)
      .map(p => PayeesAPI.update(p.id, { name: p.name, pattern: p.pattern, amount: p.amount, categoryId: null }))
    const transactionUpdate = transactionIds.length
      ? TransactionsAPI.bulkUpdate({ ids: transactionIds, categoryIdProvided: true, categoryId: null })
      : null
    await Promise.all([...payeeUpdates, transactionUpdate])
    autoCategorizeResult.value = null
    await Promise.all([refreshAfterMutation(), refreshAfterSavedAction(dataStore.refreshTransactions)])
  }

  /** Revalide aussi les transactions, pas seulement les tiers : des transactions peuvent avoir changé. */
  async function runAutoCategorize() {
    autoCategorizing.value = true
    autoCategorizeResult.value = null
    // Tiers tels qu'avant l'opération, pour pouvoir leur retirer la catégorie.
    const payeesBefore = new Map(payees.value.map(p => [p.id, p]))
    try {
      const result = await PayeesAPI.autoCategorize()
      autoCategorizeResult.value = result
      await Promise.all([dataStore.refreshPayees(), dataStore.refreshTransactions()])
      if (result.payeeIds?.length || result.transactionIds?.length) {
        setLastAction('Catégorisation automatique', () => undoAutoCategorize(result, payeesBefore))
      }
    } catch (e) {
      alertApiError('Erreur lors de la catégorisation automatique', e)
    } finally {
      autoCategorizing.value = false
    }
  }

  return { autoCategorizing, autoCategorizeResult, runAutoCategorize }
}

/**
 * Suggestion de catégorie, tiers par tiers : un tiers sans catégorie dont les
 * transactions catégorisées s'accordent sur une seule (voir
 * suggestedCategoryIdFor) se la voit proposer, applicable en un clic et
 * annulable. Calculé une fois quand tiers, transactions ou catégories
 * changent, jamais au rendu.
 *
 * - `payees` / `categoriesById` : tiers de la page et Map id → catégorie (refs) ;
 * - `categoryLabel(id)` : libellé « Parent : Enfant » de l'info-bulle ;
 * - `refreshAfterMutation`, `setLastAction` : comme usePayeeAutoCategorize.
 */
export function usePayeeCategorySuggestions({ payees, categoriesById, categoryLabel, refreshAfterMutation, setLastAction }) {
  /** Catégories des transactions déjà catégorisées de chaque tiers, indexées une seule fois. */
  const categoryIdsByPayee = computed(() => categoryIdsByPayeeId(dataStore.state.transactions))

  /** Suggestion par id de tiers : { categoryId, path « Parent › Enfant » comme les pastilles, title }. */
  const suggestionByPayeeId = computed(() => {
    const suggestions = new Map()
    for (const payee of payees.value) {
      const categoryId = suggestedCategoryIdFor(payee, categoryIdsByPayee.value, categoriesById.value)
      if (!categoryId) continue
      suggestions.set(payee.id, {
        categoryId,
        path: categoryChipInfo(categoryId, categoriesById.value)?.path || '—',
        title: `Toutes les transactions déjà catégorisées de ce tiers utilisent ${categoryLabel(categoryId)} — cliquer pour appliquer cette catégorie au tiers`
      })
    }
    return suggestions
  })

  const applyingSuggestionId = ref(null)

  /** Applique la catégorie suggérée sans passer par l'édition complète de la ligne. */
  async function applySuggestion(payee) {
    const categoryId = suggestionByPayeeId.value.get(payee.id)?.categoryId
    if (!categoryId) return
    applyingSuggestionId.value = payee.id
    try {
      const fields = { name: payee.name, pattern: payee.pattern, amount: payee.amount }
      await PayeesAPI.update(payee.id, { ...fields, categoryId })
      await refreshAfterMutation()
      setLastAction('Catégorie suggérée appliquée', async () => {
        await PayeesAPI.update(payee.id, { ...fields, categoryId: null })
        await refreshAfterMutation()
      })
    } catch (e) {
      alertApiError("Erreur lors de l'application de la catégorie suggérée", e)
    } finally {
      applyingSuggestionId.value = null
    }
  }

  return { suggestionByPayeeId, applyingSuggestionId, applySuggestion }
}
