import { computed, shallowReactive } from 'vue'
import { getFocusableElements, trapTabKey } from '../services/focusTrap'

/**
 * Directive v-dialog, à poser sur l'élément <dialog> qui sert de voile plein
 * écran (classe .modal-overlay, .feedback-overlay ou .palette-overlay), la
 * fenêtre visible (.modal…) étant à l'intérieur :
 *   <dialog v-dialog="fermer" class="modal-overlay" @click.self="fermer">
 *     <div class="modal">…</div>
 *   </dialog>
 * Le <dialog> est ouvert par showModal() : il passe au-dessus de tout (couche
 * supérieure du navigateur) et rend le reste de la page inerte (ni clic, ni
 * focus, ni lecteur d'écran). La directive ajoute :
 * - focus placé dans la fenêtre à l'ouverture (premier champ de saisie, sinon
 *   premier élément focusable, ou un élément [autofocus]) ;
 * - Tab / Maj+Tab bouclent à l'intérieur de la fenêtre ;
 * - Échap ferme la fenêtre (appel de la fonction passée en valeur) : la
 *   fermeture native du navigateur est interceptée pour que Vue reste maître
 *   de l'affichage (v-if) ;
 * - focus rendu à l'élément qui l'avait avant l'ouverture ;
 * - titre (premier h2) relié à la fenêtre par aria-labelledby.
 *
 * Une liste déroulante qui traite Échap à l'intérieur de la fenêtre doit
 * appeler preventDefault() en plus de stopPropagation() : sinon le navigateur
 * ferme aussi la fenêtre (événement cancel).
 */

let titleCounter = 0

/**
 * Fenêtres ouvertes, la plus récente en dernier. Les éléments qui doivent
 * rester utilisables pendant qu'une fenêtre est ouverte (notifications, barre
 * « Annuler ») y sont déplacés (Teleport vers topDialog) : hors d'elle, ils
 * seraient inertes, sous le voile.
 */
const openDialogs = shallowReactive([])
export const topDialog = computed(() => openDialogs.at(-1) ?? null)

function initialFocusTarget(el) {
  const explicit = el.querySelector('[autofocus]')
  if (explicit) return explicit
  const focusable = getFocusableElements(el)
  return focusable.find(node => node.matches('input, select, textarea')) || focusable[0] || null
}

/** Champs où Entrée vaut validation : saisie sur une ligne (ni case à cocher, ni bouton, ni liste). */
const ENTER_SUBMITS_FROM = 'input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=reset], [type=file])'

/**
 * Bouton à déclencher pour une touche Entrée reçue par la fenêtre, ou null.
 * Sans <form> dans les fenêtres, Entrée n'enregistrait rien : il fallait
 * aller cliquer sur « Enregistrer » après chaque saisie au clavier.
 *
 * Seulement depuis un champ de saisie d'une ligne, sans touche de modification
 * ni composition en cours (accents par touche morte, IME), et si aucun
 * composant ne l'a déjà traitée : une autocomplétion consomme Entrée pour
 * choisir une option (preventDefault). Bouton désactivé (enregistrement en
 * cours, formulaire incomplet) : rien. Le bouton est cherché dans la fenêtre
 * du champ elle-même, jamais dans une fenêtre qui la contient.
 */
export function dialogSubmitButton(event, dialogEl) {
  if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing) return null
  if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return null
  if (!event.target?.matches?.(ENTER_SUBMITS_FROM)) return null
  // Champ d'une fenêtre ouverte par-dessus, à l'intérieur de celle-ci : pas notre bouton.
  if (event.target.closest('dialog') !== dialogEl) return null
  const button = [...dialogEl.querySelectorAll('[data-dialog-submit]')].find(b => b.closest('dialog') === dialogEl)
  return button && !button.disabled ? button : null
}

function labelWithHeading(el) {
  if (el.hasAttribute('aria-labelledby') || el.hasAttribute('aria-label')) return
  const heading = el.querySelector('h2')
  if (!heading) return
  if (!heading.id) heading.id = `dialog-title-${++titleCounter}`
  el.setAttribute('aria-labelledby', heading.id)
}

export const vDialog = {
  mounted(el, binding) {
    const state = {
      previouslyFocused: document.activeElement,
      close: binding.value,
      unmounted: false,
      requestClose() {
        if (!state.unmounted) state.close?.()
      },
      onKeydown(event) {
        // Échap : la fermeture passe par l'événement cancel ; on évite seulement
        // que la touche atteigne les raccourcis de la page (désélection…).
        if (event.key === 'Escape') {
          event.stopPropagation()
          return
        }
        const submitButton = dialogSubmitButton(event, el)
        if (submitButton) {
          event.preventDefault()
          submitButton.click()
          return
        }
        trapTabKey(event, el)
      },
      onCancel(event) {
        event.preventDefault()
        state.requestClose()
      },
      // Fermeture par le navigateur sans cancel annulable (Chromium l'impose
      // après plusieurs Échap annulés) : Vue doit retirer la fenêtre.
      onClose: () => state.requestClose()
    }
    el._vDialog = state
    labelWithHeading(el)
    el.addEventListener('keydown', state.onKeydown)
    el.addEventListener('cancel', state.onCancel)
    el.addEventListener('close', state.onClose)

    // Un composant enfant a pu placer le focus lui-même (onMounted) :
    // showModal() le déplacerait, on le lui rend.
    const alreadyFocused = el.contains(document.activeElement) ? document.activeElement : null
    if (typeof el.showModal === 'function' && !el.open) el.showModal()
    openDialogs.push(el)
    ;(alreadyFocused || initialFocusTarget(el))?.focus()
  },

  updated(el, binding) {
    el._vDialog.close = binding.value
  },

  // Dès que Vue retire la fenêtre (avant son animation de sortie) : fermeture
  // du <dialog>, qui rend la page de nouveau active, puis retour du focus. Le
  // voile reste affiché le temps de l'animation (display fixé par sa classe,
  // voir base.css) comme un élément fixe ordinaire.
  beforeUnmount(el) {
    const state = el._vDialog
    state.unmounted = true
    el.removeEventListener('keydown', state.onKeydown)
    el.removeEventListener('cancel', state.onCancel)
    el.removeEventListener('close', state.onClose)
    const index = openDialogs.indexOf(el)
    if (index !== -1) openDialogs.splice(index, 1)
    if (el.open && typeof el.close === 'function') el.close()
    const previous = state.previouslyFocused
    if (previous?.isConnected && typeof previous.focus === 'function') previous.focus({ preventScroll: true })
  }
}
