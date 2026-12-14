// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import PayeeAutocomplete from './PayeeAutocomplete.vue'
import CategoryAutocomplete from './CategoryAutocomplete.vue'
import { monter, rendu, touche } from '../test/dom'

/** Tape un texte dans le champ, comme au clavier (événement input). */
async function saisir(champ, texte) {
  champ.focus()
  champ.value = texte
  champ.dispatchEvent(new Event('input'))
  await rendu()
}

const options = () => [...document.querySelectorAll('[role="option"]')].map(o => o.textContent.trim())

describe('PayeeAutocomplete : saisie libre du tiers (règle métier)', () => {
  let montage
  afterEach(() => montage?.demonter())
  const tiers = [{ id: 1, name: 'Carrefour' }, { id: 2, name: 'Carrefour Market' }, { id: 3, name: 'Boulangerie' }]

  it('propose les tiers connus qui correspondent à la saisie', async () => {
    montage = monter(PayeeAutocomplete, { payees: tiers, modelValue: '' })
    await saisir(document.querySelector('input'), 'carre')
    expect(options()).toEqual(['Carrefour', 'Carrefour Market'])
  })

  it('transmet un nom inconnu tel quel : le serveur créera le tiers', async () => {
    const miseAJour = vi.fn()
    montage = monter(PayeeAutocomplete, { payees: tiers, modelValue: '', 'onUpdate:modelValue': miseAJour })
    const champ = document.querySelector('input')
    await saisir(champ, 'Fromagerie du marché')
    expect(miseAJour).toHaveBeenLastCalledWith('Fromagerie du marché')
    champ.dispatchEvent(new Event('blur'))
    await rendu()
    expect(champ.value).toBe('Fromagerie du marché')
  })

  it('↓ puis Entrée choisit la suggestion, sans remonter à la fenêtre', async () => {
    const miseAJour = vi.fn()
    montage = monter(PayeeAutocomplete, { payees: tiers, modelValue: '', 'onUpdate:modelValue': miseAJour })
    const champ = document.querySelector('input')
    await saisir(champ, 'boul')
    touche(champ, 'ArrowDown')
    await rendu()
    expect(touche(champ, 'Enter').defaultPrevented).toBe(true)
    expect(miseAJour).toHaveBeenLastCalledWith('Boulangerie')
  })
})

describe('CategoryAutocomplete : catégorie existante seulement (règle métier)', () => {
  let montage
  afterEach(() => montage?.demonter())
  const categories = [
    { id: 1, label: 'Alimentation', type: 'EXPENSE', selectable: false },
    { id: 2, label: 'Alimentation › Supermarché', type: 'EXPENSE', selectable: true },
    { id: 3, label: 'Salaire', type: 'INCOME', selectable: true }
  ]

  it('refuse un texte libre : revient à la catégorie choisie avant', async () => {
    const miseAJour = vi.fn()
    montage = monter(CategoryAutocomplete, { categories, modelValue: 3, 'onUpdate:modelValue': miseAJour })
    const champ = document.querySelector('input')
    await saisir(champ, 'Nouvelle catégorie')
    champ.dispatchEvent(new Event('blur'))
    await rendu()
    expect(miseAJour).not.toHaveBeenCalled()
    expect(champ.value).toBe('Salaire')
  })

  it('retient un texte qui désigne exactement une catégorie, casse ignorée', async () => {
    const miseAJour = vi.fn()
    montage = monter(CategoryAutocomplete, { categories, modelValue: null, 'onUpdate:modelValue': miseAJour })
    const champ = document.querySelector('input')
    await saisir(champ, 'salaire')
    champ.dispatchEvent(new Event('blur'))
    expect(miseAJour).toHaveBeenLastCalledWith(3)
  })

  it('un champ vidé retire la catégorie', async () => {
    const miseAJour = vi.fn()
    montage = monter(CategoryAutocomplete, { categories, modelValue: 2, 'onUpdate:modelValue': miseAJour })
    const champ = document.querySelector('input')
    await saisir(champ, '')
    champ.dispatchEvent(new Event('blur'))
    expect(miseAJour).toHaveBeenLastCalledWith(null)
  })

  it('pour une dépense, ne propose pas les catégories de revenu', async () => {
    montage = monter(CategoryAutocomplete, { categories, modelValue: null, transactionType: 'EXPENSE' })
    await saisir(document.querySelector('input'), '')
    expect(options().join(' ')).toContain('Supermarché')
    expect(options().join(' ')).not.toContain('Salaire')
  })
})
