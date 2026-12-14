/**
 * Enregistre les données de départ de la démo web (voir src/demo/fauxServeur.js)
 * dans demo-web/donnees-demo.json : comptes, catégories, tiers, transactions,
 * prêts, plus les listes que la démo ne recalcule pas (doublons, suggestions
 * de dépenses périodiques, faux tiers). Soldes et rapports sont recalculés
 * dans le navigateur.
 *
 * Serveur à lancer avant, en profil test (H2 en mémoire, données fictives
 * uniquement, jamais la vraie base) :
 *   java -jar homebank-1.0.0.jar --spring.profiles.active=test --server.port=18291
 * puis : node scripts/enregistrer-demo-web.mjs [http://127.0.0.1:18291]
 * et :   npm run build:demo-web
 */
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = `${process.argv[2] || 'http://127.0.0.1:18291'}/api`
const DOSSIER = new URL('../demo-web/', import.meta.url)

async function lire(chemin) {
  const reponse = await fetch(BASE + chemin)
  if (!reponse.ok) throw new Error(`${chemin} : HTTP ${reponse.status}`)
  return reponse.json()
}

// Les indicateurs des prêts (capital restant dû...) sont recalculés par la démo.
const INDICATEURS_PRET = ['currentRemainingBalance', 'payoffDate', 'totalInterest']
const prets = (await lire('/loans')).map(pret => Object.fromEntries(Object.entries(pret).filter(([cle]) => !INDICATEURS_PRET.includes(cle))))
const dernierImport = await lire('/import/last')

const donnees = {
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

mkdirSync(DOSSIER, { recursive: true })
const json = JSON.stringify(donnees)
writeFileSync(new URL('donnees-demo.json', DOSSIER), json)
console.log(`${donnees.transactions.length} transactions enregistrées (${Math.round(json.length / 1024)} Ko).`)
