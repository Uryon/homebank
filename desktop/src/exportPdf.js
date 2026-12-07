/**
 * Export du tableau de bord en PDF par l'application de bureau, à la
 * fermeture et après un rapprochement validé. Mêmes fichiers et même mise en
 * page que export/export-dashboard.mjs (Playwright), dont il reprend les
 * réglages : Electron embarque le même moteur (Chromium), piloté ici par les
 * mêmes commandes du protocole DevTools que Playwright envoie (taille de
 * fenêtre, média imprimé), et imprimé avec les mêmes réglages.
 *
 * - tableau-de-bord.pdf : parties en portrait puis grands tableaux de 12 mois
 *   en paysage (classes CSS d'export, voir style.css), fusionnées ;
 * - tableau-de-bord-telephone.pdf : une seule longue page à la largeur d'un
 *   téléphone, dans la mise en page mobile.
 *
 * Différence : pas de second navigateur à lancer ni de Node à démarrer, la
 * page est chargée par une fenêtre invisible de l'application, pendant que
 * le serveur tourne encore. Session à part, en mémoire : réglages de
 * l'interface par défaut (thème clair…), comme le navigateur neuf de Playwright.
 */
import { BrowserWindow } from 'electron'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
// Version ESM d'un seul fichier : voir export/export-dashboard.mjs.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib/dist/pdf-lib.esm.min.js'

const LARGEUR = 1440
const HAUTEUR = 1024
const LARGEUR_TELEPHONE = 412
const MARGE_TELEPHONE = { haut: 30, bas: 30, cote: 12 }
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
const pouces = { mm: valeur => valeur / 25.4, px: valeur => valeur / 96 }
const MARGES_A4 = { marginTop: pouces.mm(10), marginBottom: pouces.mm(14), marginLeft: pouces.mm(8), marginRight: pouces.mm(8) }

/** Réduction des animations : graphiques dessinés dès leur création (voir frontend/src/services/chart.js). */
const MOINS_D_ANIMATIONS = [{ name: 'prefers-reduced-motion', value: 'reduce' }]

const DELAI_SCRIPT_MS = 10_000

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

/**
 * @param {{ urlServeur: string, dossierSortie: string, annotationPdf: string }} options
 * @returns {Promise<{ fichiers: string[], etapes: string }>} chemins des deux PDF écrits, durée des étapes
 */
async function exporter({ urlServeur, dossierSortie, annotationPdf }) {
  const chrono = chronometre()
  const { annoter, datesExport } = await import(pathToFileURL(annotationPdf).href)
  const dernierImport = await (await fetch(`${urlServeur}api/import/last`)).json()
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
    const reseauCalme = surveillerReseau(cdp)
    await fenetre.loadURL(urlServeur)
    chrono.etape('page')
    await reseauCalme()
    chrono.etape('données')
    await attendreGraphiquesDessines(fenetre)
    chrono.etape('graphiques')

    const portrait = await imprimer(fenetre, 'pdf-cacher-tableaux-larges', { paperWidth: A4.largeur, paperHeight: A4.hauteur, ...MARGES_A4 })
    const paysage = await imprimer(fenetre, 'pdf-ne-montrer-que-tableaux-larges', { paperWidth: A4.largeur, paperHeight: A4.hauteur, landscape: true, ...MARGES_A4 })
    const documentA4 = await PDFDocument.create()
    for (const octets of [portrait, paysage]) {
      const source = await PDFDocument.load(octets)
      for (const page of await documentA4.copyPages(source, source.getPageIndices())) documentA4.addPage(page)
    }
    await annoter(documentA4, { StandardFonts, rgb }, textes)
    chrono.etape('A4')

    await mkdir(dossierSortie, { recursive: true })
    const cheminA4 = path.join(dossierSortie, 'tableau-de-bord.pdf')
    const cheminTelephone = path.join(dossierSortie, 'tableau-de-bord-telephone.pdf')
    // PDF A4 mis en forme et écrit pendant l'impression de la version téléphone
    // (près d'une seconde de gagnée : pdf-lib rend la main entre deux paquets
    // d'objets, l'impression se fait dans le processus de la page).
    const ecritureA4 = documentA4.save().then(octets => writeFile(cheminA4, octets))
    ecritureA4.catch(() => {}) // erreur relevée par l'await plus bas, pas en « rejet non traité » entre-temps
    const documentTelephone = await PDFDocument.load(await imprimerTelephone(cdp, fenetre))
    await annoter(documentTelephone, { StandardFonts, rgb }, textes)
    chrono.etape('téléphone')
    await writeFile(cheminTelephone, await documentTelephone.save())
    await ecritureA4
    chrono.etape('écriture')
    return { fichiers: [cheminA4, cheminTelephone], etapes: chrono.resume() }
  } finally {
    if (cdp.isAttached()) cdp.detach()
    fenetre.destroy()
  }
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

/** Voir attendreGraphiquesDessines dans export/export-dashboard.mjs. */
async function attendreGraphiquesDessines(fenetre) {
  const debut = Date.now()
  const dessines = `(() => {
    const canvas = [...document.querySelectorAll('.dashboard-page canvas')]
    return canvas.length > 0 && canvas.every(c => c.$chartjs)
  })()`
  while (!await executer(fenetre, dessines)) {
    if (Date.now() - debut > DELAI_GRAPHIQUES_MS) throw new Error('Graphiques du tableau de bord non dessinés à temps : PDF non écrit.')
    await pause(50)
  }
  await deuxImages(fenetre)
}

/** Redimensionnement des graphiques à leur conteneur (image suivante). */
function deuxImages(fenetre, puisMs = 0) {
  return executer(fenetre,
    `new Promise(fin => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(fin, ${puisMs}))))`)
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
async function imprimerPdf(fenetre, { paperWidth, paperHeight, marginTop, marginBottom, marginLeft, marginRight, landscape = false }) {
  return fenetre.webContents.printToPDF({
    printBackground: true,
    displayHeaderFooter: false,
    scale: 1,
    preferCSSPageSize: false,
    landscape,
    generateTaggedPDF: false,
    generateDocumentOutline: false,
    pageSize: { width: paperWidth, height: paperHeight },
    margins: { top: marginTop, bottom: marginBottom, left: marginLeft, right: marginRight }
  })
}

async function imprimer(fenetre, classe, options) {
  await activerClasseExport(fenetre, classe)
  return imprimerPdf(fenetre, options)
}

/** Voir capturerTelephone dans export/export-dashboard.mjs. */
async function imprimerTelephone(cdp, fenetre) {
  const largeurUtile = LARGEUR_TELEPHONE - 2 * MARGE_TELEPHONE.cote
  await activerClasseExport(fenetre, 'pdf-cacher-tableaux-larges')
  await cdp.sendCommand('Emulation.setDeviceMetricsOverride', { width: largeurUtile, height: 900, deviceScaleFactor: 1, mobile: false })
  await cdp.sendCommand('Emulation.setEmulatedMedia', { media: 'print', features: MOINS_D_ANIMATIONS })
  // Graphiques redimensionnés à la nouvelle largeur (ResizeObserver de Chart.js).
  await deuxImages(fenetre, 150)
  const hauteur = await executer(fenetre, 'Math.ceil(document.documentElement.scrollHeight)')
  return imprimerPdf(fenetre, {
    paperWidth: pouces.px(LARGEUR_TELEPHONE),
    // +2 px : un arrondi de mise en page ne doit jamais créer une seconde page presque vide.
    paperHeight: pouces.px(hauteur + MARGE_TELEPHONE.haut + MARGE_TELEPHONE.bas + 2),
    marginTop: pouces.px(MARGE_TELEPHONE.haut),
    marginBottom: pouces.px(MARGE_TELEPHONE.bas),
    marginLeft: pouces.px(MARGE_TELEPHONE.cote),
    marginRight: pouces.px(MARGE_TELEPHONE.cote)
  })
}
