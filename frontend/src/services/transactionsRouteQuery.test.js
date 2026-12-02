import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref } from 'vue'

// Routeur simulé par une route réactive : le vrai watch de Vue réagit aux
// changements de query comme dans l'application (voir routeActions.test.js).
const fake = vi.hoisted(() => ({ route: null, router: null }))

vi.mock('vue-router', () => ({
  useRoute: () => fake.route,
  useRouter: () => fake.router
}))

const { useTransactionsRouteQuery } = await import('./transactionsRouteQuery')

let filters
let loaded

function setup() {
  return useTransactionsRouteQuery({ filters, isLoaded: () => loaded })
}

beforeEach(() => {
  fake.route = reactive({ query: {} })
  fake.router = { replace: vi.fn(({ query }) => { fake.route.query = query }) }
  filters = {
    searchQuery: ref(''), pendingOnly: ref(false), uncategorizedOnly: ref(false),
    filterAccount: ref(null), filterMonth: ref(3), filterYear: ref(2026), drillDown: ref(null)
  }
  loaded = true
})

describe('useTransactionsRouteQuery', () => {
  it('applique recherche, filtres et compte', () => {
    fake.route.query = { search: 'CAF', pending: '1', uncategorized: '1', account: '4' }
    const { applyRouteQuery } = setup()

    applyRouteQuery()

    expect(filters.searchQuery.value).toBe('CAF')
    expect(filters.pendingOnly.value).toBe(true)
    expect(filters.uncategorizedOnly.value).toBe(true)
    expect(filters.filterAccount.value).toBe(4)
    expect(filters.filterMonth.value).toBe(3)
  })

  it('les critères du tableau de bord remplacent la période ; les retirer nettoie l’URL', () => {
    fake.route.query = { from: '2026-01-01', to: '2026-01-31', label: 'Janvier', uncategorized: '1', account: '2' }
    const { applyRouteQuery, clearDrillDown } = setup()

    applyRouteQuery()
    expect(filters.drillDown.value).not.toBeNull()
    expect([filters.filterMonth.value, filters.filterYear.value]).toEqual([null, null])

    clearDrillDown()
    expect(filters.drillDown.value).toBeNull()
    expect(filters.uncategorizedOnly.value).toBe(false)
    expect(fake.router.replace).toHaveBeenLastCalledWith({ query: { account: '2' } })
  })

  it('réapplique la query quand elle change, seulement une fois les transactions chargées', async () => {
    setup()
    loaded = false
    fake.route.query = { pending: '1' }
    await nextTick()
    expect(filters.pendingOnly.value).toBe(false)

    loaded = true
    fake.route.query = { pending: '1', search: 'x' }
    await nextTick()
    expect(filters.pendingOnly.value).toBe(true)
  })

  it('retire ?search= de l’URL dès que la recherche est modifiée', async () => {
    fake.route.query = { search: 'CAF', pending: '1' }
    const { applyRouteQuery } = setup()
    applyRouteQuery()
    await nextTick()
    expect(fake.router.replace).not.toHaveBeenCalled()

    filters.searchQuery.value = 'CAFE'
    await nextTick()
    expect(fake.router.replace).toHaveBeenCalledWith({ query: { pending: '1' } })
  })
})
