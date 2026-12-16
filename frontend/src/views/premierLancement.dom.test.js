// @vitest-environment happy-dom
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { attendre, monterAppliDemo, texte, titre } from '../test/appliDemo'
import { cliquer } from '../test/dom'

/**
 * Premier lancement, sur une base vide : le tableau de bord propose la carte
 * « Bien démarrer » et ses étapes ; la créer d'un compte coche la première.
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

describe('premier lancement', () => {
  it('le tableau de bord affiche les étapes de démarrage, aucune faite', async () => {
    await attendre(() => expect(titre()).toBe('Tableau de bord'))
    await attendre(() => expect(document.querySelector('.getting-started')).not.toBeNull())
    expect(texte('.getting-started-progress')).toBe('0 sur 3 étapes faites')
    expect(etapes()[0]).toContain('Créer votre premier compte (à faire)')
  })

  it('« Nouveau compte » ouvre la fenêtre de création sur la page Comptes', async () => {
    const lien = [...document.querySelectorAll('.getting-started-link')].find(a => a.textContent.includes('Nouveau compte'))
    lien.click()
    await attendre(() => expect(titre()).toBe('Comptes'))
    await attendre(() => expect(document.querySelector('dialog h2')?.textContent).toBe('Nouveau compte'))
    await cliquer(document.querySelector('dialog button.secondary'))
  })

  it('« Masquer » retire la carte, et elle ne revient pas', async () => {
    await appli.ouvrir('/', 'Tableau de bord')
    await attendre(() => expect(document.querySelector('.getting-started')).not.toBeNull())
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
