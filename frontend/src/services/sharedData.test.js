import { describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

const state = reactive({
  accounts: [{ id: 1, name: 'Courant' }],
  categories: [
    { id: 10, name: 'Alimentation', parentId: null, type: 'EXPENSE', icon: '🛒' },
    { id: 11, name: 'Courses', parentId: 10, type: 'EXPENSE' }
  ]
})
vi.mock('./dataStore', () => ({ dataStore: { state } }))

const { accountsById, categoriesById, categoryLabelById, flatCategories } = await import('./sharedData')

describe('sharedData : index partagés du cache', () => {
  it('indexe comptes et catégories par id', () => {
    expect(accountsById.value.get(1).name).toBe('Courant')
    expect(categoriesById.value.get(11).name).toBe('Courses')
  })

  it('compose le libellé « Parent : Enfant » de chaque catégorie', () => {
    expect(flatCategories.value.map(c => c.id)).toEqual(expect.arrayContaining([10, 11]))
    expect(categoryLabelById.value.get(11)).toContain('Courses')
    expect(categoryLabelById.value.get(11)).toContain('Alimentation')
  })

  it('suit les changements du cache', () => {
    state.categories = [...state.categories, { id: 12, name: 'Restaurant', parentId: 10, type: 'EXPENSE' }]
    expect(categoriesById.value.has(12)).toBe(true)
    expect(categoryLabelById.value.get(12)).toContain('Restaurant')
  })
})
