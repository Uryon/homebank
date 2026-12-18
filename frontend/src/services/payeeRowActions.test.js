import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

vi.mock('./api', () => ({ PayeesAPI: { update: vi.fn(), remove: vi.fn(), restore: vi.fn() } }))
vi.mock('./dataStore', () => ({ dataStore: { refreshTransactions: vi.fn() } }))
vi.mock('./feedback', () => ({ notify: vi.fn(), askConfirm: vi.fn() }))
vi.mock('./rowKeyboard', () => ({ handleRowEnter: vi.fn(), restoreFocusToRow: vi.fn() }))

import { PayeesAPI } from './api'
import { dataStore } from './dataStore'
import { askConfirm, notify } from './feedback'
import { usePayeeRowActions } from './payeeRowActions'

const carrefour = { id: 1, name: 'Carrefour', pattern: 'CARREFOUR', amount: null, categoryId: 5 }

describe('usePayeeRowActions', () => {
  const refreshAfterMutation = vi.fn()
  const setLastAction = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    // fieldErrors.js donne le focus au premier champ en erreur.
    vi.stubGlobal('document', { getElementById: () => null })
  })

  function rowActions(usage = new Map()) {
    return usePayeeRowActions({ payees: ref([carrefour]), payeeUsage: ref(usage), refreshAfterMutation, setLastAction })
  }

  it('nom vide : rien n\'est envoyé, la ligne reste en édition avec son erreur', async () => {
    const { editing } = rowActions()
    editing.startEdit(carrefour)
    editing.editForm.value.name = '  '

    await editing.confirmEdit()

    expect(PayeesAPI.update).not.toHaveBeenCalled()
    expect(editing.editingId.value).toBe(1)
    expect(editing.editErrors.name).toBe('Saisissez le nom du tiers.')
  })

  it('renommage : transactions rechargées, « Annuler » remet l\'ancien tiers', async () => {
    const { editing } = rowActions()
    editing.startEdit(carrefour)
    editing.editForm.value.name = 'Carrefour Market'

    await editing.confirmEdit()

    expect(PayeesAPI.update).toHaveBeenCalledWith(1, { name: 'Carrefour Market', pattern: 'CARREFOUR', amount: null, categoryId: 5 })
    expect(editing.editingId.value).toBeNull()
    expect(dataStore.refreshTransactions).toHaveBeenCalledOnce()
    await setLastAction.mock.calls[0][1]()
    expect(PayeesAPI.update).toHaveBeenLastCalledWith(1, { name: 'Carrefour', pattern: 'CARREFOUR', amount: null, categoryId: 5 })
  })

  it('tiers utilisé : suppression refusée sans même demander confirmation', async () => {
    await rowActions(new Map([[1, { count: 3, lastDate: '2026-12-01' }]])).remove(carrefour)

    expect(askConfirm).not.toHaveBeenCalled()
    expect(PayeesAPI.remove).not.toHaveBeenCalled()
    expect(notify.mock.calls[0][0]).toContain('3 transactions')
  })

  it('tiers inutilisé : supprimé après confirmation, « Annuler » le recrée à l\'identique', async () => {
    askConfirm.mockResolvedValue(true)
    await rowActions().remove(carrefour)

    expect(PayeesAPI.remove).toHaveBeenCalledWith(1)
    await setLastAction.mock.calls[0][1]()
    expect(PayeesAPI.restore).toHaveBeenCalledWith({ name: 'Carrefour', pattern: 'CARREFOUR', amount: null, categoryId: 5 })
  })
})
