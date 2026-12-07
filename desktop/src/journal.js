/**
 * Journal horodaté de l'application (logs/application.log), allégé de sa
 * moitié la plus ancienne au-delà de TAILLE_MAX : il ne grossit jamais sans fin.
 */
import { appendFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const TAILLE_MAX = 200_000

export function creerJournal(dossier, nom = 'application.log') {
  const fichier = path.join(dossier, nom)
  mkdirSync(dossier, { recursive: true })
  alleger(fichier)
  return {
    fichier,
    ecrire(message) {
      const horodatage = new Date().toLocaleString('fr-FR')
      try {
        appendFileSync(fichier, `${horodatage}  ${message}\n`)
      } catch {
        // Journal inaccessible (disque…) : l'application continue sans.
      }
    }
  }
}

function alleger(fichier) {
  try {
    if (statSync(fichier).size <= TAILLE_MAX) return
    const contenu = readFileSync(fichier, 'utf8')
    const moitie = contenu.indexOf('\n', Math.floor(contenu.length / 2))
    writeFileSync(fichier, contenu.slice(moitie + 1))
  } catch {
    // Pas encore de journal : rien à alléger.
  }
}

/** Dernières lignes d'un fichier texte (message d'erreur), vide s'il est illisible. */
export function dernieresLignes(fichier, nombre) {
  try {
    return readFileSync(fichier, 'utf8').trimEnd().split(/\r?\n/).slice(-nombre).join('\n')
  } catch {
    return ''
  }
}
