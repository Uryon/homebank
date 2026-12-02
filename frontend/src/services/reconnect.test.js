import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { onReconnect } from './reconnect'

describe('onReconnect', () => {
  it('rappelle seulement au retour de la connexion (échec puis succès)', async () => {
    const failed = ref(false)
    const callback = vi.fn()
    const stop = onReconnect(() => failed.value, callback)

    failed.value = true
    await nextTick()
    expect(callback).not.toHaveBeenCalled()

    failed.value = false
    await nextTick()
    expect(callback).toHaveBeenCalledTimes(1)
    stop()
  })

  it('ne rappelle pas sur un premier chargement réussi ni sur un nouvel échec', async () => {
    const failed = ref(null)
    const callback = vi.fn()
    const stop = onReconnect(() => failed.value, callback)

    failed.value = false
    await nextTick()
    failed.value = true
    await nextTick()

    expect(callback).not.toHaveBeenCalled()
    stop()
  })
})
