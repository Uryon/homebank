// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import TransactionCreateModal from './TransactionCreateModal.vue'
import { bouton, cliquer, monterAppli, rendu, saisir, touche } from '../test/dom'

/**
 * Fenêtre « Nouvelle transaction » : le montant se tape sans signe et prend
 * celui du sens choisi (Dépense/Revenu), quel que soit le chemin
 * d'enregistrement (bouton ou Entrée dans le champ Montant).
 */
let montage

afterEach(() => montage?.demonter())

async function monterFenetre(draft = {}) {
  const onSubmit = vi.fn()
  montage = await monterAppli(() => h(TransactionCreateModal, {
    draft: { accountId: 1, date: '2026-12-01', payee: 'Boulangerie', amount: null, categoryId: null, paymentMode: 'NONE', memo: '', ...draft },
    accounts: [{ id: 1, name: 'Compte courant' }],
    payees: [],
    payeeIndex: new Map(),
    categories: [],
    onSubmit
  }))
  return onSubmit
}

const montant = () => document.getElementById('new-tx-amount')
const montantEnvoye = onSubmit => onSubmit.mock.calls[0][0].amount

describe('TransactionCreateModal', () => {
  it('Entrée dans le Montant enregistre une dépense, avec son signe', async () => {
    const onSubmit = await monterFenetre()
    await saisir(montant(), '12,5')
    touche(montant(), 'Enter')

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(montantEnvoye(onSubmit)).toBe(-12.5)
  })

  it('en Revenu, Entrée enregistre un montant positif', async () => {
    const onSubmit = await monterFenetre()
    await cliquer(bouton('Revenu'))
    await saisir(montant(), '1500')
    touche(montant(), 'Enter')

    expect(montantEnvoye(onSubmit)).toBe(1500)
  })

  it('un montant tapé négatif bascule sur Dépense, même en Revenu', async () => {
    const onSubmit = await monterFenetre()
    await cliquer(bouton('Revenu'))
    await saisir(montant(), '-20')
    touche(montant(), 'Enter')

    expect(montantEnvoye(onSubmit)).toBe(-20)
    await rendu()
    expect(bouton('Dépense').getAttribute('aria-checked')).toBe('true')
  })

  it('le bouton Enregistrer envoie aussi la dépense signée', async () => {
    const onSubmit = await monterFenetre()
    await saisir(montant(), '8')
    montant().dispatchEvent(new Event('blur'))
    await cliquer(bouton('Enregistrer'))

    expect(montantEnvoye(onSubmit)).toBe(-8)
  })

  it('refuse un montant vide, sans rien envoyer', async () => {
    const onSubmit = await monterFenetre()
    await cliquer(bouton('Enregistrer'))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(montant().getAttribute('aria-invalid')).toBe('true')
  })
})
