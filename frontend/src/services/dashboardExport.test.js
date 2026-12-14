import { describe, expect, it, vi } from 'vitest'

vi.mock('./feedback', () => ({ notify: vi.fn() }))
const { notify } = await import('./feedback')
const { dashboardExporter, exportDashboardAfterReconciliation } = await import('./dashboardExport')

describe('exportDashboardAfterReconciliation', () => {
  it('signale la réussite de l\'export', async () => {
    await exportDashboardAfterReconciliation(() => Promise.resolve({ status: 'ok' }))
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('exporté en PDF'), 'success')
  })

  it('ne fait qu\'avertir en cas d\'échec : le rapprochement reste enregistré', async () => {
    await expect(exportDashboardAfterReconciliation(() => Promise.reject(new Error('Fenêtre d\'export fermée')))).resolves.not.toThrow()
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('Rapprochement enregistré'), 'warning', 8000)
  })

  it('ne fait rien sans export possible (navigateur)', async () => {
    notify.mockClear()
    await exportDashboardAfterReconciliation(null)
    expect(notify).not.toHaveBeenCalled()
  })
})

describe('dashboardExporter', () => {
  it("passe par l'application de bureau quand l'interface y tourne", async () => {
    const desktop = { exporterTableauDeBord: vi.fn(() => Promise.resolve(['a.pdf'])) }
    await expect(dashboardExporter(desktop)()).resolves.toEqual(['a.pdf'])
  })

  it("aucun export dans un navigateur", () => {
    expect(dashboardExporter(undefined)).toBeNull()
  })
})
