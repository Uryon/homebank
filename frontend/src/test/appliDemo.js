/**
 * Application entière (menu, routeur, directives) servie par le faux serveur
 * de la démo web sur ses données fictives (demo-web/donnees-demo.json), pour
 * les tests de pages et de parcours (fichiers en environnement happy-dom).
 * Chaque fichier de test a ses propres modules : les modifications d'un
 * fichier ne se voient pas dans un autre.
 */
import { expect, vi } from 'vitest'
import DONNEES from '../../demo-web/donnees-demo.json?raw'
import { rendu } from './dom'

/** Attend qu'une condition sur le DOM soit vraie (chargement des données, page à la demande, réponse du faux serveur). */
export const attendre = verification => vi.waitFor(verification, { timeout: 4000, interval: 20 })

/** Titre de la page affichée. */
export const titre = () => document.querySelector('main h1')?.textContent.trim()

/** Texte d'un élément, espaces normalisés ('' s'il est absent). */
export const texte = selecteur => document.querySelector(selecteur)?.textContent.replace(/\s+/g, ' ') ?? ''

/**
 * Monte l'application en mode demo-web. Les erreurs et avertissements de la
 * console sont collectés dans `erreurs` (sauf l'échec attendu de Chart.js :
 * pas de canvas dans le DOM simulé). `donnees` : texte JSON au format de
 * donnees-demo.json, pour partir d'autres données (une base vide…). Appeler
 * `demonter` en fin de fichier.
 */
export async function monterAppliDemo({ donnees = DONNEES } = {}) {
  const erreurs = []
  vi.stubEnv('MODE', 'demo-web')
  vi.stubGlobal('fetch', vi.fn(async () => new Response(donnees, { status: 200 })))
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    if (!String(args[0]).includes('Failed to create chart')) erreurs.push(args.join(' '))
  })
  vi.spyOn(console, 'warn').mockImplementation((...args) => erreurs.push(args.join(' ')))

  const { createApp } = await import('vue')
  const { default: App } = await import('../App.vue')
  const router = (await import('../router')).default
  const { vDialog } = await import('../directives/dialog')
  const { vGridNav } = await import('../directives/gridNav')
  const { vRowNav } = await import('../directives/rowNav')
  const hote = document.createElement('div')
  document.body.append(hote)
  const app = createApp(App).use(router).directive('dialog', vDialog).directive('grid-nav', vGridNav).directive('row-nav', vRowNav)
  await router.push('/')
  app.mount(hote)

  /** Ouvre une page comme depuis le menu, puis attend son titre. */
  async function ouvrir(chemin, titreAttendu) {
    await router.push(chemin)
    await attendre(() => expect(titre()).toBe(titreAttendu))
    await rendu()
  }

  function demonter() {
    app.unmount()
    hote.remove()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  }

  return { router, erreurs, ouvrir, demonter }
}
