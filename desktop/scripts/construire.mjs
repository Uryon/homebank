// Construit l'application de bureau HomeBank (desktop/out/HomeBank-win32-x64)
// et son raccourci dans le menu Démarrer :
//   npm run construire            (dans desktop/)
//   npm run construire -- --demo  (version de démonstration, voir plus bas)
//
// À relancer après chaque modification du code : contrairement à
// HomeBank.vbs, l'application ne compile rien au lancement (c'est ce qui la
// rend rapide à démarrer).
//
// Étapes :
// 1. interface compilée (frontend/dist) ;
// 2. serveur compilé avec son contexte Spring précalculé (mvn -Papplication,
//    dans backend/target-application : target/ n'est pas touché) ;
// 3. fenêtre Electron empaquetée (HomeBank.exe, icône de l'appli) ;
// 4. ressources : Java 25 réduit aux modules utiles (jlink, gardé en cache
//    tant que le JDK ne change pas), serveur extrait, interface ;
// 5. cache AOT de Java : démarrage d'entraînement du serveur, qui lit les
//    données d'une ouverture de l'appli puis s'arrête (voir
//    config.EntrainementDemarrage). Uniquement des lectures ; il applique
//    toutefois, comme tout démarrage, les migrations Flyway en attente ;
// 6. raccourci « HomeBank » dans le menu Démarrer (celui du lanceur
//    HomeBank.vbs devient « HomeBank (ancien lanceur) ») ; seul : --raccourci.
//
// --demo : profil Spring « test » (base H2 en mémoire, données de
// démonstration), port 18090, PDF et journaux dans out/demo-donnees. Sans
// raccourci. Ne touche ni la vraie base ni le dossier synchronisé.
//
// JDK 25 ou plus récent requis (cache AOT) : HOMEBANK_JDK, sinon le plus
// récent de C:\Program Files\Eclipse Adoptium.

import { spawn, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { packager } from '@electron/packager'
import { FICHIER_CONFIGURATION, lireConfiguration } from '../src/configuration.js'
import { argumentsServeur, NOM_CACHE_AOT, NOM_JAR } from '../src/serveur.js'

const DESKTOP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RACINE = path.resolve(DESKTOP, '..')
const FRONTEND = path.join(RACINE, 'frontend')
const BACKEND = path.join(RACINE, 'backend')
const DEMO = process.argv.includes('--demo')
const SORTIE = path.join(DESKTOP, 'out', DEMO ? 'demo' : '')
const NOM_APPLICATION = 'HomeBank'
const DOSSIER_APPLICATION = path.join(SORTIE, `${NOM_APPLICATION}-win32-x64`)
const RESSOURCES = path.join(DOSSIER_APPLICATION, 'resources')
const DONNEES_DEMO = path.join(DESKTOP, 'out', 'demo-donnees')
const PORT_DEMO = 18090
const DELAI_ENTRAINEMENT_MS = 5 * 60_000

/**
 * Modules de Java gardés : java.se (dont java.desktop, utilisé par Spring),
 * plus les jeux de caractères des relevés (Windows-1252), les formats
 * français, et ce que demandent Hibernate, Tomcat et le pilote PostgreSQL.
 */
const MODULES_JAVA = ['java.se', 'jdk.unsupported', 'jdk.charsets', 'jdk.localedata', 'jdk.zipfs',
  'jdk.management', 'jdk.crypto.cryptoki', 'jdk.naming.dns', 'jdk.net']

function etape(message) {
  console.log(`\n=== ${message}`)
}

/** Lance une commande et attend sa fin ; échec si son code de sortie n'est pas 0. */
function executer(commande, args, options = {}) {
  return new Promise((resolve, reject) => {
    const processus = spawn(commande, args, { stdio: 'inherit', windowsHide: true, ...options })
    processus.once('error', reject)
    processus.once('exit', code => code === 0 ? resolve() : reject(new Error(`${commande} ${args.join(' ')} : code ${code}`)))
  })
}

/**
 * Vrai si cette application tourne (fichiers verrouillés). Reconnue par son
 * dossier : le logiciel HomeBank de gethomebank.org s'appelle aussi HomeBank.exe.
 */
function applicationOuverte() {
  const sortie = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `@(Get-Process ${NOM_APPLICATION} -ErrorAction SilentlyContinue | Where-Object { $_.Path -like ($env:HB_DOSSIER + '*') }).Count`],
  { encoding: 'utf8', env: { ...process.env, HB_DOSSIER: DOSSIER_APPLICATION } })
  return Number(sortie.trim()) > 0
}

/** JDK 25+ : HOMEBANK_JDK, sinon le plus récent d'Eclipse Adoptium. */
function trouverJdk() {
  const candidats = []
  if (process.env.HOMEBANK_JDK) candidats.push(process.env.HOMEBANK_JDK)
  const adoptium = path.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Eclipse Adoptium')
  if (existsSync(adoptium)) {
    candidats.push(...readdirSync(adoptium)
      .filter(nom => /^jdk-\d+/.test(nom))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map(nom => path.join(adoptium, nom)))
  }
  for (const jdk of candidats) {
    const version = Number(lireVersionJava(jdk)?.split('.')[0])
    if (version >= 25 && existsSync(path.join(jdk, 'bin', 'jlink.exe'))) return jdk
  }
  throw new Error('JDK 25 ou plus récent introuvable : installez-le, ou indiquez son dossier dans HOMEBANK_JDK.')
}

function lireVersionJava(dossierJava) {
  try {
    return readFileSync(path.join(dossierJava, 'release'), 'utf8').match(/JAVA_VERSION="([^"]+)"/)?.[1]
  } catch {
    return null
  }
}

/** Java réduit, refait seulement si le JDK ou la liste des modules change (~20 s). */
async function javaReduit(jdk) {
  const signature = `${lireVersionJava(jdk)}|${MODULES_JAVA.join(',')}`
  const cache = path.join(DESKTOP, 'out', 'cache-java')
  const temoin = path.join(DESKTOP, 'out', 'cache-java.signature')
  if (!existsSync(cache) || !existsSync(temoin) || readFileSync(temoin, 'utf8') !== signature) {
    rmSync(cache, { recursive: true, force: true })
    await executer(path.join(jdk, 'bin', 'jlink.exe'), [
      '--add-modules', MODULES_JAVA.join(','),
      '--strip-debug', '--no-header-files', '--no-man-pages', '--compress=zip-6',
      '--output', cache
    ])
    writeFileSync(temoin, signature)
  }
  cpSync(cache, path.join(RESSOURCES, 'runtime'), { recursive: true })
}

async function construireInterface() {
  etape('Interface (frontend/dist)')
  await executer(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { cwd: FRONTEND })
}

async function construireServeur() {
  etape(`Serveur (backend/target-application, contexte Spring précalculé${DEMO ? ' pour le profil test' : ''})`)
  const args = ['-q', '-Papplication', '-Dmaven.test.skip=true']
  if (DEMO) args.push('-Dspring-boot.aot.jvmArguments=-Dspring.profiles.active=test')
  // clean (de target-application seulement) : le contexte précalculé d'une
  // construction précédente laissait ses classes, et une version de
  // démonstration suivie d'une vraie démarrait en profil test (vérifié).
  // mvn est un script .cmd : lancé par cmd.
  await executer('cmd.exe', ['/d', '/c', 'mvn', ...args, 'clean', 'package'], { cwd: BACKEND })
}

async function empaqueter() {
  etape('Fenêtre Electron (HomeBank.exe)')
  await packager({
    dir: DESKTOP,
    out: SORTIE,
    name: NOM_APPLICATION,
    executableName: NOM_APPLICATION,
    platform: 'win32',
    arch: 'x64',
    icon: path.join(FRONTEND, 'public', 'favicon.ico'),
    asar: true,
    overwrite: true,
    prune: true,
    ignore: [/^\/out($|\/)/, /^\/scripts($|\/)/, /^\/test($|\/)/],
    win32metadata: {
      CompanyName: NOM_APPLICATION,
      FileDescription: NOM_APPLICATION,
      ProductName: NOM_APPLICATION,
      InternalName: NOM_APPLICATION
    }
  })
}

async function preparerRessources(jdk) {
  etape('Ressources : Java réduit, serveur, interface')
  await javaReduit(jdk)
  const dossierServeur = path.join(RESSOURCES, 'serveur')
  await executer(path.join(RESSOURCES, 'runtime', 'bin', 'java.exe'), [
    '-Djarmode=tools', '-jar', path.join(BACKEND, 'target-application', NOM_JAR),
    'extract', '--destination', dossierServeur
  ])
  cpSync(path.join(FRONTEND, 'dist'), path.join(RESSOURCES, 'interface'), { recursive: true })
  cpSync(path.join(RACINE, 'export', 'annotation-pdf.mjs'), path.join(RESSOURCES, 'annotation-pdf.mjs'))
  const configuration = { racine: RACINE }
  if (DEMO) {
    configuration.demo = {
      port: PORT_DEMO,
      dossierSortie: path.join(DONNEES_DEMO, 'sortie'),
      dossierJournaux: path.join(DONNEES_DEMO, 'logs')
    }
    mkdirSync(configuration.demo.dossierJournaux, { recursive: true })
  }
  writeFileSync(path.join(RESSOURCES, FICHIER_CONFIGURATION), JSON.stringify(configuration, null, 2))
}

/**
 * Démarrage d'entraînement avec les arguments mêmes de l'application (le cache
 * n'est utilisé qu'avec le même classpath), sur un port libre au hasard : il
 * peut tourner pendant que l'application ou IntelliJ occupent leur port.
 */
async function entrainerCacheAot() {
  etape('Cache AOT de Java (démarrage d\'entraînement)')
  const config = { ...lireConfiguration(RESSOURCES), port: 0 }
  const cache = path.join(config.dossierServeur, NOM_CACHE_AOT)
  const journal = path.join(SORTIE, 'entrainement.log')
  const args = [
    `-XX:AOTCacheOutput=${cache}`,
    ...argumentsServeur(config, { cacheAot: cache }),
    '--homebank.entrainement-demarrage=true'
  ]
  const debut = Date.now()
  const sortie = openSync(journal, 'w')
  try {
    await Promise.race([
      executer(config.java, args, { cwd: BACKEND, stdio: ['ignore', sortie, sortie] }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('délai dépassé')), DELAI_ENTRAINEMENT_MS))
    ])
  } catch (erreur) {
    rmSync(cache, { force: true })
    console.warn(`ATTENTION : cache AOT non créé (${erreur.message}) ; l'application démarrera sans, plus lentement. Journal : ${journal}`)
    return
  }
  console.log(`Cache créé en ${((Date.now() - debut) / 1000).toFixed(0)} s (journal : ${journal}).`)
}

/**
 * Raccourci « HomeBank » du menu Démarrer vers l'application. Celui du
 * lanceur HomeBank.vbs portait ce nom : il est gardé en secours sous
 * « HomeBank (ancien lanceur) » (deux « HomeBank » faisaient lancer l'ancien
 * par erreur, vérifié). Un raccourci d'une construction précédente
 * (« HomeBank (application) ») est retiré.
 */
function creerRaccourci() {
  etape('Raccourci du menu Démarrer')
  const programmes = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  const script = [
    '$shell = New-Object -ComObject WScript.Shell',
    '$actuel = Join-Path $env:HB_PROGRAMMES "HomeBank.lnk"',
    'if ((Test-Path $actuel) -and ($shell.CreateShortcut($actuel).Arguments -like "*HomeBank.vbs*")) {',
    '  Move-Item -Force $actuel (Join-Path $env:HB_PROGRAMMES "HomeBank (ancien lanceur).lnk") }',
    'Remove-Item -ErrorAction SilentlyContinue (Join-Path $env:HB_PROGRAMMES "HomeBank (application).lnk")',
    '$raccourci = $shell.CreateShortcut($actuel)',
    '$raccourci.TargetPath = $env:HB_CIBLE',
    '$raccourci.WorkingDirectory = $env:HB_DOSSIER',
    '$raccourci.Description = "HomeBank"',
    '$raccourci.Save()',
    '$actuel'
  ].join('\n')
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, HB_PROGRAMMES: programmes, HB_CIBLE: path.join(DOSSIER_APPLICATION, `${NOM_APPLICATION}.exe`), HB_DOSSIER: DOSSIER_APPLICATION },
    stdio: 'inherit'
  })
}

async function construire() {
  if (process.argv.includes('--raccourci')) return creerRaccourci()
  const debut = Date.now()
  if (applicationOuverte()) throw new Error('HomeBank est ouvert : fermez-le avant de reconstruire l\'application.')
  const jdk = trouverJdk()
  console.log(`JDK : ${jdk}`)
  await construireInterface()
  await construireServeur()
  await empaqueter()
  await preparerRessources(jdk)
  await entrainerCacheAot()
  if (!DEMO) creerRaccourci()
  console.log(`\nApplication construite en ${Math.round((Date.now() - debut) / 1000)} s : ${path.join(DOSSIER_APPLICATION, `${NOM_APPLICATION}.exe`)}`)
}

construire().catch(erreur => {
  console.error(`\nÉCHEC : ${erreur.message}`)
  process.exitCode = 1
})
