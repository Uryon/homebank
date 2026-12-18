/**
 * Vérifie que la démo web calcule comme le serveur : `npm run verifier:demo-web`.
 *
 * La démo (src/demo/) recalcule soldes, rapports et prêts avec ses propres
 * copies des règles du backend ; si une règle change côté Java, la démo
 * afficherait d'autres chiffres sans que rien ne casse. Ce script :
 *   1. démarre un serveur jetable en profil test (H2 en mémoire, données
 *      fictives, port libre choisi par le système : jamais la vraie base) ;
 *   2. construit le faux serveur de la démo sur les données lues sur ce serveur ;
 *   3. compare les lectures (soldes, rapports de chaque mois, détail des cases...),
 *      puis applique les mêmes modifications des deux côtés et compare à nouveau.
 * Code de sortie 1 au moindre écart.
 *
 * Prérequis : le jar du backend (`mvn package -DskipTests` dans backend/) et
 * Java 25 (JAVA_HOME, sinon `java` du PATH).
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createDemoServer, shiftRecording, todayIso } from '../src/demo/fauxServeur.js'
import { addMonths } from '../src/demo/rapportsDemo.js'
import { lireDonneesDemo } from './donneesDemo.mjs'

const RACINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const JAR = path.join(RACINE, 'backend', 'target', 'homebank-1.0.0.jar')
const JAVA = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', 'java') : 'java'
const DELAI_DEMARRAGE_MS = 120_000
// Champs que le serveur omet quand ils sont vides et que la démo garde en interne.
const CHAMPS_INTERNES_DEMO = new Set(['splitFromAmount', 'periodicSuggestionIgnored'])
const ECARTS_AFFICHES = 5

// --- Serveur jetable ---------------------------------------------------------

/** Démarre le serveur en profil test ; résout son adresse une fois les données fictives chargées. */
function demarrerServeur() {
  if (!existsSync(JAR)) throw new Error(`Jar absent : ${JAR}\nLe construire avec « mvn package -DskipTests » dans backend/.`)
  const processus = spawn(JAVA, ['-jar', JAR, '--spring.profiles.active=test', '--server.port=0'], { stdio: ['ignore', 'pipe', 'pipe'] })
  let journal = ''
  const pret = new Promise((resolve, reject) => {
    const delai = setTimeout(() => reject(new Error(`Serveur non démarré en ${DELAI_DEMARRAGE_MS / 1000} s.\n${journal.slice(-3000)}`)), DELAI_DEMARRAGE_MS)
    let port = null
    const lire = morceau => {
      journal += morceau
      port ??= journal.match(/Tomcat started on port (\d+)/)?.[1] ?? null
      // Les données fictives sont chargées juste après le démarrage de Tomcat.
      if (port && journal.includes('Données de démonstration chargées')) {
        clearTimeout(delai)
        resolve(`http://127.0.0.1:${port}`)
      }
    }
    processus.stdout.setEncoding('utf8').on('data', lire)
    processus.stderr.setEncoding('utf8').on('data', lire)
    processus.on('exit', code => {
      clearTimeout(delai)
      reject(new Error(`Le serveur s'est arrêté (code ${code}).\n${journal.slice(-3000)}`))
    })
  })
  return { processus, pret }
}

// --- Comparaison -------------------------------------------------------------

/** JSON canonique : clés triées, champs absents ou internes à la démo ignorés. */
const canonique = valeur => JSON.stringify(valeur, (cle, x) => {
  if (CHAMPS_INTERNES_DEMO.has(cle)) return undefined
  if (x && typeof x === 'object' && !Array.isArray(x)) {
    return Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([a], [b]) => a.localeCompare(b)))
  }
  return x
})

function creerComparateur() {
  const bilan = { identiques: 0, ecarts: 0 }
  bilan.comparer = (libelle, demo, serveur) => {
    const attendu = canonique(serveur)
    const obtenu = canonique(demo)
    if (obtenu === attendu) {
      bilan.identiques++
      return
    }
    bilan.ecarts++
    if (bilan.ecarts <= ECARTS_AFFICHES) console.log(`ÉCART ${libelle}\n  démo    ${obtenu.slice(0, 500)}\n  serveur ${attendu.slice(0, 500)}`)
  }
  return bilan
}

const separer = cle => {
  const [chemin, requete] = cle.split('?')
  return [chemin, Object.fromEntries(new URLSearchParams(requete || ''))]
}

/** Lectures comparées autour du mois `aujourdhui` (« AAAA-MM-JJ ») et des catégories racines données. */
function lecturesAComparer(aujourdhui, idsRacines) {
  const debutMois = decalage => `${addMonths(aujourdhui, decalage).slice(0, 7)}-01`
  const finMois = decalage => {
    const [annee, mois] = debutMois(decalage).split('-').map(Number)
    return `${debutMois(decalage).slice(0, 8)}${new Date(annee, mois, 0).getDate()}`
  }
  const lectures = ['/accounts', '/accounts/balances', '/categories', '/payees', '/transactions', '/loans',
    '/loans/1/schedule', '/reports/periodic-expenses', '/transactions/duplicates', '/reports/balance-forecast',
    '/reports/monthly-category-analysis']
  for (let decalage = -24; decalage <= 6; decalage++) {
    const mois = debutMois(decalage)
    const plageMois = `from=${mois}&to=${finMois(decalage)}`
    const plage12 = `from=${debutMois(decalage - 11)}&to=${finMois(decalage)}`
    lectures.push(`/reports/balance-forecast?referenceMonth=${mois}`,
      `/reports/monthly-savings?months=12&referenceMonth=${mois}`,
      `/reports/monthly-category-analysis?referenceMonth=${mois}`,
      `/reports/expenses-by-category?${plageMois}`,
      `/reports/expenses-by-category?${plage12}`,
      `/reports/cell-transactions?${plage12}&uncategorized=true`)
    for (const flow of ['expense', 'income']) {
      for (const id of idsRacines) lectures.push(`/reports/cell-transactions?${plage12}&flow=${flow}&rootCategoryId=${id}`)
    }
  }
  return lectures
}

async function verifier(base) {
  const appelServeur = async (methode, chemin, corps = null, parametres = {}) => {
    const url = new URL(`${base}/api${chemin}`)
    for (const [cle, valeur] of Object.entries(parametres)) url.searchParams.set(cle, valeur)
    const reponse = await fetch(url, {
      method: methode.toUpperCase(),
      headers: { 'Content-Type': 'application/json' },
      body: corps === null ? undefined : JSON.stringify(corps)
    })
    const texte = await reponse.text()
    if (!reponse.ok) throw new Error(`${methode} ${chemin} : HTTP ${reponse.status} ${texte}`)
    return texte ? JSON.parse(texte) : null
  }

  const aujourdhui = todayIso()
  const depart = await lireDonneesDemo(base)
  const demo = createDemoServer(shiftRecording(depart, aujourdhui), aujourdhui)
  const bilan = creerComparateur()
  const idsRacines = depart.categories.filter(c => c.parentId === null).map(c => c.id)

  const comparerLectures = async () => {
    for (const cle of lecturesAComparer(aujourdhui, idsRacines)) {
      const [chemin, parametres] = separer(cle)
      bilan.comparer(cle, demo.handle('get', chemin, parametres), await appelServeur('get', chemin, null, parametres))
    }
  }
  const modifier = async (methode, chemin, corps = null, parametres = {}) => {
    const reponseServeur = await appelServeur(methode, chemin, corps, parametres)
    bilan.comparer(`${methode.toUpperCase()} ${chemin}`, demo.handle(methode, chemin, parametres, corps), reponseServeur)
  }

  await comparerLectures()
  console.log(`Données de départ : ${bilan.identiques} réponses identiques, ${bilan.ecarts} écart(s).`)

  // Mêmes modifications des deux côtés (identifiants des données fictives de TestDataSeeder).
  const jour = (decalageMois, jourDuMois) => `${addMonths(aujourdhui, decalageMois).slice(0, 7)}-${jourDuMois}`
  const transaction12 = depart.transactions.find(t => t.id === 12)
  await modifier('post', '/transactions', { accountId: 1, date: jour(-1, 20), amount: -64.3, payee: 'Nouveau magasin', categoryId: 2, paymentMode: 'CARD', validated: true })
  await modifier('post', '/transactions', { accountId: 1, date: jour(-2, '03'), amount: -1200, payee: 'Carrefour Market', categoryId: 13, validated: false, exceptional: false })
  await modifier('put', '/transactions/12', { ...transaction12, amount: -77.77, categoryId: 3 })
  await modifier('post', '/transactions/transfer', { fromAccountId: 1, toAccountId: 2, amount: 150, date: jour(0, '01'), memo: 'Épargne' })
  await modifier('post', '/transactions/20/toggle-exceptional')
  await modifier('post', '/transactions/validate-all', null, { accountId: 1 })
  await modifier('post', '/categories/7/toggle-annualized')
  await modifier('post', '/transactions/30/split', { firstAmount: -10, firstCategoryId: 1, secondCategoryId: 12 })
  await modifier('delete', '/transactions/bulk', [5, 6])
  await modifier('put', '/transactions/bulk', { ids: [40, 41], categoryIdProvided: true, categoryId: 9, periodicExpenseProvided: true, periodicExpense: true })
  await modifier('post', '/categories', { name: 'Vacances', parentId: null, type: 'EXPENSE' })
  await modifier('put', '/loans/1', { ...depart.loans[0], name: 'Prêt modifié', principal: 200000, annualRate: 2.9, termMonths: 300, monthlyPayment: 950, monthlyInsurance: 30 })
  await modifier('post', '/accounts/2/balance-adjustment', null, { date: jour(0, '10'), actualBalance: 4321.5 })

  const avantModifications = bilan.identiques + bilan.ecarts
  await comparerLectures()
  console.log(`Après modifications : ${bilan.identiques + bilan.ecarts - avantModifications} comparaisons de plus, ${bilan.ecarts} écart(s) au total.`)
  return bilan.ecarts
}

const { processus, pret } = demarrerServeur()
let ecarts = 1
try {
  const base = await pret
  console.log(`Serveur de test démarré (${base}).`)
  ecarts = await verifier(base)
  console.log(ecarts === 0 ? 'La démo web calcule comme le serveur.' : `${ecarts} écart(s) entre la démo web et le serveur.`)
} catch (erreur) {
  console.error(erreur.message)
} finally {
  processus.removeAllListeners('exit')
  processus.kill()
}
process.exitCode = ecarts === 0 ? 0 : 1
