/**
 * Application de bureau HomeBank : une fenêtre à elle (nom et icône dans la
 * barre des tâches et le menu Démarrer), qui remplace la fenêtre Edge du
 * lanceur HomeBank.vbs.
 *
 * Lancement : le serveur démarre dès le clic (voir serveur.js) et
 * l'interface s'affiche aussitôt, lue sur le disque (voir protocole.js) : ses
 * appels à l'API patientent jusqu'à ce que le serveur réponde.
 * Fermeture : la fenêtre disparaît aussitôt ; le tableau de bord est exporté
 * en PDF (voir exportPdf.js) pendant que le serveur tourne encore, puis tout
 * s'arrête. Relancer HomeBank pendant ce temps rouvre aussitôt la même
 * fenêtre, sans rien redémarrer.
 * Arrêt de Windows (ou fermeture de session) avec HomeBank ouvert : l'arrêt
 * patiente le temps de la même fermeture, export PDF compris.
 * La fenêtre retrouve sa taille, sa position et son zoom (voir reglages.js).
 * Une seule instance : un second lancement ramène la fenêtre au premier plan.
 */
import { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, screen, session, shell } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { lireConfiguration } from './configuration.js'
import { creerJournal } from './journal.js'
import { ErreurServeur, Serveur } from './serveur.js'
import { exporterTableauDeBord } from './exportPdf.js'
import { assurerGoogleDrive } from './googleDrive.js'
import { declarerSchema, ORIGINE, servirInterface } from './protocole.js'
import { ecrireReglages, lireReglages, placementFenetre } from './reglages.js'

const ICI = path.dirname(fileURLToPath(import.meta.url))
/** Fond de la fenêtre avant le premier affichage (pas d'éclair blanc en thème sombre) : celui de l'interface. */
const COULEURS_FOND = { light: '#E6EEF9', dark: '#071426' }
/** Clé du thème de l'interface (voir frontend/src/services/theme.js). */
const CLE_THEME = 'homebank-theme'
const DELAI_SURVEILLANCE_MS = 2000
/** Export à la fermeture abandonné au-delà : l'application doit toujours finir par se fermer. */
const DELAI_EXPORT_FERMETURE_MS = 60_000

const config = lireConfiguration(process.resourcesPath)
// Version de démonstration : réglages, session et instance unique à part de la vraie application.
if (config.demo) app.setPath('userData', path.join(app.getPath('appData'), 'HomeBank-demo'))
declarerSchema()
let journal = null
let serveur = null
/** Démarrage du serveur, lancé dès le clic (voir plus bas). */
let demarrageServeur = null
let fenetre = null
/** Serveur prêt : l'export à la fermeture a un sens. */
let interfaceOuverte = false
/** null, puis 'en-cours' (export et arrêt), puis 'terminee'. */
let fermeture = null
/** Rouverte pendant la fermeture : l'application reste ouverte à la fin de l'export. */
let relanceDemandee = false

if (app.requestSingleInstanceLock()) {
  journal = creerJournal(config.dossierJournaux)
  journal.ecrire(`===== Lancement de HomeBank (application de bureau ${app.getVersion()}${config.demo ? ', DÉMONSTRATION' : ''}) =====`)
  // Serveur lancé dès le clic, avant même qu'Electron soit prêt et que la
  // fenêtre s'affiche : ces étapes ne retardent plus son démarrage
  // (jusqu'à 6 s au premier lancement après une construction, l'antivirus
  // examinant les fichiers neufs). Son échec est traité par demarrer().
  serveur = new Serveur(config, journal, path.join(app.getPath('userData'), 'serveur.pid'))
  demarrageServeur = serveur.demarrer()
  demarrageServeur.catch(() => {})
  app.on('second-instance', montrerFenetre)
  app.whenReady().then(demarrer)
  // La fermeture de la fenêtre est gérée par fermer() : l'application ne s'arrête qu'à sa fin.
  app.on('window-all-closed', () => {})
} else {
  app.quit()
}

function fichierReglages() {
  return path.join(app.getPath('userData'), 'reglages.json')
}

function themeSombre(theme) {
  return theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors)
}

async function demarrer() {
  // Pas de barre de menus : raccourcis utiles gérés par raccourcisFenetre.
  Menu.setApplicationMenu(null)
  ipcMain.handle('exporter-tableau-de-bord', () => exporter())

  const reglages = lireReglages(fichierReglages())
  const { theme } = reglages
  const placement = placementFenetre(reglages.fenetre, screen.getAllDisplays().map(ecran => ecran.workArea))
  fenetre = new BrowserWindow({
    title: 'HomeBank',
    width: 1280,
    height: 860,
    ...placement.bounds,
    show: false,
    backgroundColor: themeSombre(theme) ? COULEURS_FOND.dark : COULEURS_FOND.light,
    webPreferences: {
      preload: path.join(ICI, 'preload.cjs'),
      // Thème retenu, posé par preload.cjs si l'interface n'en a pas encore
      // (première ouverture à cette adresse) : pas d'autre thème le temps d'un éclair.
      additionalArguments: [`--homebank-theme=${theme}`],
      // Zoom retenu, dès le premier affichage (niveau Chromium : facteur 1,2 par cran).
      zoomFactor: 1.2 ** reglages.zoom
    }
  })
  fenetre.once('ready-to-show', () => {
    if (placement.maximisee) fenetre.maximize()
    fenetre.show()
  })
  fenetre.on('close', evenement => {
    if (fermeture === 'terminee') return
    evenement.preventDefault()
    if (!fermeture) {
      fermer()
    } else {
      // Rouverte puis refermée pendant l'export : l'application se ferme à sa fin.
      relanceDemandee = false
      fenetre.hide()
    }
  })
  fenetre.on('query-session-end', retarderFinDeSession)
  proteger(fenetre)
  raccourcisFenetre(fenetre)

  servirInterface(session.defaultSession, {
    dossierInterface: config.dossierInterface,
    urlServeur: serveur.url,
    serveurPret: demarrageServeur
  })
  // Sans attendre : l'interface s'affiche pendant que le serveur démarre.
  const debutInterface = Date.now()
  fenetre.webContents.once('did-finish-load', () => journal.ecrire(`Interface chargée en ${((Date.now() - debutInterface) / 1000).toFixed(1)} s.`))
  fenetre.loadURL(ORIGINE)

  try {
    await demarrageServeur
  } catch (erreur) {
    // Fenêtre fermée pendant le démarrage : serveur arrêté par fermer(), rien à signaler.
    if (fermeture) return
    journal.ecrire(`ECHEC du démarrage : ${erreur.message}`)
    fenetre.hide()
    dialog.showErrorBox('HomeBank', erreur instanceof ErreurServeur ? erreur.message : `Démarrage impossible : ${erreur.message}`)
    quitter()
    return
  }
  if (fermeture) return
  interfaceOuverte = true
  assurerGoogleDrive(journal)
  surveillerServeur()
}

/**
 * Second lancement : la fenêtre revient au premier plan. Pendant une
 * fermeture, elle réapparaît aussitôt (l'export PDF continue dans sa fenêtre
 * invisible) et l'application reste ouverte (avant : attente de la fin de
 * l'export, 5 à 6 s).
 */
function montrerFenetre() {
  if (!fenetre) return
  if (fermeture === 'en-cours') {
    if (!interfaceOuverte || serveur.estTombe()) return
    relanceDemandee = true
    journal.ecrire('Relance pendant la fermeture : fenêtre rouverte, application gardée ouverte.')
  }
  if (fenetre.isMinimized()) fenetre.restore()
  fenetre.show()
  fenetre.focus()
}

async function exporter() {
  const debut = Date.now()
  const { fichiers, etapes } = await exporterTableauDeBord({
    urlServeur: serveur.url,
    dossierSortie: config.dossierSortie,
    annotationPdf: config.annotationPdf
  })
  journal.ecrire(`Export PDF terminé en ${((Date.now() - debut) / 1000).toFixed(1)} s (${etapes}) : ${fichiers.join(' ; ')}`)
  return fichiers
}

/**
 * Arrêt, redémarrage ou fermeture de session demandé par Windows : la
 * fenêtre n'est pas « fermée » au sens habituel, l'export PDF serait perdu.
 * Windows patiente (écran « HomeBank empêche l'arrêt », « Arrêter quand
 * même » reste possible) pendant la même fermeture qu'au clic sur la croix,
 * puis reprend l'arrêt dès que l'application s'est terminée.
 */
function retarderFinDeSession(evenement) {
  if (fermeture === 'terminee') return
  evenement.preventDefault()
  relanceDemandee = false
  if (fermeture) return
  journal.ecrire(`Fin de session Windows demandée (${evenement.reasons?.join(', ') || 'arrêt'}) : fermeture de HomeBank.`)
  fermer()
}

async function fermer() {
  fermeture = 'en-cours'
  // Avant de la cacher : une fenêtre cachée ne dit plus si elle était agrandie.
  const reglagesFenetre = { fenetre: { ...fenetre.getNormalBounds(), maximisee: fenetre.isMaximized() }, zoom: fenetre.webContents.getZoomLevel() }
  fenetre.hide()
  await retenirReglages(reglagesFenetre)
  if (interfaceOuverte) {
    let minuterie
    try {
      await Promise.race([
        exporter(),
        new Promise((_, reject) => { minuterie = setTimeout(() => reject(new Error(`délai de ${DELAI_EXPORT_FERMETURE_MS / 1000} s dépassé`)), DELAI_EXPORT_FERMETURE_MS) })
      ])
    } catch (erreur) {
      journal.ecrire(`ECHEC de l'export PDF : ${erreur.message}`)
    } finally {
      clearTimeout(minuterie)
    }
  }
  if (relanceDemandee && !serveur.estTombe()) {
    // Rouverte pendant l'export (fenêtre déjà affichée) : même serveur, rien ne s'arrête.
    relanceDemandee = false
    fermeture = null
    return
  }
  // Drive a pu être fermé pendant la session : le PDF et la sauvegarde du jour ne partiraient pas.
  await assurerGoogleDrive(journal)
  quitter()
}

function quitter() {
  serveur?.arreter()
  fermeture = 'terminee'
  journal?.ecrire('Fermeture terminée.')
  app.quit()
}

/**
 * Réglages du prochain lancement : fenêtre et zoom relevés par fermer(), et
 * thème de l'interface (fond de la fenêtre avant le premier affichage).
 */
async function retenirReglages(reglagesFenetre) {
  try {
    const theme = await fenetre.webContents.executeJavaScript(`localStorage.getItem(${JSON.stringify(CLE_THEME)})`)
    ecrireReglages(fichierReglages(), { theme: theme || 'light', ...reglagesFenetre })
  } catch (erreur) {
    // Sans gravité : le prochain lancement reprendra les réglages précédents.
    journal.ecrire(`Réglages non enregistrés : ${erreur.message}`)
  }
}

/** Serveur arrêté de lui-même pendant la session : signalé une fois, avec la fin de son journal. */
function surveillerServeur() {
  const minuterie = setInterval(() => {
    if (!serveur.estTombe() || fermeture) return
    clearInterval(minuterie)
    journal.ecrire('Le serveur s\'est arrêté de lui-même.')
    dialog.showMessageBox(fenetre, {
      type: 'warning',
      title: 'HomeBank',
      message: 'Le serveur HomeBank s\'est arrêté.',
      detail: `${serveur.finDuJournal()}\n\nFermez puis relancez HomeBank.`
    })
  }, DELAI_SURVEILLANCE_MS)
}

/**
 * La fenêtre n'affiche que HomeBank : un lien vers un autre site s'ouvre dans
 * le navigateur, et aucune seconde fenêtre ne s'ouvre (deux saisies
 * concurrentes pourraient s'écraser, voir frontend/src/services/singleWindow.js).
 */
function proteger(fenetreApp) {
  const estHomeBank = url => url.startsWith(ORIGINE)
  fenetreApp.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url) && !estHomeBank(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  fenetreApp.webContents.on('will-navigate', (evenement, url) => {
    if (estHomeBank(url)) return
    evenement.preventDefault()
    if (/^https?:/.test(url)) shell.openExternal(url)
  })
}

/**
 * Raccourcis d'un navigateur gardés sans barre de menus : F5 (recharger),
 * Ctrl+Maj+I (outils de développement), Ctrl+molette ou Ctrl +/-/0 (zoom),
 * F11 (plein écran). Aucun ne recouvre ceux de l'interface (voir
 * frontend/src/services/shortcuts.js).
 */
function raccourcisFenetre(fenetreApp) {
  const contenu = fenetreApp.webContents
  contenu.on('before-input-event', (evenement, touche) => {
    if (touche.type !== 'keyDown' || touche.alt || touche.meta) return
    const ctrl = touche.control
    const action = {
      F5: !ctrl && (() => contenu.reload()),
      F11: !ctrl && (() => fenetreApp.setFullScreen(!fenetreApp.isFullScreen())),
      I: ctrl && touche.shift && (() => contenu.toggleDevTools()),
      '=': ctrl && (() => contenu.setZoomLevel(contenu.getZoomLevel() + 0.5)),
      '+': ctrl && (() => contenu.setZoomLevel(contenu.getZoomLevel() + 0.5)),
      '-': ctrl && (() => contenu.setZoomLevel(contenu.getZoomLevel() - 0.5)),
      0: ctrl && (() => contenu.setZoomLevel(0))
    }[touche.key.length === 1 ? touche.key.toUpperCase() : touche.key]
    if (!action) return
    evenement.preventDefault()
    action()
  })
}
