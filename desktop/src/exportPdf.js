/**
 * Export du tableau de bord en PDF (tableau-de-bord.pdf, A4) par
 * l'application de bureau, à la fermeture et après un rapprochement validé. Réglages repris de l'ancien
 * export par Playwright : Electron embarque le même moteur (Chromium), piloté
 * ici par les mêmes commandes du protocole DevTools (taille de fenêtre, média
 * imprimé), et imprimé avec les mêmes réglages.
 *
 * Pages fusionnées dans cet ordre : première page du tableau de bord en
 * portrait, grands tableaux de 12 mois en paysage (lus en priorité, donc dès
 * la page 2), suite du tableau de bord en portrait, puis page Prêts (s'il
 * reste un prêt en cours). Classes CSS d'export : voir style.css.
 *
 * Pas de second navigateur à lancer ni de Node à démarrer : la page est
 * chargée par une fenêtre invisible de l'application, pendant que le serveur
 * tourne encore. Session à part, en mémoire : réglages de
 * l'interface par défaut (thème clair…), comme le navigateur neuf de Playwright.
 */
import { BrowserWindow } from 'electron'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
// Version ESM d'un seul fichier de pdf-lib.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib/dist/pdf-lib.esm.min.js'
import { annoter, datesExport } from './annotationPdf.js'

const LARGEUR = 1440
const HAUTEUR = 1024
const CLASSES_EXPORT = ['pdf-cacher-tableaux-larges', 'pdf-ne-montrer-que-tableaux-larges']
const DELAI_GRAPHIQUES_MS = 20_000
/**
 * Réseau calme depuis ce délai : données reçues. 500 ms chez Playwright ;
 * 200 suffisent ici, le tableau de bord lançant toutes ses requêtes ensemble
 * au chargement (aucune différée), et Vue affichant chaque réponse aussitôt.
 */
const DELAI_RESEAU_CALME_MS = 200
const DELAI_RESEAU_MAX_MS = 30_000

/** Format A4 de Playwright, en pouces (unité de Page.printToPDF). */
const A4 = { largeur: 8.27, hauteur: 11.7 }
const pouces = { mm: valeur => valeur / 25.4 }
const PX_PAR_POUCE = 96
/**
 * Densité des graphiques pendant l'impression : dessinés à la largeur de la
 * page, ils restent nets dans le PDF (ils l'étaient auparavant parce que
 * dessinés à 1440 px puis réduits).
 */
const DENSITE_IMPRESSION = 2
/**
 * Échelle des pages en portrait : la page est mise en forme sur 733 / 0,7
 * ≈ 1 047 px puis réduite, comme le faisait Chromium de lui-même avant
 * (réduction automatique d'environ 0,69) : même densité de texte.
 */
const ECHELLE_PORTRAIT = 0.7
const MARGES_A4 = { marginTop: pouces.mm(10), marginBottom: pouces.mm(14), marginLeft: pouces.mm(8), marginRight: pouces.mm(8) }

/** Réduction des animations : graphiques dessinés dès leur création (voir frontend/src/services/chart.js). */
const MOINS_D_ANIMATIONS = [{ name: 'prefers-reduced-motion', value: 'reduce' }]

const DELAI_SCRIPT_MS = 10_000
const DELAI_REDIMENSIONNEMENT_MS = 150

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Script exécuté dans la page, borné : un export ne doit jamais bloquer la fermeture. */
function executer(fenetre, script) {
  let minuterie
  return Promise.race([
    fenetre.webContents.executeJavaScript(script),
    new Promise((_, reject) => { minuterie = setTimeout(() => reject(new Error('la page du tableau de bord ne répond pas')), DELAI_SCRIPT_MS) })
  ]).finally(() => clearTimeout(minuterie))
}

let exportEnCours = Promise.resolve()

/** Un export à la fois (fermeture pendant l'export d'un rapprochement…). */
export function exporterTableauDeBord(options) {
  const suivant = exportEnCours.catch(() => {}).then(() => exporter(options))
  exportEnCours = suivant
  return suivant
}

/** Durée de chaque étape, pour le journal (« chargement 1,2 s, graphiques 0,3 s… »). */
function chronometre() {
  const etapes = []
  let debut = Date.now()
  return {
    etape(nom) {
      etapes.push(`${nom} ${((Date.now() - debut) / 1000).toFixed(1).replace('.', ',')} s`)
      debut = Date.now()
    },
    resume: () => etapes.join(', ')
  }
}

/** Même règle que isOngoingLoan (frontend/src/services/loanMath.js) : capital encore dû. */
function pretEnCours(pret) {
  return Number(pret.currentRemainingBalance) > 0
}

async function lireJson(url) {
  const reponse = await fetch(url)
  if (!reponse.ok) throw new Error(`${url} : HTTP ${reponse.status}`)
  return reponse.json()
}

/**
 * @param {{ urlServeur: string, dossierSortie: string }} options
 * @returns {Promise<{ fichiers: string[], etapes: string }>} chemin du PDF écrit, durée des étapes
 */
async function exporter({ urlServeur, dossierSortie }) {
  const chrono = chronometre()
  const [dernierImport, prets] = await Promise.all([lireJson(`${urlServeur}api/import/last`), lireJson(`${urlServeur}api/loans`)])
  const textes = { ...datesExport(dernierImport?.dateTime ?? ''), producteur: 'HomeBank (application de bureau)' }

  const fenetre = new BrowserWindow({
    show: false,
    width: LARGEUR,
    height: HAUTEUR,
    // Rendu hors écran : une fenêtre simplement cachée ne dessine aucune
    // image, et l'attente des graphiques (requestAnimationFrame) ne finissait
    // jamais (vérifié).
    webPreferences: { partition: 'export-pdf', backgroundThrottling: false, offscreen: true }
  })
  const cdp = fenetre.webContents.debugger
  try {
    // Une fenêtre qui n'a encore rien chargé ne répond à aucune commande du
    // protocole (l'export restait bloqué ici) : page vide d'abord.
    await fenetre.loadURL('about:blank')
    cdp.attach('1.3')
    await cdp.sendCommand('Emulation.setDeviceMetricsOverride', { width: LARGEUR, height: HAUTEUR, deviceScaleFactor: 1, mobile: false })
    await cdp.sendCommand('Emulation.setEmulatedMedia', { media: '', features: MOINS_D_ANIMATIONS })
    await chargerPage(cdp, fenetre, urlServeur, '.dashboard-page', chrono)

    const portrait = await imprimer(cdp, fenetre, 'pdf-cacher-tableaux-larges', { paperWidth: A4.largeur, paperHeight: A4.hauteur, scale: ECHELLE_PORTRAIT, ...MARGES_A4 })
    const paysage = await imprimer(cdp, fenetre, 'pdf-ne-montrer-que-tableaux-larges', { paperWidth: A4.largeur, paperHeight: A4.hauteur, landscape: true, ...MARGES_A4 })
    chrono.etape('impression')

    // Page Prêts (voir frontend/src/views/Loans.vue, styles d'impression) :
    // cartes des prêts en cours et courbe du capital restant dû. Prêts tous
    // remboursés (encore enregistrés, à 0) : pas de page.
    let pagesPrets = null
    if (prets.some(pretEnCours)) {
      await chargerPage(cdp, fenetre, `${urlServeur}loans`, '.loans-page')
      pagesPrets = await imprimer(cdp, fenetre, null, { paperWidth: A4.largeur, paperHeight: A4.hauteur, scale: ECHELLE_PORTRAIT, ...MARGES_A4 })
      chrono.etape('prêts')
    }

    const documentA4 = await PDFDocument.create()
    const sourcePortrait = await PDFDocument.load(portrait)
    const [premierePage, ...suitePortrait] = sourcePortrait.getPageIndices()
    const morceaux = [
      [sourcePortrait, [premierePage]],
      await toutesLesPages(paysage),
      [sourcePortrait, suitePortrait],
      pagesPrets && await toutesLesPages(pagesPrets)
    ]
    for (const [source, indices] of morceaux.filter(Boolean)) {
      for (const page of await documentA4.copyPages(source, indices)) documentA4.addPage(page)
    }
    await annoter(documentA4, { StandardFonts, rgb }, textes)

    await mkdir(dossierSortie, { recursive: true })
    const cheminA4 = path.join(dossierSortie, 'tableau-de-bord.pdf')
    await writeFile(cheminA4, await documentA4.save())
    chrono.etape('écriture')
    return { fichiers: [cheminA4], etapes: chrono.resume() }
  } finally {
    if (cdp.isAttached()) cdp.detach()
    fenetre.destroy()
  }
}

async function toutesLesPages(octets) {
  const source = await PDFDocument.load(octets)
  return [source, source.getPageIndices()]
}

/**
 * Ouvre une page de l'appli et attend qu'elle soit complète : données reçues
 * (réseau calme), puis graphiques dessinés. Étapes notées dans le chronomètre
 * s'il est fourni.
 */
async function chargerPage(cdp, fenetre, url, selecteurPage, chrono) {
  const reseauCalme = surveillerReseau(cdp)
  await fenetre.loadURL(url)
  chrono?.etape('page')
  await reseauCalme()
  chrono?.etape('données')
  await attendreGraphiquesDessines(fenetre, selecteurPage)
  chrono?.etape('graphiques')
}

/**
 * Attente « réseau calme » de Playwright (networkidle) : aucune requête en
 * cours depuis DELAI_RESEAU_CALME_MS. À appeler avant le chargement de la page.
 */
function surveillerReseau(cdp) {
  const enCours = new Set()
  let dernierChangement = Date.now()
  cdp.on('message', (_evenement, methode, parametres) => {
    if (methode === 'Network.requestWillBeSent') enCours.add(parametres.requestId)
    else if (methode === 'Network.loadingFinished' || methode === 'Network.loadingFailed') enCours.delete(parametres.requestId)
    else return
    dernierChangement = Date.now()
  })
  const activation = cdp.sendCommand('Network.enable')
  return async () => {
    await activation
    const debut = Date.now()
    while (Date.now() - debut < DELAI_RESEAU_MAX_MS) {
      if (enCours.size === 0 && Date.now() - dernierChangement >= DELAI_RESEAU_CALME_MS) return
      await pause(50)
    }
  }
}

/**
 * Attend que chaque graphique de la page soit dessiné. La page est
 * ouverte en mode « moins d'animations » : l'appli coupe alors les animations
 * de Chart.js (voir frontend/src/services/chart.js), et un graphique est
 * dessiné dès sa création, qui marque son canvas ($chartjs). Le canvas de
 * « Où va mon argent ? » n'existe que s'il y a des dépenses à montrer : tout
 * canvas présent a donc son graphique.
 */
async function attendreGraphiquesDessines(fenetre, selecteurPage) {
  const debut = Date.now()
  const dessines = `(() => {
    const canvas = [...document.querySelectorAll(${JSON.stringify(selecteurPage + ' canvas')})]
    return canvas.length > 0 && canvas.every(c => c.$chartjs)
  })()`
  while (!await executer(fenetre, dessines)) {
    if (Date.now() - debut > DELAI_GRAPHIQUES_MS) throw new Error(`Graphiques de ${selecteurPage} non dessinés à temps : PDF non écrit.`)
    await pause(50)
  }
  await deuxImages(fenetre)
}

/** Redimensionnement des graphiques à leur conteneur (image suivante). */
function deuxImages(fenetre) {
  return executer(fenetre, 'new Promise(fin => requestAnimationFrame(() => requestAnimationFrame(fin)))')
}

function activerClasseExport(fenetre, classe) {
  return executer(fenetre,
    `document.documentElement.classList.remove(...${JSON.stringify(CLASSES_EXPORT)}); document.documentElement.classList.add(${JSON.stringify(classe)})`)
}

/**
 * Impression avec les valeurs par défaut de page.pdf() de Playwright.
 * webContents.printToPDF plutôt que la commande Page.printToPDF, absente
 * d'une fenêtre en rendu hors écran ; mêmes réglages, en pouces.
 */
async function imprimerPdf(fenetre, { paperWidth, paperHeight, marginTop, marginBottom, marginLeft, marginRight, landscape = false, scale = 1 }) {
  return fenetre.webContents.printToPDF({
    printBackground: true,
    displayHeaderFooter: false,
    scale,
    preferCSSPageSize: false,
    landscape,
    generateTaggedPDF: false,
    generateDocumentOutline: false,
    pageSize: { width: paperWidth, height: paperHeight },
    margins: { top: marginTop, bottom: marginBottom, left: marginLeft, right: marginRight }
  })
}

/**
 * Largeur de mise en page en px CSS : page moins marges (733 en portrait A4,
 * 1062 en paysage), divisée par l'échelle d'impression.
 */
function largeurImprimable({ paperWidth, paperHeight, marginLeft, marginRight, landscape = false, scale = 1 }) {
  return Math.floor(((landscape ? paperHeight : paperWidth) - marginLeft - marginRight) * PX_PAR_POUCE / scale)
}

/**
 * Fenêtre mise à la largeur imprimable, en média « print », avant
 * d'imprimer : les graphiques se redessinent à la taille qu'ils auront sur
 * la page. Sans cela, dessinés à 1440 px, certains débordaient de leur carte
 * (courbe d'évolution du solde coupée au bord droit).
 */
async function imprimer(cdp, fenetre, classe, options) {
  if (classe) await activerClasseExport(fenetre, classe)
  // Média d'abord : la largeur changée en mode écran affichait un instant la
  // barre latérale, et les graphiques gardaient cette largeur réduite.
  await cdp.sendCommand('Emulation.setEmulatedMedia', { media: 'print', features: MOINS_D_ANIMATIONS })
  await cdp.sendCommand('Emulation.setDeviceMetricsOverride', {
    width: largeurImprimable(options), height: HAUTEUR, deviceScaleFactor: DENSITE_IMPRESSION, mobile: false
  })
  // Redimensionnement de Chart.js (ResizeObserver, puis dessin à l'image suivante).
  await deuxImages(fenetre)
  await pause(DELAI_REDIMENSIONNEMENT_MS)
  await deuxImages(fenetre)
  return imprimerPdf(fenetre, options)
}
