import { apiErrorMessage } from './errors'
import { notify } from './feedback'

/**
 * Le PDF est produit par l'application de bureau (fenêtre invisible, voir
 * desktop/src/exportPdf.js et preload.cjs) ; null dans un navigateur
 * (serveur de dev), où il n'y a pas d'export.
 */
export function dashboardExporter(desktop = globalThis.homebankBureau) {
  return desktop?.exporterTableauDeBord ? () => desktop.exporterTableauDeBord() : null
}

/**
 * Export du tableau de bord en PDF dans le dossier synchronisé, lancé
 * automatiquement après un rapprochement validé : le PDF reflète alors des
 * comptes vérifiés. Non bloquant — le rapprochement est déjà enregistré ; un
 * échec n'est qu'un avertissement. Sans export possible : rien.
 */
export function exportDashboardAfterReconciliation(exportPdf = dashboardExporter()) {
  if (!exportPdf) return Promise.resolve()
  return exportPdf().then(
    () => notify('Tableau de bord exporté en PDF dans le dossier de sortie.', 'success'),
    (e) => notify(`Rapprochement enregistré, mais l'export PDF du tableau de bord a échoué : ${apiErrorMessage(e)}`, 'warning', 8000)
  )
}
