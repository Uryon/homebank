// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { h, withDirectives } from 'vue'
import { vRowNav } from './rowNav'
import { monter, touche } from '../test/dom'

/** Liste de quatre lignes focusables (la troisième en édition, non focusable), avec un champ dans la première. */
function liste() {
  return () => withDirectives(h('div', [0, 1, 2, 3].map(i => h('div', {
    class: 'ligne', id: `l${i}`, tabindex: i === 2 ? -1 : 0
  }, i === 0 ? [h('input', { id: 'champ' })] : `Ligne ${i}`))), [[vRowNav, '.ligne']])
}

const ligne = id => document.getElementById(id)

describe('v-row-nav dans un vrai DOM', () => {
  let montage
  afterEach(() => montage?.demonter())

  it('↑ et ↓ passent d’une ligne à l’autre en sautant celles en édition', () => {
    montage = monter(liste())
    ligne('l0').focus()
    touche(ligne('l0'), 'ArrowDown')
    expect(document.activeElement.id).toBe('l1')
    touche(ligne('l1'), 'ArrowDown')
    expect(document.activeElement.id).toBe('l3')
    touche(ligne('l3'), 'ArrowUp')
    expect(document.activeElement.id).toBe('l1')
  })

  it('Début et Fin vont à la première et à la dernière ligne', () => {
    montage = monter(liste())
    ligne('l1').focus()
    touche(ligne('l1'), 'End')
    expect(document.activeElement.id).toBe('l3')
    touche(ligne('l3'), 'Home')
    expect(document.activeElement.id).toBe('l0')
  })

  it('laisse les flèches aux champs de saisie et aux raccourcis avec modificateur', () => {
    montage = monter(liste())
    const champ = document.getElementById('champ')
    champ.focus()
    expect(touche(champ, 'ArrowDown').defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(champ)
    ligne('l1').focus()
    expect(touche(ligne('l1'), 'ArrowDown', { shiftKey: true }).defaultPrevented).toBe(false)
    expect(document.activeElement.id).toBe('l1')
  })
})
