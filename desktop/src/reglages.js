/**
 * Réglages retenus d'une ouverture à l'autre (reglages.json du dossier de
 * l'application) : thème, taille, position et état de la fenêtre, zoom.
 * Fonctions sans Electron, testées par test/reglages.test.js.
 */
import { readFileSync, writeFileSync } from 'node:fs'

const THEMES = new Set(['light', 'dark', 'system'])
/** Zoom borné : un fichier modifié à la main ne doit pas rendre l'interface illisible. */
const ZOOM_MIN = -3
const ZOOM_MAX = 3
/** Part minimale de la fenêtre visible sur un écran pour la replacer là (sinon écran débranché). */
const VISIBLE_MIN_PX = 200
const TAILLE_MIN = { width: 800, height: 600 }

/** Réglages lus, valeurs par défaut pour ce qui manque ou est invalide. */
export function lireReglages(fichier) {
  let brut = {}
  try {
    brut = JSON.parse(readFileSync(fichier, 'utf8')) ?? {}
  } catch {
    // Premier lancement ou fichier illisible : valeurs par défaut.
  }
  return {
    theme: THEMES.has(brut.theme) ? brut.theme : 'light',
    fenetre: fenetreValide(brut.fenetre),
    zoom: Number.isFinite(brut.zoom) ? Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, brut.zoom)) : 0
  }
}

export function ecrireReglages(fichier, reglages) {
  writeFileSync(fichier, JSON.stringify(reglages, null, 2))
}

function fenetreValide(fenetre) {
  if (!fenetre || typeof fenetre !== 'object') return null
  const { x, y, width, height } = fenetre
  if (![x, y, width, height].every(Number.isFinite)) return null
  return {
    x, y,
    width: Math.max(TAILLE_MIN.width, width),
    height: Math.max(TAILLE_MIN.height, height),
    maximisee: fenetre.maximisee === true
  }
}

function surfaceCommune(a, b) {
  const largeur = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const hauteur = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return largeur > 0 && hauteur > 0 ? { largeur, hauteur } : null
}

/**
 * Placement de la fenêtre au lancement : celui de la dernière fermeture s'il
 * est encore visible sur l'un des écrans (zones de travail, sans la barre
 * des tâches) ; sinon (premier lancement, écran débranché) agrandie sur
 * l'écran principal, comme avant.
 * @returns {{ bounds: {x,y,width,height} | null, maximisee: boolean }}
 */
export function placementFenetre(fenetre, zonesEcrans) {
  if (!fenetre) return { bounds: null, maximisee: true }
  const visible = zonesEcrans.some(zone => {
    const commun = surfaceCommune(fenetre, zone)
    return commun && commun.largeur >= VISIBLE_MIN_PX && commun.hauteur >= VISIBLE_MIN_PX
  })
  if (!visible) return { bounds: null, maximisee: true }
  const { x, y, width, height, maximisee } = fenetre
  return { bounds: { x, y, width, height }, maximisee }
}
