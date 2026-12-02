import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

vi.mock('./api', () => ({
  PayeesAPI: { update: vi.fn() },
  TransactionsAPI: { remove: vi.fn(), restore: vi.fn(), markNotDuplicate: vi.fn(), unmarkNotDuplicate: vi.fn() }
}))
vi.mock('./feedback', () => ({ notify: vi.fn(), askText: vi.fn() }))
// refreshAfterSavedAction fidèle au vrai : l'échec du rechargement est signalé, pas propagé.
vi.mock('./errors', () => {
  const alertApiError = vi.fn()
  const refreshAfterSavedAction = vi.fn(async refresh => {
    try { await refresh() } catch (e) { alertApiError('Action effectuée, mais le rafraîchissement a échoué', e) }
  })
  return { alertApiError, refreshAfterSavedAction }
})
vi.mock('./dataStore', () => ({
  dataStore: { state: { transactions: [] }, refreshTransactions: vi.fn(), refreshPayees: vi.fn() }
}))

const { PayeesAPI, TransactionsAPI } = await import('./api')
const { askText } = await import('./feedback')
const { alertApiError } = await import('./errors')
const { dataStore } = await import('./dataStore')
const { useDuplicateActions } = await import('./duplicateActions')

const tx = (id, extra = {}) => ({ id, accountId: 1, date: '2026-11-02', amount: -20, validated: false, ...extra })

let load
let setLastAction
let actions
beforeEach(() => {
  vi.clearAllMocks()
  dataStore.refreshTransactions.mockResolvedValue()
  load = vi.fn().mockResolvedValue()
  setLastAction = vi.fn()
  actions = useDuplicateActions({ load, setLastAction, payeesById: ref(new Map()) })
})

/** Ids restaurés par l'annulation enregistrée dans setLastAction. */
async function undoAndGetRestoredIds() {
  await setLastAction.mock.calls[0][1]()
  return TransactionsAPI.restore.mock.calls[0][0].map(s => s.id)
}

describe('doublons certains', () => {
  it('garde l’occurrence validée, supprime les autres, et l’annulation les restaure', async () => {
    TransactionsAPI.remove.mockResolvedValue()
    const group = { transactions: [tx(1), tx(2, { validated: true }), tx(3)] }

    await actions.removeDuplicates(group)

    expect(TransactionsAPI.remove.mock.calls.map(c => c[0])).toEqual([1, 3])
    expect(setLastAction.mock.calls[0][0]).toBe('2 doublons supprimés')
    expect(await undoAndGetRestoredIds()).toEqual([1, 3])
    expect(actions.removingGroupKey.value).toBeNull()
  })

  it('échec partiel : seule la suppression réussie est annulable, la page est resynchronisée', async () => {
    TransactionsAPI.remove.mockImplementation(id => (id === 3 ? Promise.reject(new Error('500')) : Promise.resolve()))
    const group = { transactions: [tx(1, { validated: true }), tx(2), tx(3)] }

    await actions.removeDuplicates(group)

    expect(alertApiError).toHaveBeenCalledWith('Erreur lors de la suppression des doublons', expect.any(Error))
    expect(setLastAction.mock.calls[0][0]).toBe('1 doublon supprimé')
    expect(await undoAndGetRestoredIds()).toEqual([2])
    expect(load).toHaveBeenCalled()
  })

  it('tout échoue : aucune annulation proposée', async () => {
    TransactionsAPI.remove.mockRejectedValue(new Error('500'))

    await actions.removeDuplicates({ transactions: [tx(1), tx(2)] })

    expect(setLastAction).not.toHaveBeenCalled()
    expect(load).toHaveBeenCalled()
  })
})

describe('remboursements', () => {
  it('supprime la paire entière', async () => {
    TransactionsAPI.remove.mockResolvedValue()

    await actions.removeReimbursementGroup({ transactions: [tx(1), tx(2, { amount: 20 })] })

    expect(TransactionsAPI.remove).toHaveBeenCalledTimes(2)
    expect(setLastAction.mock.calls[0][0]).toBe('2 transactions supprimées')
  })
})

describe('doublons probables', () => {
  const socares = { id: 7, name: 'Socares', pattern: 'SOCARES', amount: null, categoryId: 4 }
  const group = { transactions: [tx(1, { payee: 'PRLV ASSUR 06.2026', payeeId: 9 }), tx(2, { payee: 'Socares', payeeId: 7 })] }

  it('supprime la ligne puis apprend son libellé dans le motif du tiers conservé', async () => {
    actions = useDuplicateActions({ load, setLastAction, payeesById: ref(new Map([[7, socares]])) })
    TransactionsAPI.remove.mockResolvedValue()
    askText.mockResolvedValue('SOCARES')

    await actions.removeSingle(group.transactions[0], group)

    expect(PayeesAPI.update).toHaveBeenCalledWith(7, expect.objectContaining({ pattern: expect.stringMatching(/^SOCARES;.*ASSUR/) }))
    expect(setLastAction.mock.calls[0][0]).toBe('Transaction supprimée')
    expect(load).toHaveBeenCalled()
    expect(actions.removingId.value).toBeNull()
  })

  it('échec de suppression : ni annulation, ni motif, ni rechargement', async () => {
    TransactionsAPI.remove.mockRejectedValue(new Error('500'))

    await actions.removeSingle(group.transactions[0], group)

    expect(setLastAction).not.toHaveBeenCalled()
    expect(askText).not.toHaveBeenCalled()
    expect(load).not.toHaveBeenCalled()
  })
})

describe('marquage « non doublon »', () => {
  it('marque tout le groupe ; l’annulation le démarque', async () => {
    TransactionsAPI.markNotDuplicate.mockResolvedValue()

    await actions.markGroupNotDuplicate({ transactions: [tx(1), tx(2)] })

    expect(TransactionsAPI.markNotDuplicate).toHaveBeenCalledWith([1, 2])
    await setLastAction.mock.calls[0][1]()
    expect(TransactionsAPI.unmarkNotDuplicate).toHaveBeenCalledWith([1, 2])
    expect(actions.markingGroupKey.value).toBeNull()
  })

  it('échec : erreur affichée, aucune annulation', async () => {
    TransactionsAPI.markNotDuplicate.mockRejectedValue(new Error('500'))

    await actions.markSingleNotDuplicate(tx(5))

    expect(alertApiError).toHaveBeenCalledWith('Erreur lors du marquage', expect.any(Error))
    expect(setLastAction).not.toHaveBeenCalled()
    expect(actions.markingId.value).toBeNull()
  })
})
