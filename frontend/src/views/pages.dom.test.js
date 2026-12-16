// @vitest-environment happy-dom
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { attendre, monterAppliDemo, texte, titre } from '../test/appliDemo'

/**
 * Parcours de toutes les pages de l'application entière (menu, routeur,
 * directives), servie par le faux serveur de la démo web sur ses données
 * fictives (demo-web/donnees-demo.json) : chaque page doit s'afficher avec
 * son contenu, sans erreur ni avertissement de Vue.
 */
let appli
let ouvrir

beforeAll(async () => {
  appli = await monterAppliDemo()
  ouvrir = appli.ouvrir
})

afterAll(() => appli?.demonter())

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

  it('comment ça marche : le parcours, le vocabulaire, des liens vers les pages', async () => {
    await ouvrir('/guide', 'Comment ça marche')
    expect(texte('main')).toContain('Rapprochement')
    expect(texte('main')).toContain('Motif de reconnaissance')
    const liens = [...document.querySelectorAll('main .guide-link')].map(a => a.getAttribute('href'))
    expect(liens).toContain('/import')
    expect(liens).toContain('/accounts')
  })

  it('tableau de bord sur des données complètes : pas de carte « Bien démarrer »', async () => {
    await ouvrir('/', 'Tableau de bord')
    expect(document.querySelector('.getting-started')).toBeNull()
  })

  it('bandeau de la démo : « Rapprocher un compte » ouvre le rapprochement', async () => {
    const lien = [...document.querySelectorAll('.demo-web-try')].find(a => a.textContent.includes('Rapprocher'))
    lien.click()
    await attendre(() => expect(document.querySelector('dialog h2')?.textContent).toContain('Rapprocher « Compte courant »'))
    document.querySelector('dialog').querySelector('button.secondary').click()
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
    expect(appli.erreurs).toEqual([])
  })
})
