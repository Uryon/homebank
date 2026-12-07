import { ExportAPI } from './api'
import { apiErrorMessage } from './errors'
import { notify } from './feedback'

/**
 * Qui produit le PDF : l'application de bureau quand l'interface y tourne
 * (fenêtre invisible, voir desktop/src/exportPdf.js et preload.cjs), sinon le
 * serveur (script Node/Playwright, voir ServiceExport côté backend).
 */
export function dashboardExporter(desktop = globalThis.homebankBureau, api = ExportAPI) {
  if (desktop?.exporterTableauDeBord) return () => desktop.exporterTableauDeBord()
  return () => api.dashboardPdf()
}

/**
 * Export du tableau de bord en PDF dans le dossier synchronisé, lancé
 * automatiquement après un rapprochement validé : le PDF reflète alors des
 * comptes vérifiés. Non bloquant — le rapprochement est déjà enregistré ; un
 * échec n'est qu'un avertissement.
 */
export function exportDashboardAfterReconciliation(exportPdf = dashboardExporter()) {
  return exportPdf().then(
    () => notify('Tableau de bord exporté en PDF dans le dossier de sortie.', 'success'),
    (e) => notify(`Rapprochement enregistré, mais l'export PDF du tableau de bord a échoué : ${apiErrorMessage(e)}`, 'warning', 8000)
  )
}
