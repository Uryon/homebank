import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

vi.mock('./api', () => ({ PayeesAPI: { update: vi.fn() }, TransactionsAPI: {} }))
vi.mock('./errors', () => ({ alertApiError: vi.fn() }))
vi.mock('./dataStore', () => ({ dataStore: { state: { transactions: [] } } }))
vi.mock('./categories', () => ({ categoryChipInfo: vi.fn(() => ({ path: 'Maison › Courses' })) }))
vi.mock('./payeeFilters', () => ({
  categoryIdsByPayeeId: vi.fn(() => new Map()),
  // Seul le tiers 1 a une suggestion (catégorie 7).
  suggestedCategoryIdFor: vi.fn(payee => (payee.id === 1 ? 7 : null))
}))

const { PayeesAPI } = await import('./api')
const { alertApiError } = await import('./errors')
const { usePayeeCategorySuggestions } = await import('./payeeAutoCategorize')

const payee = (id) => ({ id, name: `Tiers ${id}`, pattern: `T${id}`, amount: null, categoryId: null })

function setup() {
  const ctx = { refreshAfterMutation: vi.fn().mockResolvedValue(), setLastAction: vi.fn() }
  const suggestions = usePayeeCategorySuggestions({
    payees: ref([payee(1), payee(2)]),
    categoriesById: ref(new Map()),
    categoryLabel: id => `Catégorie ${id}`,
    ...ctx
  })
  return { suggestions, ctx }
}

describe('usePayeeCategorySuggestions', () => {
  beforeEach(() => vi.clearAllMocks())

  it('ne propose une suggestion qu’aux tiers qui en ont une', () => {
    const { suggestionByPayeeId } = setup().suggestions

    expect([...suggestionByPayeeId.value.keys()]).toEqual([1])
    expect(suggestionByPayeeId.value.get(1)).toMatchObject({ categoryId: 7, path: 'Maison › Courses' })
    expect(suggestionByPayeeId.value.get(1).title).toContain('Catégorie 7')
  })

  it('applique la suggestion, et l’annulation retire la catégorie', async () => {
    const { suggestions, ctx } = setup()

    await suggestions.applySuggestion(payee(1))

    expect(PayeesAPI.update).toHaveBeenCalledWith(1, { name: 'Tiers 1', pattern: 'T1', amount: null, categoryId: 7 })
    expect(suggestions.applyingSuggestionId.value).toBeNull()
    expect(ctx.setLastAction.mock.calls[0][0]).toBe('Catégorie suggérée appliquée')

    await ctx.setLastAction.mock.calls[0][1]()
    expect(PayeesAPI.update).toHaveBeenLastCalledWith(1, { name: 'Tiers 1', pattern: 'T1', amount: null, categoryId: null })
  })

  it('sans suggestion, n’envoie rien', async () => {
    await setup().suggestions.applySuggestion(payee(2))
    expect(PayeesAPI.update).not.toHaveBeenCalled()
  })

  it('un échec est signalé et n’est pas proposé à l’annulation', async () => {
    const { suggestions, ctx } = setup()
    PayeesAPI.update.mockRejectedValue(new Error('500'))

    await suggestions.applySuggestion(payee(1))

    expect(alertApiError).toHaveBeenCalled()
    expect(ctx.setLastAction).not.toHaveBeenCalled()
    expect(suggestions.applyingSuggestionId.value).toBeNull()
  })
})
