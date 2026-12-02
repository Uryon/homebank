import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

vi.mock('./api', () => ({
  TransactionsAPI: {
    update: vi.fn(),
    remove: vi.fn(),
    togglePeriodicExpense: vi.fn(),
    toggleExceptional: vi.fn(),
    toggleValidated: vi.fn()
  }
}))
vi.mock('./feedback', () => ({ notify: vi.fn(), askConfirm: vi.fn() }))
vi.mock('./errors', () => ({ alertApiError: vi.fn() }))
vi.mock('./dataStore', () => ({
  dataStore: { showSavedTransaction: vi.fn(), hideDeletedTransactions: vi.fn(), applyTransactionUpdate: vi.fn() }
}))
vi.mock('./rowKeyboard', () => ({ neighborRowId: vi.fn(() => 2), restoreFocusToRow: vi.fn() }))

const { TransactionsAPI } = await import('./api')
const { askConfirm } = await import('./feedback')
const { alertApiError } = await import('./errors')
const { dataStore } = await import('./dataStore')
const { restoreFocusToRow } = await import('./rowKeyboard')
const { useTransactionRowActions } = await import('./transactionRowActions')

const tx = (id, extra = {}) => ({ id, accountId: 1, date: '2026-11-16', amount: -10, validated: false, ...extra })

function setup(rows = [tx(1), tx(2)]) {
  const ctx = {
    load: vi.fn().mockResolvedValue(),
    setLastAction: vi.fn(),
    offerRestore: vi.fn(),
    snapshotsBeforeDeletion: vi.fn(list => list.map(t => ({ ...t })))
  }
  const actions = useTransactionRowActions({ transactions: ref(rows), visibleRows: () => rows, ...ctx })
  return { actions, ctx }
}

describe('useTransactionRowActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    askConfirm.mockResolvedValue(true)
  })

  it('n’édite qu’une ligne à la fois', () => {
    const { actions } = setup()

    actions.startEdit(tx(1))
    actions.startEdit(tx(2))
    expect(actions.editingId.value).toBe(2)

    actions.cancelEdit()
    expect(actions.editingId.value).toBeNull()
  })

  it('enregistre, ferme l’édition et propose de revenir à l’état d’avant', async () => {
    const { actions, ctx } = setup([tx(1, { memo: 'avant' })])
    TransactionsAPI.update.mockResolvedValue({ id: 1 })

    actions.startEdit(tx(1))
    await actions.confirmEdit({ memo: 'après' })

    expect(TransactionsAPI.update).toHaveBeenCalledWith(1, { memo: 'après' })
    expect(actions.editingId.value).toBeNull()
    expect(dataStore.showSavedTransaction).toHaveBeenCalledWith({ id: 1 })
    expect(ctx.setLastAction.mock.calls[0][0]).toBe('Transaction modifiée')

    await ctx.setLastAction.mock.calls[0][1]()
    expect(TransactionsAPI.update.mock.calls[1][0]).toBe(1)
    expect(TransactionsAPI.update.mock.calls[1][1].memo).toBe('avant')
  })

  it('garde l’édition ouverte si l’enregistrement échoue', async () => {
    const { actions, ctx } = setup()
    TransactionsAPI.update.mockRejectedValue(new Error('400'))

    actions.startEdit(tx(1))
    await actions.confirmEdit({})

    expect(actions.editingId.value).toBe(1)
    expect(alertApiError).toHaveBeenCalled()
    expect(ctx.setLastAction).not.toHaveBeenCalled()
  })

  it('sans ligne en édition, n’envoie rien', async () => {
    await setup().actions.confirmEdit({})
    expect(TransactionsAPI.update).not.toHaveBeenCalled()
  })

  it('supprime, rend le focus à la ligne voisine et propose de restaurer', async () => {
    const { actions, ctx } = setup()

    await actions.remove(tx(1))

    expect(TransactionsAPI.remove).toHaveBeenCalledWith(1)
    expect(dataStore.hideDeletedTransactions).toHaveBeenCalledWith([1])
    expect(restoreFocusToRow).toHaveBeenCalledWith('tr[data-transaction-id="2"]')
    expect(ctx.offerRestore).toHaveBeenCalledWith('Transaction supprimée', [tx(1)])
  })

  it('ne supprime rien sans confirmation', async () => {
    askConfirm.mockResolvedValue(false)
    await setup().actions.remove(tx(1))
    expect(TransactionsAPI.remove).not.toHaveBeenCalled()
  })

  it('bascule un drapeau, et l’annulation rejoue la même bascule', async () => {
    const { actions, ctx } = setup()
    TransactionsAPI.toggleValidated.mockResolvedValue(tx(1, { validated: true }))

    await actions.toggleValidated(tx(1))
    await ctx.setLastAction.mock.calls[0][1]()

    expect(TransactionsAPI.toggleValidated).toHaveBeenCalledTimes(2)
    expect(dataStore.applyTransactionUpdate).toHaveBeenCalledWith(tx(1, { validated: true }))
    expect(ctx.setLastAction.mock.calls[0][0]).toBe('Statut "validée" modifié')
  })

  it('une bascule refusée n’est pas proposée à l’annulation', async () => {
    const { actions, ctx } = setup()
    TransactionsAPI.togglePeriodicExpense.mockRejectedValue(new Error('500'))

    await actions.togglePeriodic(tx(1))

    expect(alertApiError).toHaveBeenCalled()
    expect(ctx.setLastAction).not.toHaveBeenCalled()
  })
})
