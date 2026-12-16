import { describe, expect, it } from 'vitest'
import { GETTING_STARTED_STORAGE_KEY, dismissGettingStarted, gettingStartedSteps, isGettingStartedDismissed } from './gettingStarted'

const etat = steps => Object.fromEntries(steps.map(step => [step.key, step.done]))
const etape = (steps, key) => steps.find(step => step.key === key)
const BASE_VIDE = { accountCount: 0, categoryCount: 0, transactionCount: 0, uncategorizedCount: 0 }

/** Stockage en mémoire, au contrat de localStorage. */
function stockage() {
  const valeurs = new Map()
  return { getItem: key => valeurs.get(key) ?? null, setItem: (key, value) => valeurs.set(key, String(value)) }
}

describe('gettingStartedSteps', () => {
  it('base vide : rien n’est fait, dans l’ordre compte, catégories, opérations, classement', () => {
    expect(etat(gettingStartedSteps(BASE_VIDE)))
      .toEqual({ account: false, categories: false, transactions: false, classify: false })
    expect(gettingStartedSteps(BASE_VIDE).map(step => step.key)).toEqual(['account', 'categories', 'transactions', 'classify'])
  })

  it('classer n’est fait qu’avec des opérations, toutes classées', () => {
    const avec = valeurs => etat(gettingStartedSteps({ ...BASE_VIDE, accountCount: 1, categoryCount: 20, ...valeurs }))
    expect(avec({ transactionCount: 0 }).classify).toBe(false)
    expect(avec({ transactionCount: 12, uncategorizedCount: 3 }).classify).toBe(false)
    expect(avec({ transactionCount: 12, uncategorizedCount: 0 }))
      .toEqual({ account: true, categories: true, transactions: true, classify: true })
  })

  it('l’étape « classer » mène aux opérations sans catégorie, avec leur nombre', () => {
    const classer = etape(gettingStartedSteps({ ...BASE_VIDE, transactionCount: 12, uncategorizedCount: 3 }), 'classify')
    expect(classer.links).toEqual([{ label: '3 opérations à classer', to: { path: '/transactions', query: { uncategorized: '1' } } }])
  })

  it('les étapes mènent à la création de compte, aux catégories courantes, à l’import et à la saisie', () => {
    const steps = gettingStartedSteps(BASE_VIDE)
    expect(etape(steps, 'account').links[0].to).toEqual({ path: '/accounts', query: { action: 'new-account' } })
    expect(etape(steps, 'categories').links[0].to).toEqual({ path: '/categories', query: { action: 'starter' } })
    expect(etape(steps, 'transactions').links.map(link => link.to)).toEqual(['/import', { path: '/transactions', query: { action: 'new-transaction' } }])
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
