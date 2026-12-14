import { describe, expect, it } from 'vitest'
import { annualRateError, defaultLoan, isOngoingLoan, monthlyPaymentFor } from './loanMath'

describe('monthlyPaymentFor', () => {
  it('calcule la mensualité d\'un prêt à taux fixe', () => {
    // 200 000 € sur 20 ans à 3 % : 1 109,20 € (valeur de référence des simulateurs)
    expect(monthlyPaymentFor(200000, 3, 240)).toBe(1109.2)
  })

  it('divise simplement le capital à taux nul', () => {
    expect(monthlyPaymentFor(12000, 0, 24)).toBe(500)
    expect(monthlyPaymentFor(12000, null, 24)).toBe(500)
  })

  it('renvoie null tant que capital ou durée manquent', () => {
    expect(monthlyPaymentFor(0, 3, 240)).toBeNull()
    expect(monthlyPaymentFor(200000, 3, null)).toBeNull()
    expect(monthlyPaymentFor('abc', 3, 240)).toBeNull()
    expect(monthlyPaymentFor(200000, 3, 'abc')).toBeNull()
  })
})

describe('annualRateError', () => {
  it('exige un taux, 0 compris pour un prêt sans intérêts', () => {
    expect(annualRateError('')).toContain('Saisissez le taux')
    expect(annualRateError(null)).toContain('Saisissez le taux')
    expect(annualRateError(-1)).toBe('Le taux ne peut pas être négatif.')
    expect(annualRateError(0)).toBe('')
    expect(annualRateError(3.25)).toBe('')
  })
})

describe('isOngoingLoan', () => {
  it('distingue un prêt en cours d\'un prêt remboursé', () => {
    expect(isOngoingLoan({ currentRemainingBalance: 1200.5 })).toBe(true)
    expect(isOngoingLoan({ currentRemainingBalance: 0 })).toBe(false)
    expect(isOngoingLoan({})).toBe(false)
  })
})

describe('defaultLoan', () => {
  const termine = { id: 1, currentRemainingBalance: 0 }
  const enCours = { id: 2, currentRemainingBalance: 5000 }

  it('choisit le premier prêt encore en cours', () => {
    expect(defaultLoan([termine, enCours])).toBe(enCours)
  })

  it('à défaut, le premier prêt ; aucun sans prêt', () => {
    expect(defaultLoan([termine])).toBe(termine)
    expect(defaultLoan([])).toBeNull()
  })
})
