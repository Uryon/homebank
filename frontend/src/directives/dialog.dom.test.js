// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, withDirectives } from 'vue'
import { topDialog, vDialog } from './dialog'
import { monter, touche } from '../test/dom'

/** Fenêtre type : titre, deux champs, une case à cocher et le bouton « Enregistrer ». */
function fenetre(fermer, enregistrer = () => {}) {
  return () => withDirectives(h('dialog', { class: 'modal-overlay' }, [
    h('div', { class: 'modal' }, [
      h('h2', 'Nouveau compte'),
      h('input', { id: 'nom' }),
      h('input', { id: 'solde' }),
      h('input', { id: 'archive', type: 'checkbox' }),
      h('button', { id: 'enregistrer', 'data-dialog-submit': '', onClick: enregistrer }, 'Enregistrer')
    ])
  ]), [[vDialog, fermer]])
}

describe('v-dialog dans un vrai DOM', () => {
  let montage
  afterEach(() => montage?.demonter())

  it('ouvre la fenêtre en modale, nomme son titre et place le focus dans le premier champ', () => {
    montage = monter(fenetre(() => {}))
    const dialog = document.querySelector('dialog')
    expect(dialog.open).toBe(true)
    expect(topDialog.value).toBe(dialog)
    expect(document.activeElement.id).toBe('nom')
    expect(dialog.getAttribute('aria-labelledby')).toBe(document.querySelector('h2').id)
  })

  it('Échap (événement cancel) appelle la fermeture au lieu de laisser le navigateur fermer', () => {
    const fermer = vi.fn()
    montage = monter(fenetre(fermer))
    const annulation = new Event('cancel', { cancelable: true })
    document.querySelector('dialog').dispatchEvent(annulation)
    expect(fermer).toHaveBeenCalledOnce()
    expect(annulation.defaultPrevented).toBe(true)
  })

  it('Échap ne remonte pas aux raccourcis de la page', () => {
    const raccourci = vi.fn()
    document.addEventListener('keydown', raccourci)
    montage = monter(fenetre(() => {}))
    touche(document.getElementById('nom'), 'Escape')
    document.removeEventListener('keydown', raccourci)
    expect(raccourci).not.toHaveBeenCalled()
  })

  it('Entrée dans un champ déclenche « Enregistrer », pas depuis une case à cocher', () => {
    const enregistrer = vi.fn()
    montage = monter(fenetre(() => {}, enregistrer))
    expect(touche(document.getElementById('solde'), 'Enter').defaultPrevented).toBe(true)
    expect(enregistrer).toHaveBeenCalledOnce()
    touche(document.getElementById('archive'), 'Enter')
    expect(enregistrer).toHaveBeenCalledOnce()
  })

  it('Tab boucle à l’intérieur de la fenêtre', () => {
    montage = monter(fenetre(() => {}))
    document.getElementById('enregistrer').focus()
    expect(touche(document.getElementById('enregistrer'), 'Tab').defaultPrevented).toBe(true)
    expect(document.activeElement.id).toBe('nom')
    touche(document.getElementById('nom'), 'Tab', { shiftKey: true })
    expect(document.activeElement.id).toBe('enregistrer')
  })

  it('à la fermeture, rend le focus à l’élément qui l’avait avant', () => {
    const declencheur = document.createElement('button')
    document.body.append(declencheur)
    declencheur.focus()
    const ouverture = monter(fenetre(() => {}))
    const dialog = document.querySelector('dialog')
    ouverture.demonter()
    expect(dialog.open).toBe(false)
    expect(topDialog.value).toBeNull()
    expect(document.activeElement).toBe(declencheur)
    declencheur.remove()
  })
})
