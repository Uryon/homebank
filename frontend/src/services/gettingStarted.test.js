import { describe, expect, it } from 'vitest'
import { GETTING_STARTED_STORAGE_KEY, dismissGettingStarted, gettingStartedSteps, isGettingStartedDismissed } from './gettingStarted'

const etat = steps => Object.fromEntries(steps.map(step => [step.key, step.done]))

/** Stockage en mémoire, au contrat de localStorage. */
function stockage() {
  const valeurs = new Map()
  return { getItem: key => valeurs.get(key) ?? null, setItem: (key, value) => valeurs.set(key, String(value)) }
}

describe('gettingStartedSteps', () => {
  it('base vide : rien n’est fait', () => {
    expect(etat(gettingStartedSteps({ accountCount: 0, transactionCount: 0, uncategorizedCount: 0 })))
      .toEqual({ account: false, transactions: false, categories: false })
  })

  it('classer n’est fait qu’avec des opérations, toutes classées', () => {
    expect(etat(gettingStartedSteps({ accountCount: 1, transactionCount: 0, uncategorizedCount: 0 })).categories).toBe(false)
    expect(etat(gettingStartedSteps({ accountCount: 1, transactionCount: 12, uncategorizedCount: 3 })).categories).toBe(false)
    expect(etat(gettingStartedSteps({ accountCount: 1, transactionCount: 12, uncategorizedCount: 0 })))
      .toEqual({ account: true, transactions: true, categories: true })
  })

  it('l’étape « classer » mène aux opérations sans catégorie, avec leur nombre', () => {
    const classer = gettingStartedSteps({ accountCount: 1, transactionCount: 12, uncategorizedCount: 3 }).find(step => step.key === 'categories')
    expect(classer.links).toEqual([{ label: '3 opérations à classer', to: { path: '/transactions', query: { uncategorized: '1' } } }])
  })

  it('les étapes mènent à la création de compte, à l’import et à la saisie', () => {
    const [compte, operations] = gettingStartedSteps({ accountCount: 0, transactionCount: 0, uncategorizedCount: 0 })
    expect(compte.links[0].to).toEqual({ path: '/accounts', query: { action: 'new-account' } })
    expect(operations.links.map(link => link.to)).toEqual(['/import', { path: '/transactions', query: { action: 'new-transaction' } }])
  })
})

describe('masquer la carte', () => {
  it('le choix est mémorisé', () => {
    const memoire = stockage()
    expect(isGettingStartedDismissed(memoire)).toBe(false)
    dismissGettingStarted(memoire)
    expect(memoire.getItem(GETTING_STARTED_STORAGE_KEY)).toBe('1')
    expect(isGettingStartedDismissed(memoire)).toBe(true)
  })

  it('stockage indisponible : la carte reste affichée, sans erreur', () => {
    const refuse = { getItem() { throw new Error('refusé') }, setItem() { throw new Error('refusé') } }
    expect(() => dismissGettingStarted(refuse)).not.toThrow()
    expect(isGettingStartedDismissed(refuse)).toBe(false)
  })
})
