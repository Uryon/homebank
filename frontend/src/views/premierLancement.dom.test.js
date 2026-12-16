// @vitest-environment happy-dom
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { attendre, monterAppliDemo, texte, titre } from '../test/appliDemo'
import { bouton, cliquer, saisir } from '../test/dom'

/**
 * Premier lancement, sur une base vide : le parcours d'un nouvel
 * utilisateur, guidé par la carte « Bien démarrer » et les pages vides.
 */
const BASE_VIDE = JSON.stringify({
  dateEnregistrement: '2026-12-01',
  accounts: [], categories: [], payees: [], transactions: [], loans: [],
  duplicates: [], periodicSuggestions: [], computedLabelCleanup: []
})

let appli

beforeAll(async () => {
  globalThis.localStorage?.clear()
  appli = await monterAppliDemo({ donnees: BASE_VIDE })
})

afterAll(() => appli?.demonter())

const etapes = () => [...document.querySelectorAll('.getting-started-step')].map(li => li.textContent.replace(/\s+/g, ' ').trim())
const lienDeLaCarte = libelle => [...document.querySelectorAll('.getting-started-link')].find(a => a.textContent.includes(libelle))
/** Noms des catégories affichées (lignes de l'arbre, sans les textes d'aide). */
const categoriesAffichees = () => [...document.querySelectorAll('main .cat-row-name')].map(el => el.textContent.trim()).join(' | ')

describe('premier lancement', () => {
  it('le tableau de bord affiche les étapes, et un message à la place des graphiques vides', async () => {
    await attendre(() => expect(titre()).toBe('Tableau de bord'))
    await attendre(() => expect(document.querySelector('.getting-started')).not.toBeNull())
    expect(texte('.getting-started-progress')).toBe('0 sur 4 étapes faites')
    expect(etapes()[0]).toContain('Créer votre premier compte (à faire)')
    expect(texte('main')).toContain('apparaîtront ici dès vos premières opérations')
    expect(document.querySelector('.forecast-card')).toBeNull()
  })

  it('« Nouveau compte » ouvre la création ; le compte créé coche la première étape', async () => {
    lienDeLaCarte('Nouveau compte').click()
    await attendre(() => expect(titre()).toBe('Comptes'))
    await attendre(() => expect(document.querySelector('dialog h2')?.textContent).toBe('Nouveau compte'))
    await saisir(document.getElementById('account-modal-name'), 'Compte courant')
    await cliquer(bouton('Enregistrer', document.querySelector('dialog')))
    await attendre(() => expect(texte('.accounts-table')).toContain('Compte courant'))

    await appli.ouvrir('/', 'Tableau de bord')
    await attendre(() => expect(texte('.getting-started-progress')).toBe('1 sur 4 étapes faites'))
  })

  it('« Créer les catégories courantes » les crée d’un clic, et « Annuler » les retire', async () => {
    lienDeLaCarte('Créer les catégories courantes').click()
    await attendre(() => expect(titre()).toBe('Catégories'))
    await attendre(() => expect(categoriesAffichees()).toContain('Alimentation'))
    expect(categoriesAffichees()).toContain('Supermarché')
    expect(categoriesAffichees()).toContain('Salaire')

    await cliquer(bouton('Annuler', document.querySelector('.undo-bar')))
    await attendre(() => expect(categoriesAffichees()).not.toContain('Alimentation'))

    // Page vide : le même bouton les recrée.
    await cliquer(bouton('Créer les catégories courantes'))
    await attendre(() => expect(categoriesAffichees()).toContain('Alimentation'))
  })

  it('page Transactions vide : propose d’importer un relevé ou de saisir une opération', async () => {
    await appli.ouvrir('/transactions', 'Transactions')
    await attendre(() => expect(texte('main .empty-state')).toContain('Aucune opération pour l\'instant'))
    const actions = [...document.querySelectorAll('main .empty-state-actions a, main .empty-state-actions button')].map(el => el.textContent.trim())
    expect(actions).toEqual(['Importer un relevé', 'Nouvelle transaction'])
  })

  it('le tableau de bord compte deux étapes faites', async () => {
    await appli.ouvrir('/', 'Tableau de bord')
    await attendre(() => expect(texte('.getting-started-progress')).toBe('2 sur 4 étapes faites'))
  })

  it('« Masquer » retire la carte, et elle ne revient pas', async () => {
    await cliquer([...document.querySelectorAll('.getting-started button')].find(b => b.textContent.includes('Masquer')))
    expect(document.querySelector('.getting-started')).toBeNull()

    await appli.ouvrir('/accounts', 'Comptes')
    await appli.ouvrir('/', 'Tableau de bord')
    expect(document.querySelector('.getting-started')).toBeNull()
  })

  it('aucune erreur ni avertissement', () => {
    expect(appli.erreurs).toEqual([])
  })
})
