import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { DEMO_UNAVAILABLE_MESSAGE, createDemoServer, demoAdapter, shiftRecording } from './fauxServeur'

const TODAY = '2026-12-14'

/** Petit jeu de données au format de donnees-demo.json. */
function enregistrement() {
  const t = (id, accountId, date, amount, extra = {}) => ({
    accountId, amount, balanceAdjustment: false, bankLabel: null, categoryId: null, date, duplicateIgnored: false,
    exceptional: false, id, memo: null, payee: null, payeeId: null, paymentMode: 'CARD', periodicExpense: false,
    transferTransactionId: null, validated: true, ...extra
  })
  return {
    dateEnregistrement: '2026-12-14T08:00:00',
    accounts: [
      { archived: false, currency: 'EUR', id: 1, initialBalance: 1000, name: 'Compte courant', notes: null, type: 'CHECKING' },
      { archived: false, currency: 'EUR', id: 2, initialBalance: 0, name: 'Livret A', notes: null, type: 'SAVINGS' }
    ],
    categories: [
      { annualized: false, hidden: false, icon: null, id: 1, name: 'Alimentation', parentId: null, type: 'EXPENSE' },
      { annualized: false, hidden: false, icon: null, id: 2, name: 'Supermarché', parentId: 1, type: 'EXPENSE' },
      { annualized: false, hidden: false, icon: null, id: 3, name: 'Salaire', parentId: null, type: 'INCOME' }
    ],
    payees: [{ amount: null, categoryId: 2, id: 1, name: 'Carrefour', pattern: 'Carrefour' }],
    transactions: [
      t(1, 1, '2026-11-05', -100, { categoryId: 2, payeeId: 1, payee: 'Carrefour' }),
      t(2, 1, '2026-11-28', 2000, { categoryId: 3 }),
      t(3, 1, '2026-12-20', -50, { categoryId: 2 }),
      t(4, 1, '2026-12-02', -30, { validated: false })
    ],
    loans: [{ annualRate: 2.4, id: 1, monthlyInsurance: null, monthlyPayment: 1000, name: 'Prêt', notes: null, principal: 11800, startDate: '2026-01-10', termMonths: 12 }],
    duplicates: [],
    periodicSuggestions: [],
    computedLabelCleanup: []
  }
}

const serveur = () => createDemoServer(enregistrement(), TODAY)

describe('createDemoServer : lectures', () => {
  it('solde = solde initial + transactions déjà passées', () => {
    expect(serveur().handle('get', '/accounts/balances')).toEqual({ 1: 2870, 2: 0 })
  })

  it('liste les transactions des plus récentes aux plus anciennes, avec le nom du tiers', () => {
    const liste = serveur().handle('get', '/transactions')
    expect(liste.map(t => t.id)).toEqual([3, 4, 2, 1])
    expect(liste.at(-1).payee).toBe('Carrefour')
  })

  it('calcule les indicateurs et l’échéancier des prêts', () => {
    const [pret] = serveur().handle('get', '/loans')
    const { rows } = serveur().handle('get', '/loans/1/schedule')
    expect(rows).toHaveLength(12)
    expect(rows.at(-1).remainingBalance).toBe(0)
    expect(pret.payoffDate).toBe('2026-12-10')
    expect(pret.currentRemainingBalance).toBe(0)
  })

  it('renvoie une copie : l’état du serveur reste intact', () => {
    const demo = serveur()
    demo.handle('get', '/accounts')[0].name = 'modifié'
    expect(demo.handle('get', '/accounts')[0].name).toBe('Compte courant')
  })
})

describe('createDemoServer : modifications', () => {
  it('une transaction ajoutée change le solde et les rapports', () => {
    const demo = serveur()
    const creee = demo.handle('post', '/transactions', {}, { accountId: 1, date: '2026-11-20', amount: -40, payee: 'Carrefour City', categoryId: 2, validated: true })
    expect(creee).toMatchObject({ id: 5, payee: 'Carrefour', payeeId: 1 })
    expect(demo.handle('get', '/accounts/balances')[1]).toBe(2830)
    expect(demo.handle('get', '/reports/expenses-by-category', { from: '2026-11-01', to: '2026-11-30' }))
      .toEqual([{ category: 'Alimentation : Supermarché', categoryId: 2, uncategorized: false, total: 140, percentage: 100 }])
  })

  it('crée un tiers à la volée et le retire quand il ne sert plus', () => {
    const demo = serveur()
    const t = demo.handle('post', '/transactions', {}, { accountId: 1, date: '2026-12-01', amount: -12, payee: 'Boulangerie', validated: true })
    expect(demo.handle('get', '/payees').map(p => p.name)).toContain('Boulangerie')
    demo.handle('delete', `/transactions/${t.id}`)
    expect(demo.handle('get', '/payees').map(p => p.name)).not.toContain('Boulangerie')
  })

  it('un virement crée deux transactions liées, hors des rapports', () => {
    const demo = serveur()
    const depensesDecembre = () => demo.handle('get', '/reports/expenses-by-category', { from: '2026-12-01', to: '2026-12-31' })
    const avant = depensesDecembre()
    const [debit, credit] = demo.handle('post', '/transactions/transfer', {}, { fromAccountId: 1, toAccountId: 2, amount: 300, date: '2026-12-01' })
    expect(debit).toMatchObject({ amount: -300, payee: 'Virement vers Livret A', transferTransactionId: credit.id })
    expect(credit.payee).toBe('Virement depuis Compte courant')
    expect(demo.handle('get', '/accounts/balances')).toEqual({ 1: 2570, 2: 300 })
    expect(depensesDecembre()).toEqual(avant)
    demo.handle('delete', `/transactions/${credit.id}`)
    expect(demo.handle('get', '/transactions')).toHaveLength(4)
  })

  it('valide les transactions en attente', () => {
    const demo = serveur()
    expect(demo.handle('post', '/transactions/validate-all', { accountId: 1 })).toEqual({ validated: 1 })
    expect(demo.handle('get', '/transactions').every(t => t.validated)).toBe(true)
  })

  it('refuse une saisie invalide avec un message', () => {
    expect(() => serveur().handle('post', '/transactions', {}, { accountId: 1, date: '2026-12-01', amount: 0 }))
      .toThrow('Le montant ne peut pas être nul.')
    expect(() => serveur().handle('delete', '/categories/1')).toThrow(/utilisée par 2 transaction/)
  })

  it('refuse les actions que la démo ne propose pas', () => {
    expect(() => serveur().handle('post', '/import/csv')).toThrow(DEMO_UNAVAILABLE_MESSAGE)
  })
})

describe('shiftRecording', () => {
  it('décale les dates du nombre de mois écoulés depuis l’enregistrement', () => {
    const decale = shiftRecording(enregistrement(), '2027-03-02')
    expect(decale.transactions[0].date).toBe('2027-02-05')
    expect(decale.loans[0].startDate).toBe('2026-04-10')
    expect(decale.dateEnregistrement).toBe('2027-03-14T08:00:00')
  })

  it('ne change rien le mois de l’enregistrement', () => {
    expect(shiftRecording(enregistrement(), '2026-12-31')).toEqual(enregistrement())
  })
})

describe('demoAdapter', () => {
  beforeAll(() => {
    vi.stubGlobal('document', { baseURI: 'http://demo/' })
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => enregistrement() })))
  })
  afterAll(() => vi.unstubAllGlobals())

  it('répond au format d’axios, corps JSON compris', async () => {
    const reponse = await demoAdapter({ method: 'post', url: '/categories', data: JSON.stringify({ name: 'Vacances' }) })
    expect(reponse).toMatchObject({ status: 200, data: { name: 'Vacances', type: 'EXPENSE' } })
  })

  it('transmet les erreurs comme le serveur (response.data.error)', async () => {
    await expect(demoAdapter({ method: 'post', url: '/import/qif' }))
      .rejects.toMatchObject({ response: { status: 403, data: { error: DEMO_UNAVAILABLE_MESSAGE } } })
    await expect(demoAdapter({ method: 'get', url: '/loans/99/schedule' }))
      .rejects.toMatchObject({ response: { status: 404 } })
  })
})
