/**
 * Emplacements utilisés par l'application de bureau.
 *
 * Application construite (scripts/construire.mjs) : tout ce qu'elle lance est
 * dans son dossier resources/ — Java réduit (runtime/), serveur (serveur/),
 * interface compilée (interface/) — et homebank.json y note le dossier du
 * projet, où restent les journaux (logs/). PDF et sauvegardes vont dans le
 * dossier de EXPORT_DOSSIER_SORTIE, comme pour le serveur lancé autrement
 * (voir application.properties), sinon dans export/sortie du projet.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Port du serveur de l'application. Distinct de 8080 (IntelliJ)
 * pour ne jamais en dépendre ni le gêner ; fixe, car les réglages de
 * l'interface (thème…) sont rangés par adresse dans le navigateur.
 */
export const PORT_SERVEUR = 8090

/** Fichier qui accompagne l'application construite (voir scripts/construire.mjs). */
export const FICHIER_CONFIGURATION = 'homebank.json'

/**
 * Version de démonstration (construire.mjs --demo) : base de test en mémoire
 * (profil Spring « test »), port, PDF et journaux à part ; elle ne touche
 * jamais la vraie base ni le dossier synchronisé.
 *
 * @param {NodeJS.ProcessEnv} env variables d'environnement (EXPORT_DOSSIER_SORTIE)
 */
export function lireConfiguration(dossierRessources, env = process.env) {
  const fichier = path.join(dossierRessources, FICHIER_CONFIGURATION)
  const { racine, demo } = JSON.parse(readFileSync(fichier, 'utf8'))
  return {
    racine,
    demo: Boolean(demo),
    port: demo?.port ?? PORT_SERVEUR,
    java: path.join(dossierRessources, 'runtime', 'bin', 'java.exe'),
    dossierServeur: path.join(dossierRessources, 'serveur'),
    dossierInterface: path.join(dossierRessources, 'interface'),
    dossierSortie: demo?.dossierSortie ?? (env.EXPORT_DOSSIER_SORTIE || path.join(racine, 'export', 'sortie')),
    dossierJournaux: demo?.dossierJournaux ?? path.join(racine, 'logs')
  }
}
