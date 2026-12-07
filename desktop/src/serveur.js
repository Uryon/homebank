/**
 * Serveur Spring Boot de l'application de bureau : démarrage, attente de sa
 * première réponse, arrêt.
 *
 * Il démarre en ~1,5 s au lieu de ~2,6 s avec le lanceur HomeBank.vbs (mesuré
 * sur la base de test) grâce à trois réglages préparés par
 * scripts/construire.mjs :
 * - contexte Spring précalculé à la compilation (Spring AOT, -Dspring.aot.enabled) ;
 * - cache AOT de Java 25 (-XX:AOTCache) : classes déjà chargées et liées,
 *   profils d'exécution, issus d'un démarrage d'entraînement ;
 * - compilateur rapide seul (-XX:TieredStopAtLevel=1), comme le lanceur.
 * Les dépôts sont créés au démarrage, sans le chargement à la demande du
 * lanceur (voir config.PreparationDepots) : avec le contexte précalculé, il ne
 * fait plus gagner de temps (1,68 s sans, 1,78 s avec, mesuré) et chaque page
 * trouve ses dépôts prêts.
 */
import { spawn, execFile } from 'node:child_process'
import { existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { dernieresLignes } from './journal.js'

const DELAI_DEMARRAGE_MS = 120_000
const INTERVALLE_SONDAGE_MS = 50

/** Options de la JVM, hors cache AOT (ajouté s'il existe). */
const OPTIONS_JVM = ['-XX:TieredStopAtLevel=1', '-Dspring.aot.enabled=true']

export const NOM_CACHE_AOT = 'homebank.aot'
export const NOM_JAR = 'homebank-1.0.0.jar'

/**
 * Arguments du serveur, partagés avec le démarrage d'entraînement du cache AOT
 * (voir scripts/construire.mjs) : un cache n'est utilisé que si le classpath
 * est le même qu'à sa création.
 */
export function argumentsServeur(config, { cacheAot } = {}) {
  const cache = cacheAot ?? path.join(config.dossierServeur, NOM_CACHE_AOT)
  return [
    ...OPTIONS_JVM,
    ...(existsSync(cache) ? [`-XX:AOTCache=${cache}`] : []),
    '-jar', path.join(config.dossierServeur, NOM_JAR),
    `--server.port=${config.port}`,
    ...(config.demo ? ['--spring.profiles.active=test'] : []),
    `--homebank.interface.dossier=${config.dossierInterface}`,
    // Chemins absolus : le PDF et les sauvegardes restent dans le dossier
    // synchronisé du projet, quel que soit le dossier de l'application.
    `--export.dossier-sortie=${config.dossierSortie}`,
    // Export par le serveur (Node + Playwright), resté possible hors de
    // l'application : il capture alors l'interface servie par ce serveur.
    `--export.url-tableau-de-bord=http://127.0.0.1:${config.port}/`
  ]
}

/** Vrai si un programme écoute déjà sur le port. */
export function portOccupe(port) {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port })
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => resolve(false))
  })
}

async function repond(url, texteAttendu) {
  try {
    const reponse = await fetch(url, { cache: 'no-store' })
    if (!reponse.ok) return false
    return texteAttendu ? (await reponse.text()).includes(texteAttendu) : true
  } catch {
    return false
  }
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

/** Ligne de commande d'un processus (vide s'il n'existe plus). ~1 s : seulement après un arrêt brutal. */
function ligneDeCommande(pid) {
  return new Promise(resolve => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`],
    { windowsHide: true }, (erreur, sortie) => resolve(erreur ? '' : sortie.trim()))
  })
}

export class ErreurServeur extends Error {}

export class Serveur {
  /**
   * @param {ReturnType<import('./configuration.js').lireConfiguration>} config
   * @param {{ ecrire: (message: string) => void }} journal
   * @param {string} fichierPid PID du serveur lancé, pour retrouver un serveur
   *   resté seul après un arrêt brutal de l'application
   */
  constructor(config, journal, fichierPid) {
    this.config = config
    this.journal = journal
    this.fichierPid = fichierPid
    this.fichierJournal = path.join(config.dossierJournaux, 'application-serveur.log')
    this.processus = null
    this.arretVoulu = false
    this.url = `http://127.0.0.1:${config.port}/`
  }

  /** Démarre le serveur et attend sa première réponse ; ErreurServeur avec un message pour l'utilisateur sinon. */
  async demarrer() {
    await this.libererPort()
    const debut = Date.now()
    const sortie = openSync(this.fichierJournal, 'w')
    this.processus = spawn(this.config.java, argumentsServeur(this.config), {
      // Répertoire du serveur en développement : les chemins relatifs de
      // application.properties (script d'export…) y restent valables.
      cwd: path.join(this.config.racine, 'backend'),
      stdio: ['ignore', sortie, sortie],
      windowsHide: true
    })
    this.processus.once('error', erreur => this.journal.ecrire(`Lancement de Java impossible : ${erreur.message}`))
    writeFileSync(this.fichierPid, JSON.stringify({ pid: this.processus.pid, java: this.config.java }))
    this.journal.ecrire(`Serveur lancé (PID ${this.processus.pid}${existsSync(path.join(this.config.dossierServeur, NOM_CACHE_AOT)) ? ', cache AOT' : ', sans cache AOT'}).`)

    while (Date.now() - debut < DELAI_DEMARRAGE_MS) {
      if (this.processus.exitCode !== null || this.processus.signalCode !== null) {
        throw new ErreurServeur(await this.messageEchec())
      }
      if (await repond(`${this.url}api/accounts`)) {
        this.journal.ecrire(`Serveur prêt en ${((Date.now() - debut) / 1000).toFixed(1)} s.`)
        return
      }
      await pause(INTERVALLE_SONDAGE_MS)
    }
    this.arreter()
    throw new ErreurServeur(`Le serveur HomeBank n'a pas répondu en ${DELAI_DEMARRAGE_MS / 1000} s.\n\n${this.finDuJournal()}`)
  }

  /**
   * Port occupé : un serveur resté seul après un arrêt brutal de l'application
   * (le sien, reconnu par son PID et son Java) est arrêté ; tout autre
   * programme est signalé, jamais arrêté.
   */
  async libererPort() {
    const { port } = this.config
    if (!await portOccupe(port)) return
    const precedent = this.lirePidPrecedent()
    if (precedent && (await ligneDeCommande(precedent.pid)).includes(precedent.java)) {
      this.journal.ecrire(`Serveur resté d'un lancement précédent (PID ${precedent.pid}) : arrêté.`)
      try { process.kill(precedent.pid) } catch { /* déjà arrêté */ }
      for (let essai = 0; essai < 50 && await portOccupe(port); essai++) await pause(100)
      if (!await portOccupe(port)) return
    }
    if (await repond(`http://127.0.0.1:${port}/h2-console`, 'H2 Console')) {
      throw new ErreurServeur(`Un serveur HomeBank de TEST (données de démonstration) occupe déjà le port ${port}.\n\nArrêtez-le, puis relancez HomeBank.`)
    }
    throw new ErreurServeur(`Le port ${port} est déjà utilisé par un autre programme : HomeBank ne peut pas démarrer son serveur.\n\nFermez ce programme, puis relancez HomeBank.`)
  }

  lirePidPrecedent() {
    try {
      return JSON.parse(readFileSync(this.fichierPid, 'utf8'))
    } catch {
      return null
    }
  }

  /** Vrai si le serveur s'est arrêté de lui-même (plantage) pendant la session. */
  estTombe() {
    return Boolean(this.processus) && !this.arretVoulu && (this.processus.exitCode !== null || this.processus.signalCode !== null)
  }

  arreter() {
    this.arretVoulu = true
    if (this.processus && this.processus.exitCode === null) {
      this.processus.kill()
      this.journal.ecrire('Serveur arrêté.')
    }
    rmSync(this.fichierPid, { force: true })
  }

  finDuJournal() {
    return `${dernieresLignes(this.fichierJournal, 12)}\n\nJournal complet : ${this.fichierJournal}`
  }

  async messageEchec() {
    const postgres = await etatPostgres()
    const conseil = postgres && postgres !== 'RUNNING'
      ? `Le service PostgreSQL est arrêté : démarrez-le (Services Windows), puis relancez HomeBank.\n\n`
      : ''
    return `Le serveur HomeBank s'est arrêté au démarrage.\n\n${conseil}${this.finDuJournal()}`
  }
}

/** État du service PostgreSQL local (RUNNING, STOPPED…), null s'il n'y en a pas. */
function etatPostgres() {
  return new Promise(resolve => {
    execFile('sc.exe', ['query', 'type=', 'service', 'state=', 'all'], { windowsHide: true }, (erreur, sortie) => {
      if (erreur) return resolve(null)
      const bloc = sortie.split(/\r?\n\r?\n/).find(b => /SERVICE_NAME:\s*postgresql/i.test(b))
      resolve(bloc?.match(/STATE\s*:\s*\d+\s+(\w+)/)?.[1] ?? null)
    })
  })
}
