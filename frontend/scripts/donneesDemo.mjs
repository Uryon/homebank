/**
 * Lecture des données de départ de la démo web depuis un serveur lancé en
 * profil test : partagée par l'enregistrement (enregistrer-demo-web.mjs) et
 * la vérification de la démo contre le serveur (verifier-demo-web.mjs).
 */

// Les indicateurs des prêts (capital restant dû...) sont recalculés par la démo.
const INDICATEURS_PRET = ['currentRemainingBalance', 'payoffDate', 'totalInterest']

/** Données de départ de la démo, lues sur le serveur d'adresse `base` (sans /api). */
export async function lireDonneesDemo(base) {
  const lire = async chemin => {
    const reponse = await fetch(`${base}/api${chemin}`)
    if (!reponse.ok) throw new Error(`${chemin} : HTTP ${reponse.status}`)
    return reponse.json()
  }
  const prets = (await lire('/loans')).map(pret => Object.fromEntries(Object.entries(pret).filter(([cle]) => !INDICATEURS_PRET.includes(cle))))
  const dernierImport = await lire('/import/last')
  return {
    // Date de référence : la démo décale toutes les dates du nombre de mois écoulés depuis.
    dateEnregistrement: dernierImport?.dateTime ?? new Date().toISOString().slice(0, 19),
    accounts: await lire('/accounts'),
    categories: await lire('/categories'),
    payees: await lire('/payees'),
    transactions: await lire('/transactions'),
    loans: prets,
    duplicates: await lire('/transactions/duplicates'),
    periodicSuggestions: await lire('/transactions/periodic-suggestions'),
    computedLabelCleanup: await lire('/payees/computed-label-cleanup')
  }
}
