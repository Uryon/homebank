// @vitest-environment happy-dom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import DONNEES from '../../demo-web/donnees-demo.json?raw'
import { rendu } from '../test/dom'

/**
 * Parcours de toutes les pages de l'application entière (menu, routeur,
 * directives), servie par le faux serveur de la démo web sur ses données
 * fictives (demo-web/donnees-demo.json) : chaque page doit s'afficher avec
 * son contenu, sans erreur ni avertissement de Vue.
 */
let app
let router
let hote
const erreurs = []

/** Attend qu'une condition sur le DOM soit vraie (chargement des données, page à la demande). */
const attendre = verification => vi.waitFor(verification, { timeout: 4000, interval: 20 })
const titre = () => document.querySelector('main h1')?.textContent.trim()
const texte = selecteur => document.querySelector(selecteur)?.textContent.replace(/\s+/g, ' ') ?? ''

beforeAll(async () => {
  vi.stubEnv('MODE', 'demo-web')
  vi.stubGlobal('fetch', vi.fn(async () => new Response(DONNEES, { status: 200 })))
  // Graphiques : pas de canvas dans le DOM simulé, Chart.js renonce sans planter.
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    if (!String(args[0]).includes("Failed to create chart")) erreurs.push(args.join(' '))
  })
  vi.spyOn(console, 'warn').mockImplementation((...args) => erreurs.push(args.join(' ')))

  const { createApp } = await import('vue')
  const { default: App } = await import('../App.vue')
  router = (await import('../router')).default
  const { vDialog } = await import('../directives/dialog')
  const { vGridNav } = await import('../directives/gridNav')
  const { vRowNav } = await import('../directives/rowNav')
  hote = document.createElement('div')
  document.body.append(hote)
  app = createApp(App).use(router).directive('dialog', vDialog).directive('grid-nav', vGridNav).directive('row-nav', vRowNav)
  await router.push('/')
  app.mount(hote)
})

afterAll(() => {
  app?.unmount()
  hote?.remove()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Ouvre une page comme depuis le menu, puis attend son titre. */
async function ouvrir(chemin, titreAttendu) {
  await router.push(chemin)
  await attendre(() => expect(titre()).toBe(titreAttendu))
  await rendu()
}

describe('toutes les pages, sur les données de la démo', () => {
  it('tableau de bord : soldes et analyse mensuelle', async () => {
    await attendre(() => expect(titre()).toBe('Tableau de bord'))
    await attendre(() => expect(document.querySelectorAll('main table tbody tr').length).toBeGreaterThan(3))
    expect(texte('main')).toContain('Alimentation')
  })

  it('comptes : les comptes et le total', async () => {
    await ouvrir('/accounts', 'Comptes')
    await attendre(() => expect(texte('.accounts-table')).toContain('Livret A'))
    expect(texte('.accounts-table tfoot')).toContain('Total')
    expect(document.querySelector('.accounts-table thead').textContent).not.toContain('Devise')
  })

  it('transactions : la liste, et la recherche qui la filtre', async () => {
    await ouvrir('/transactions', 'Transactions')
    await attendre(() => expect(document.querySelectorAll('tr[data-transaction-id]').length).toBeGreaterThan(20))
    const recherche = document.getElementById('tx-search')
    recherche.value = 'Carrefour'
    recherche.dispatchEvent(new Event('input'))
    await attendre(() => {
      const lignes = [...document.querySelectorAll('tr[data-transaction-id] .col-payee')].map(td => td.textContent.trim())
      expect(lignes.length).toBeGreaterThan(0)
      expect(lignes.every(tiers => tiers.includes('Carrefour'))).toBe(true)
    })
  })

  it('transactions filtrées sur un compte : colonne de solde', async () => {
    await ouvrir('/transactions?account=1', 'Transactions')
    await attendre(() => expect(document.querySelectorAll('tr[data-transaction-id] .cell-balance').length).toBeGreaterThan(5))
  })

  it('transactions périodiques et doublons', async () => {
    await ouvrir('/transactions/periodiques', 'Transactions')
    expect(texte('main')).toMatch(/périodique/i)
    await ouvrir('/transactions/doublons', 'Transactions')
    expect(texte('main')).toMatch(/doublon/i)
  })

  it('catégories : l’arbre des catégories', async () => {
    await ouvrir('/categories', 'Catégories')
    await attendre(() => expect(texte('main')).toContain('Supermarché'))
  })

  it('tiers : la liste et leurs catégories', async () => {
    await ouvrir('/payees', 'Tiers')
    await attendre(() => expect(texte('main')).toContain('Carrefour'))
  })

  it('prêts : le prêt et son échéancier', async () => {
    await ouvrir('/loans', 'Prêts')
    await attendre(() => expect(texte('main')).toMatch(/capital restant/i))
  })

  it('import : le formulaire, sans import ni sauvegarde dans la démo', async () => {
    await ouvrir('/import', 'Import CSV/QIF')
    expect(document.querySelector('main input[type="file"]')).not.toBeNull()
  })

  it('adresse inconnue : page introuvable', async () => {
    await ouvrir('/nulle-part', 'Page introuvable')
  })

  it('un clic dans le menu place le focus sur le titre de la nouvelle page (lecteurs d’écran)', async () => {
    const lien = [...document.querySelectorAll('aside a')].find(a => a.textContent.includes('Catégories'))
    lien.focus()
    lien.click()
    await attendre(() => expect(titre()).toBe('Catégories'))
    await attendre(() => expect(document.activeElement).toBe(document.querySelector('main h1')))
  })

  it('aucune erreur ni avertissement pendant le parcours', () => {
    expect(erreurs).toEqual([])
  })
})
