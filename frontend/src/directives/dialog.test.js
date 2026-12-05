import { describe, expect, it } from 'vitest'
import { dialogSubmitButton } from './dialog'

/**
 * Faux DOM minimal (pas de jsdom dans le projet) : une fenêtre, son bouton
 * « Enregistrer » et un champ, chacun rattaché à la fenêtre qui le contient.
 */
function fakeDialog({ disabled = false, withButton = true } = {}) {
  const dialog = {}
  const button = { disabled, closest: () => dialog }
  dialog.querySelectorAll = selector => (selector === '[data-dialog-submit]' && withButton ? [button] : [])
  return { dialog, button }
}

function field(dialog, type = 'text') {
  return {
    matches: selector => selector.startsWith('input') && !['checkbox', 'radio', 'button', 'submit', 'reset', 'file'].includes(type),
    closest: () => dialog
  }
}

const enter = (target, extra = {}) => ({ key: 'Enter', target, defaultPrevented: false, isComposing: false, ...extra })

describe('dialogSubmitButton (Entrée dans une fenêtre)', () => {
  it('renvoie le bouton « Enregistrer » pour Entrée dans un champ de saisie', () => {
    const { dialog, button } = fakeDialog()
    expect(dialogSubmitButton(enter(field(dialog)), dialog)).toBe(button)
  })

  it('ignore les autres touches, les combinaisons et la composition en cours', () => {
    const { dialog } = fakeDialog()
    const input = field(dialog)
    expect(dialogSubmitButton({ ...enter(input), key: 'a' }, dialog)).toBeNull()
    expect(dialogSubmitButton(enter(input, { shiftKey: true }), dialog)).toBeNull()
    expect(dialogSubmitButton(enter(input, { ctrlKey: true }), dialog)).toBeNull()
    expect(dialogSubmitButton(enter(input, { isComposing: true }), dialog)).toBeNull()
  })

  it('laisse Entrée à un composant qui l’a déjà traitée (choix dans une autocomplétion)', () => {
    const { dialog } = fakeDialog()
    expect(dialogSubmitButton(enter(field(dialog), { defaultPrevented: true }), dialog)).toBeNull()
  })

  it('ne valide pas depuis une case à cocher, un bouton ou un élément qui n’est pas un champ', () => {
    const { dialog } = fakeDialog()
    expect(dialogSubmitButton(enter(field(dialog, 'checkbox')), dialog)).toBeNull()
    expect(dialogSubmitButton(enter(field(dialog, 'button')), dialog)).toBeNull()
    expect(dialogSubmitButton(enter({ matches: () => false, closest: () => dialog }), dialog)).toBeNull()
  })

  it('rien si le bouton est désactivé ou absent', () => {
    const disabled = fakeDialog({ disabled: true })
    expect(dialogSubmitButton(enter(field(disabled.dialog)), disabled.dialog)).toBeNull()
    const without = fakeDialog({ withButton: false })
    expect(dialogSubmitButton(enter(field(without.dialog)), without.dialog)).toBeNull()
  })

  it('ignore un champ d’une autre fenêtre (fenêtre imbriquée)', () => {
    const { dialog } = fakeDialog()
    const inner = {}
    expect(dialogSubmitButton(enter(field(inner)), dialog)).toBeNull()
  })
})
