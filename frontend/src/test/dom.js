/**
 * Outils des tests qui montent de vrais composants dans un DOM simulé
 * (fichiers marqués `// @vitest-environment happy-dom`).
 */
import { createApp, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { vDialog } from '../directives/dialog'
import { vGridNav } from '../directives/gridNav'
import { vRowNav } from '../directives/rowNav'

/**
 * Monte un composant (ou une fonction de rendu) dans document.body.
 * Renvoie l'élément racine, l'application et une fonction de démontage.
 */
export function monter(composant, props = {}, configurer = () => {}) {
  const hote = document.createElement('div')
  document.body.append(hote)
  const app = createApp(typeof composant === 'function' ? { render: composant } : composant, props)
  configurer(app)
  app.mount(hote)
  return {
    hote,
    app,
    demonter() {
      app.unmount()
      hote.remove()
    }
  }
}

/** Envoie une touche (keydown, propagé et annulable) ; renvoie l'événement pour lire defaultPrevented. */
export function touche(cible, key, options = {}) {
  const evenement = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
  cible.dispatchEvent(evenement)
  return evenement
}

/** Laisse Vue appliquer les mises à jour en attente (rendu, watchers). */
export const rendu = () => new Promise(resolve => setTimeout(resolve))

/**
 * Monte un composant comme dans l'application (voir main.js) : directives
 * v-dialog, v-grid-nav, v-row-nav et un routeur en mémoire, pour les
 * composants qui contiennent des RouterLink ou lisent la route. Le routeur
 * est renvoyé avec le montage (router.currentRoute après un clic sur un lien).
 */
export async function monterAppli(composant, props = {}, { chemin = '/' } = {}) {
  const pageVide = { render: () => h('div') }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: pageVide }] })
  await router.push(chemin)
  const montage = monter(composant, props, app => {
    app.use(router).directive('dialog', vDialog).directive('grid-nav', vGridNav).directive('row-nav', vRowNav)
  })
  await rendu()
  return { ...montage, router }
}

/** Tape un texte dans un champ, comme au clavier (événement input). */
export async function saisir(champ, texte) {
  champ.focus()
  champ.value = texte
  champ.dispatchEvent(new Event('input'))
  await rendu()
}

/** Clique sur un élément puis laisse Vue appliquer les mises à jour. */
export async function cliquer(element) {
  element.click()
  await rendu()
}

/** Bouton dont le texte contient `texte` (insensible aux espaces autour). */
export function bouton(texte, racine = document) {
  return [...racine.querySelectorAll('button')].find(b => b.textContent.trim().includes(texte))
}
