/**
 * Adresse propre à l'application (homebank://app/) : l'interface compilée est
 * lue directement sur le disque, sans attendre le serveur, et les appels /api
 * sont relayés vers lui.
 *
 * L'interface s'affiche ainsi dès l'ouverture de la fenêtre (~0,5 s), avec
 * ses espaces réservés, pendant que le serveur démarre (~2 s) : ses premiers
 * appels à l'API patientent simplement jusqu'à ce qu'il réponde, sans erreur
 * ni bandeau « serveur injoignable ». Avant, une page d'attente restait
 * affichée tout ce temps, puis l'interface se chargeait seulement ensuite.
 */
import { net, protocol } from 'electron'
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const SCHEMA = 'homebank'
export const ORIGINE = `${SCHEMA}://app/`

/**
 * À appeler avant que l'application soit prête. Schéma « standard » et
 * « sécurisé » : adresses relatives, stockage local et verrous du navigateur
 * (voir frontend/src/services/singleWindow.js) comme sur un site https ;
 * codeCache : le code compilé des scripts est gardé d'une ouverture à l'autre.
 */
export function declarerSchema() {
  protocol.registerSchemesAsPrivileged([{
    scheme: SCHEMA,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true }
  }])
}

/** Route de vue-router (ni l'API, ni un fichier) : voir aussi backend config/InterfaceCompilee. */
export function estRouteDuFrontend(chemin) {
  const dernierSegment = chemin.slice(chemin.lastIndexOf('/') + 1)
  return !dernierSegment.includes('.')
}

/** Fichier de l'interface pour un chemin d'adresse, jamais hors de son dossier ; null s'il n'existe pas. */
export function fichierInterface(dossierInterface, chemin) {
  const fichier = path.resolve(dossierInterface, `.${decodeURIComponent(chemin)}`)
  if (fichier !== dossierInterface && !fichier.startsWith(dossierInterface + path.sep)) return null
  return existsSync(fichier) && statSync(fichier).isFile() ? fichier : null
}

/**
 * @param {Electron.Session} session session des fenêtres qui affichent l'interface
 * @param {{ dossierInterface: string, urlServeur: string, serveurPret: Promise<void> }} options
 */
export function servirInterface(session, { dossierInterface, urlServeur, serveurPret }) {
  session.protocol.handle(SCHEMA, async requete => {
    const { pathname, search } = new URL(requete.url)
    if (pathname === '/api' || pathname.startsWith('/api/')) return relayer(requete, `${urlServeur}${pathname.slice(1)}${search}`, serveurPret)
    const fichier = fichierInterface(dossierInterface, pathname)
      ?? (estRouteDuFrontend(pathname) ? path.join(dossierInterface, 'index.html') : null)
    if (!fichier) return new Response('Fichier introuvable', { status: 404 })
    return net.fetch(pathToFileURL(fichier).href)
  })
}

/**
 * Appel de l'API transmis au serveur, une fois prêt. Sans les en-têtes Origin
 * et Referer : le serveur ne verrait sinon qu'une origine inconnue
 * (homebank://app) et refuserait les écritures (contrôle CORS).
 */
async function relayer(requete, url, serveurPret) {
  try {
    await serveurPret
  } catch {
    return new Response(JSON.stringify({ error: 'Serveur HomeBank indisponible' }), { status: 503, headers: { 'content-type': 'application/json' } })
  }
  const entetes = new Headers(requete.headers)
  entetes.delete('origin')
  entetes.delete('referer')
  const avecCorps = !['GET', 'HEAD'].includes(requete.method)
  return net.fetch(url, {
    method: requete.method,
    headers: entetes,
    body: avecCorps ? requete.body : undefined,
    duplex: avecCorps ? 'half' : undefined
  })
}
