/**
 * Outils des tests qui montent de vrais composants dans un DOM simulé
 * (fichiers marqués `// @vitest-environment happy-dom`).
 */
import { createApp } from 'vue'

/**
 * Monte un composant (ou une fonction de rendu) dans document.body.
 * Renvoie l'élément racine, l'application et une fonction de démontage.
 */
export function monter(composant, props = {}) {
  const hote = document.createElement('div')
  document.body.append(hote)
  const app = createApp(typeof composant === 'function' ? { render: composant } : composant, props)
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
