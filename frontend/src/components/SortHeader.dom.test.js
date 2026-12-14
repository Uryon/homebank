// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h } from 'vue'
import SortHeader from './SortHeader.vue'
import { monter } from '../test/dom'

/** En-tête monté dans un vrai tableau (un <th> hors table serait rejeté par le DOM). */
function monterEnTete(props) {
  return monter(() => h('table', h('thead', h('tr', h(SortHeader, props)))))
}

describe('SortHeader', () => {
  let montage
  afterEach(() => montage?.demonter())

  it('annonce la colonne non triée et émet sa clé au clic', () => {
    const trier = vi.fn()
    montage = monterEnTete({ sort: null, sortKey: 'date', label: 'Date', title: 'Trier par date', onSort: trier })
    const th = document.querySelector('th')
    expect(th.getAttribute('aria-sort')).toBe('none')
    expect(th.querySelector('button').title).toBe('Trier par date')
    th.querySelector('button').click()
    expect(trier).toHaveBeenCalledWith('date')
  })

  it('indique le sens du tri actif', () => {
    montage = monterEnTete({ sort: { key: 'date', dir: 'desc' }, sortKey: 'date', label: 'Date' })
    expect(document.querySelector('th').getAttribute('aria-sort')).toBe('descending')
    expect(document.querySelector('button').hasAttribute('title')).toBe(false)
  })
})
