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
 * Vérifier ensuite les calculs de la démo : npm run verifier:demo-web.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { lireDonneesDemo } from './donneesDemo.mjs'

const DOSSIER = new URL('../demo-web/', import.meta.url)

const donnees = await lireDonneesDemo(process.argv[2] || 'http://127.0.0.1:18291')

mkdirSync(DOSSIER, { recursive: true })
const json = JSON.stringify(donnees)
writeFileSync(new URL('donnees-demo.json', DOSSIER), json)
console.log(`${donnees.transactions.length} transactions enregistrées (${Math.round(json.length / 1024)} Ko).`)
