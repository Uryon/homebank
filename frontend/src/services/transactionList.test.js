import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

vi.mock('./dataStore', async () => {
  const { reactive: react } = await import('vue')
  return { dataStore: { state: react({ transactions: [], categories: [], accounts: [], payees: [] }) } }
})

import { dataStore } from './dataStore'
import { useTransactionList } from './transactionList'

const operations = [
  { id: 1, accountId: 1, date: '2026-12-02', payee: 'Carrefour', amount: -50, categoryId: 5, validated: true },
  { id: 2, accountId: 1, date: '2026-11-20', payee: 'EDF', amount: -120, categoryId: null, validated: false },
  { id: 3, accountId: 2, date: '2025-11-03', payee: 'Carrefour', amount: -80, categoryId: 5, validated: true }
]

const ids = list => list.value.map(t => t.id)

describe('useTransactionList', () => {
  beforeEach(() => {
    dataStore.state.transactions = reactive(operations.map(t => ({ ...t })))
  })

  it('filtre par compte : années et opérations à catégoriser suivent', () => {
    const list = useTransactionList()
    expect(list.availableYears.value).toEqual([2026, 2025])

    list.filters.filterAccount.value = 2

    expect(ids(list.sortedTransactions)).toEqual([3])
    expect(list.availableYears.value).toEqual([2025])
    expect(list.uncategorizedCount.value).toBe(0)
  })

  it('cumule période, statut et recherche (texte ou montant)', () => {
    const list = useTransactionList()
    list.filters.searchQuery.value = 'carrefour'
    expect(ids(list.filteredTransactions)).toEqual([1, 3])

    list.filters.filterYear.value = 2026
    expect(ids(list.filteredTransactions)).toEqual([1])

    list.filters.searchQuery.value = '< -100'
    expect(ids(list.filteredTransactions)).toEqual([2])

    list.filters.searchQuery.value = ''
    list.filters.pendingOnly.value = true
    expect(ids(list.filteredTransactions)).toEqual([2])
  })

  it('tri par dépense au clic, la plus grosse en premier', () => {
    const list = useTransactionList()
    list.toggleSort('expense')
    expect(ids(list.sortedTransactions)).toEqual([2, 3, 1])
  })
})
