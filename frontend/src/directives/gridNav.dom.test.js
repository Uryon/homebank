// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, ref, withDirectives } from 'vue'
import { vGridNav } from './gridNav'
import { monter, rendu, touche } from '../test/dom'

/** Tableau de `lignes` lignes : un libellé puis trois montants (td.num), chacun avec ses écouteurs. */
function tableau(lignes, ecouteurs = {}) {
  return () => withDirectives(h('table', [
    h('tbody', Array.from({ length: lignes.value }, (_, l) => h('tr', [
      h('th', `Ligne ${l}`),
      ...[0, 1, 2].map(c => h('td', { class: 'num', id: `c${l}${c}`, ...ecouteurs }, `${l}${c}`))
    ])))
  ]), [[vGridNav]])
}

const cellule = id => document.getElementById(id)

describe('v-grid-nav dans un vrai DOM', () => {
  let montage
  afterEach(() => montage?.demonter())

  it('un seul arrêt Tab pour tout le tableau', () => {
    montage = monter(tableau(ref(2)))
    const arrets = [...document.querySelectorAll('td.num')].filter(td => td.tabIndex === 0)
    expect(arrets.map(td => td.id)).toEqual(['c00'])
  })

  it('les flèches, Début et Fin déplacent le focus de cellule en cellule', () => {
    montage = monter(tableau(ref(2)))
    cellule('c00').focus()
    touche(cellule('c00'), 'ArrowRight')
    expect(document.activeElement.id).toBe('c01')
    touche(cellule('c01'), 'ArrowDown')
    expect(document.activeElement.id).toBe('c11')
    touche(cellule('c11'), 'End')
    expect(document.activeElement.id).toBe('c12')
    touche(cellule('c12'), 'Home')
    expect(document.activeElement.id).toBe('c10')
    expect(cellule('c10').tabIndex).toBe(0)
    expect(cellule('c00').tabIndex).toBe(-1)
  })

  it('le focus montre le détail comme le survol, Échap le referme, Entrée vaut un clic', () => {
    const survol = vi.fn()
    const sortie = vi.fn()
    const clic = vi.fn()
    montage = monter(tableau(ref(1), { onMouseenter: survol, onMouseleave: sortie, onClick: clic }))
    cellule('c01').focus()
    expect(survol).toHaveBeenCalledOnce()
    touche(cellule('c01'), 'Escape')
    expect(sortie).toHaveBeenCalledOnce()
    touche(cellule('c01'), 'Enter')
    expect(clic).toHaveBeenCalledOnce()
  })

  it('garde la cellule active quand des lignes apparaissent', async () => {
    const lignes = ref(1)
    montage = monter(tableau(lignes))
    cellule('c02').focus()
    lignes.value = 3
    await rendu()
    const arrets = [...document.querySelectorAll('td.num')].filter(td => td.tabIndex === 0)
    expect(arrets.map(td => td.id)).toEqual(['c02'])
  })
})
