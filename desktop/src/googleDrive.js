/**
 * Google Drive pour ordinateur envoie le dossier de sortie (PDF du tableau de
 * bord, sauvegardes, voir configuration.js) sur Drive, seulement quand il
 * tourne : l'application le démarre s'il est fermé. Jamais bloquant.
 */
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

function executer(programme, args) {
  return new Promise(resolve => {
    execFile(programme, args, { windowsHide: true }, (erreur, sortie) => resolve(erreur ? '' : sortie))
  })
}

/** Commande que Drive inscrit lui-même au démarrage de Windows, sinon son lanceur stable ; '' s'il n'est pas installé. */
async function commandeGoogleDrive() {
  const inscrite = await executer('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'GoogleDriveFS'])
  const valeur = inscrite.match(/GoogleDriveFS\s+REG_\w+\s+(.+)/)?.[1]?.trim()
  if (valeur) return valeur
  const lanceur = path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Google', 'Drive File Stream', 'launch.bat')
  return existsSync(lanceur) ? `"${lanceur}"` : ''
}

export async function assurerGoogleDrive(journal) {
  const processus = await executer('tasklist.exe', ['/FI', 'IMAGENAME eq GoogleDriveFS.exe', '/FO', 'CSV', '/NH'])
  if (processus.includes('GoogleDriveFS.exe')) return
  const commande = await commandeGoogleDrive()
  if (!commande) {
    journal.ecrire('Google Drive pour ordinateur introuvable : le dossier de sortie ne sera pas synchronisé.')
    return
  }
  journal.ecrire(`Google Drive ne tournait pas : démarrage (${commande}).`)
  // Commande telle qu'inscrite dans le registre (chemin entre guillemets et arguments) : passée à cmd.
  spawn('cmd.exe', ['/d', '/s', '/c', `start "" ${commande}`], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref()
}
