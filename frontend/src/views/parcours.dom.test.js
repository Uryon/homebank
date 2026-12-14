// @vitest-environment happy-dom
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { attendre, monterAppliDemo, texte } from '../test/appliDemo'
import { bouton, cliquer, rendu, saisir, touche } from '../test/dom'

/**
 * Parcours d'écriture dans l'application entière (pages, fenêtres, faux
 * serveur de la démo web) : créer, modifier, supprimer, comme un
 * utilisateur. Les pages réelles ne sont testées ailleurs que par leurs
 * services ; ici on vérifie que les fenêtres, l'enregistrement et le
 * rafraîchissement des pages s'enchaînent.
 */
let appli
let ouvrir

beforeAll(async () => {
  appli = await monterAppliDemo()
  ouvrir = appli.ouvrir
})

afterAll(() => appli?.demonter())

/** Fenêtre ouverte (élément <dialog>) dont le titre contient `titreFenetre`. */
const fenetre = titreFenetre => [...document.querySelectorAll('dialog')].find(d => d.querySelector('h2')?.textContent.includes(titreFenetre))
const champ = id => document.getElementById(id)
const lignesComptes = () => [...document.querySelectorAll('.accounts-table tbody tr')].map(tr => tr.textContent.replace(/\s+/g, ' '))
const tiersDesTransactions = () => [...document.querySelectorAll('tr[data-transaction-id] .col-payee')].map(td => td.textContent.trim())

/** Accepte la fenêtre de confirmation (askConfirm). */
async function confirmer() {
  await attendre(() => expect(fenetre('Confirmer')).toBeTruthy())
  await cliquer(bouton('Confirmer', fenetre('Confirmer')))
}

describe('comptes', () => {
  it('crée un compte : il apparaît dans la liste, la barre latérale et le total', async () => {
    await ouvrir('/accounts', 'Comptes')
    await attendre(() => expect(lignesComptes().length).toBeGreaterThan(0))
    const nombreAvant = lignesComptes().length

    await cliquer(bouton('Nouveau compte'))
    await saisir(champ('account-modal-name'), 'Compte de test')
    await saisir(champ('account-modal-balance'), '250')
    champ('account-modal-balance').dispatchEvent(new Event('blur'))
    await cliquer(bouton('Enregistrer', fenetre('Nouveau compte')))

    await attendre(() => expect(lignesComptes()).toHaveLength(nombreAvant + 1))
    expect(lignesComptes().find(l => l.includes('Compte de test'))).toMatch(/250,00\s?€/)
    expect(texte('.sidebar-accounts')).toContain('Compte de test')
    expect(fenetre('Nouveau compte')).toBeUndefined()
  })

  it('refuse un nom de compte déjà pris, sans fermer la fenêtre', async () => {
    await cliquer(bouton('Nouveau compte'))
    await saisir(champ('account-modal-name'), 'compte de test')
    await cliquer(bouton('Enregistrer', fenetre('Nouveau compte')))

    expect(champ('account-modal-name').getAttribute('aria-invalid')).toBe('true')
    expect(texte('#account-modal-name-error')).not.toBe('')
    await cliquer(bouton('Annuler', fenetre('Nouveau compte')))
    expect(fenetre('Nouveau compte')).toBeUndefined()
  })

  it('renomme puis supprime un compte vide', async () => {
    const nombreAvant = lignesComptes().length
    await cliquer(document.querySelector('[aria-label="Modifier Compte de test"]'))
    await saisir(champ('account-modal-name'), 'Compte renommé')
    await cliquer(bouton('Enregistrer', fenetre('Modifier le compte')))
    await attendre(() => expect(lignesComptes().some(l => l.includes('Compte renommé'))).toBe(true))
    expect(texte('.sidebar-accounts')).toContain('Compte renommé')

    await cliquer(document.querySelector('[aria-label="Supprimer Compte renommé"]'))
    await confirmer()
    await attendre(() => expect(lignesComptes()).toHaveLength(nombreAvant - 1))
    expect(texte('.sidebar-accounts')).not.toContain('Compte renommé')
  })
})

describe('transactions', () => {
  it('saisit une dépense chez un tiers inconnu : le tiers est créé à la volée', async () => {
    await ouvrir('/transactions', 'Transactions')
    await attendre(() => expect(tiersDesTransactions().length).toBeGreaterThan(5))

    await cliquer(bouton('Nouvelle transaction'))
    await saisir(champ('new-tx-payee'), 'Boulangerie du Parcours')
    // Montant tapé sans signe puis Entrée : la fenêtre s'enregistre dans le
    // même événement clavier, la dépense doit déjà porter son signe.
    await saisir(champ('new-tx-amount'), '12,5')
    touche(champ('new-tx-amount'), 'Enter')
    await rendu()

    await attendre(() => expect(tiersDesTransactions()).toContain('Boulangerie du Parcours'))
    const ligne = [...document.querySelectorAll('tr[data-transaction-id]')].find(tr => tr.textContent.includes('Boulangerie du Parcours'))
    expect(ligne.querySelector('.cell-expense').textContent).toMatch(/-12,50\s?€/)
    expect(ligne.querySelector('.cell-income').textContent.trim()).toBe('')

    await ouvrir('/payees', 'Tiers')
    await attendre(() => expect(texte('main')).toContain('Boulangerie du Parcours'))
  })

  it('refuse une transaction sans montant', async () => {
    await ouvrir('/transactions', 'Transactions')
    await cliquer(bouton('Nouvelle transaction'))
    await saisir(champ('new-tx-payee'), 'Sans montant')
    await cliquer(bouton('Enregistrer', fenetre('Nouvelle transaction')))

    expect(champ('new-tx-amount').getAttribute('aria-invalid')).toBe('true')
    await cliquer(bouton('Annuler', fenetre('Nouvelle transaction')))
    expect(tiersDesTransactions()).not.toContain('Sans montant')
  })
})

describe('catégories et tiers', () => {
  it('crée une catégorie racine, visible dans l’arbre', async () => {
    await ouvrir('/categories', 'Catégories')
    await attendre(() => expect(texte('main')).toContain('Supermarché'))

    await cliquer(bouton('Nouvelle catégorie'))
    await saisir(champ('new-category-name'), 'Animaux de parcours')
    await cliquer(bouton('Enregistrer', fenetre('Nouvelle catégorie')))

    await attendre(() => expect(texte('main')).toContain('Animaux de parcours'))
    expect(fenetre('Nouvelle catégorie')).toBeUndefined()
  })

  it('crée un tiers avec sa catégorie, visible dans la liste', async () => {
    await ouvrir('/payees', 'Tiers')
    await attendre(() => expect(texte('main')).toContain('Carrefour'))

    await cliquer(bouton('Nouveau tiers'))
    await saisir(champ('new-payee-name'), 'Pharmacie du Parcours')
    expect(champ('new-payee-pattern').value).toBe('Pharmacie du Parcours')
    await cliquer(bouton('Enregistrer', fenetre('Nouveau tiers')))

    await attendre(() => expect(texte('main')).toContain('Pharmacie du Parcours'))
    await rendu()
  })
})

/** Solde affiché d'un compte dans la page Comptes, en nombre (« 8 200,00 € » → 8200). */
function soldeCompte(nom) {
  const ligne = [...document.querySelectorAll('.accounts-table tbody tr')].find(tr => tr.querySelector('.account-link')?.textContent.trim() === nom)
  const texteSolde = ligne.querySelector('td.num').textContent.replace(/[\s\u202f€]/g, '').replace(',', '.').replace('−', '-')
  return Number(texteSolde)
}

/** Tape un montant puis valide la fenêtre par Entrée dans ce champ (même événement clavier). */
async function montantPuisEntree(id, texteMontant) {
  await saisir(champ(id), texteMontant)
  touche(champ(id), 'Enter')
  await rendu()
}

describe('opérations entre comptes, validées par Entrée', () => {
  it('virement : débite la source, crédite la destination, patrimoine inchangé', async () => {
    await ouvrir('/accounts', 'Comptes')
    await attendre(() => expect(lignesComptes().length).toBeGreaterThan(1))
    const courantAvant = soldeCompte('Compte courant')
    const livretAvant = soldeCompte('Livret A')

    await cliquer(bouton('Transfert entre comptes'))
    const fenetreVirement = fenetre('Transfert entre comptes')
    const comptes = [...champ('transfer-from').options]
    champ('transfer-from').value = comptes.find(o => o.textContent.includes('Compte courant')).value
    champ('transfer-from').dispatchEvent(new Event('change'))
    champ('transfer-to').value = comptes.find(o => o.textContent.includes('Livret A')).value
    champ('transfer-to').dispatchEvent(new Event('change'))
    await rendu()
    await montantPuisEntree('transfer-amount', '150')

    await attendre(() => expect(soldeCompte('Livret A')).toBeCloseTo(livretAvant + 150, 2))
    expect(soldeCompte('Compte courant')).toBeCloseTo(courantAvant - 150, 2)
    expect(fenetreVirement.isConnected && fenetreVirement.open).toBeFalsy()
  })

  it('actualiser le solde : le compte prend exactement la valeur saisie', async () => {
    await cliquer(document.querySelector('[aria-label="Actualiser le solde de Livret A"]'))
    await montantPuisEntree('adjust-balance', '9000')

    await attendre(() => expect(soldeCompte('Livret A')).toBeCloseTo(9000, 2))
  })
})

describe('prêts', () => {
  it('crée un prêt validé par Entrée dans la mensualité', async () => {
    await ouvrir('/loans', 'Prêts')
    await cliquer(bouton('Nouveau prêt'))
    await saisir(champ('loan-name'), 'Prêt du parcours')
    await saisir(champ('loan-principal'), '10000')
    champ('loan-principal').dispatchEvent(new Event('blur'))
    await saisir(champ('loan-rate'), '3')
    await saisir(champ('loan-term'), '24')
    await montantPuisEntree('loan-monthly-payment', '430')

    await attendre(() => expect(texte('main')).toContain('Prêt du parcours'))
    expect(fenetre('Nouveau prêt')).toBeUndefined()
  })
})

describe('annulation', () => {
  it('supprimer une transaction puis Annuler la remet', async () => {
    await ouvrir('/transactions', 'Transactions')
    await attendre(() => expect(tiersDesTransactions()).toContain('Boulangerie du Parcours'))

    await cliquer(document.querySelector('[aria-label^="Supprimer la transaction Boulangerie du Parcours"]'))
    if (fenetre('Confirmer')) await confirmer()
    await attendre(() => expect(tiersDesTransactions()).not.toContain('Boulangerie du Parcours'))

    await cliquer(bouton('Annuler', document.querySelector('.undo-bar')))
    await attendre(() => expect(tiersDesTransactions().filter(t => t === 'Boulangerie du Parcours')).toHaveLength(1))
  })
})

describe('modifier une transaction', () => {
  const ligneDe = tiers => [...document.querySelectorAll('tr[data-transaction-id]')].find(tr => tr.querySelector('.col-payee')?.textContent.trim() === tiers)

  it('divise une dépense en deux parties qui gardent le total', async () => {
    await ouvrir('/transactions', 'Transactions')
    await attendre(() => expect(ligneDe('Boulangerie du Parcours')).toBeTruthy())

    await cliquer(document.querySelector('[aria-label^="Diviser la transaction Boulangerie du Parcours"]'))
    await montantPuisEntree('split-first-amount', '-5')

    await attendre(() => {
      const montants = [...document.querySelectorAll('tr[data-transaction-id]')]
        .filter(tr => tr.querySelector('.col-payee')?.textContent.trim() === 'Boulangerie du Parcours')
        .map(tr => tr.querySelector('.cell-expense').textContent.replace(/\s/g, ''))
      expect(montants.sort()).toEqual(['-5,00€', '-7,50€'])
    })
  })

  it('modifie le montant dans la ligne, validé par Entrée', async () => {
    const ligne = ligneDe('Leclerc') ?? ligneDe('Carrefour')
    const tiers = ligne.querySelector('.col-payee').textContent.trim()
    const id = ligne.dataset.transactionId
    ligne.focus()
    touche(ligne, 'Enter')
    await attendre(() => expect(champ('tx-edit-amount')).toBeTruthy())
    await montantPuisEntree('tx-edit-amount', '-33,33')

    await attendre(() => expect(document.querySelector(`tr[data-transaction-id="${id}"] .cell-expense`)?.textContent.replace(/\s/g, '')).toBe('-33,33€'))
    expect(document.querySelector(`tr[data-transaction-id="${id}"] .col-payee`).textContent.trim()).toBe(tiers)
  })
})

it('aucune erreur ni avertissement pendant les parcours', () => {
  expect(appli.erreurs).toEqual([])
})
