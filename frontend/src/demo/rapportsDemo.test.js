import { describe, expect, it } from 'vitest'
import { addMonths, annualizedShare, divideHalfUp, monthlySavings } from './rapportsDemo'

describe('calculs au centime', () => {
  it('arrondit la moitié en s’éloignant de zéro, comme HALF_UP', () => {
    expect(divideHalfUp(25, 10)).toBe(3)
    expect(divideHalfUp(-25, 10)).toBe(-3)
    expect(divideHalfUp(24, 10)).toBe(2)
  })

  it('lisse un montant annuel sur 12 mois, le dernier prend le reste', () => {
    const parts = Array.from({ length: 12 }, (_, i) => annualizedShare(-10000, i))
    expect(parts[0]).toBe(-833)
    expect(parts[11]).toBe(-837)
    expect(parts.reduce((a, b) => a + b, 0)).toBe(-10000)
  })

  it('décale d’un mois en ramenant au dernier jour si besoin', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2026-03-15', -15)).toBe('2024-12-15')
  })
})

describe('monthlySavings', () => {
  const data = {
    accounts: [],
    categories: [{ id: 1, name: 'Assurance', parentId: null, annualized: true }],
    transactions: [
      { id: 1, date: '2026-06-10', amount: 1200, categoryId: null, transferTransactionId: null },
      { id: 2, date: '2026-11-03', amount: -1200, categoryId: 1, transferTransactionId: null },
      { id: 3, date: '2026-11-04', amount: -500, categoryId: null, transferTransactionId: 9 }
    ]
  }

  it('net des mois passés (lissage annuel, virements exclus), moyenne sur les mois à venir', () => {
    const mois = monthlySavings(data, { months: 3, referenceMonth: '2026-12-01' }, '2026-12-14')
    expect(mois.map(m => [m.date, m.savings, m.forecast])).toEqual([
      ['2026-10-01', 0, false],
      ['2026-11-01', -100, false],
      ['2026-12-01', 91.67, true]
    ])
  })
})
