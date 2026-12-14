// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import TransactionsToolbar from './TransactionsToolbar.vue'
import { monter, rendu } from '../test/dom'

const base = {
  accounts: [{ id: 1, name: 'Courant', type: 'CHECKING' }],
  availableYears: [2026],
  pendingCount: 0,
  uncategorizedCount: 3
}

describe('TransactionsToolbar', () => {
  let montage
  afterEach(() => montage?.demonter())

  it('remonte les filtres modifiés (v-model)', async () => {
    const enAttente = vi.fn()
    const recherche = vi.fn()
    montage = monter(TransactionsToolbar, { ...base, 'onUpdate:pendingOnly': enAttente, 'onUpdate:searchQuery': recherche })
    document.querySelector('.chip').click()
    const champ = document.querySelector('#tx-search')
    champ.value = 'CAF'
    champ.dispatchEvent(new Event('input'))
    await rendu()
    expect(enAttente).toHaveBeenCalledWith(true)
    expect(recherche).toHaveBeenCalledWith('CAF')
  })

  it("n'affiche les actions sur les transactions en attente que s'il y en a", async () => {
    const valider = vi.fn()
    montage = monter(TransactionsToolbar, { ...base, pendingCount: 2, onValidateAll: valider })
    const bouton = [...document.querySelectorAll('.btn')].find(b => b.textContent.includes('Tout valider'))
    expect(bouton.textContent).toContain('(2)')
    bouton.click()
    expect(valider).toHaveBeenCalled()
  })

  it('affiche le nombre trouvé par une recherche de montant', () => {
    montage = monter(TransactionsToolbar, { ...base, foundCount: 4 })
    expect(document.querySelector('.text-hint').textContent).toContain('4 transactions trouvées')
  })
})
