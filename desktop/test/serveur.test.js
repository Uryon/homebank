// Commande du serveur et configuration de l'application de bureau (node --test, dans desktop/).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { FICHIER_CONFIGURATION, lireConfiguration, PORT_SERVEUR } from '../src/configuration.js'
import { argumentsServeur, NOM_CACHE_AOT } from '../src/serveur.js'

function ressources(configuration) {
  const dossier = mkdtempSync(path.join(tmpdir(), 'homebank-bureau-'))
  writeFileSync(path.join(dossier, FICHIER_CONFIGURATION), JSON.stringify(configuration))
  return dossier
}

test('vraie application : port dédié, PDF et journaux dans le dossier du projet', () => {
  const config = lireConfiguration(ressources({ racine: 'G:\\projet' }), {})
  assert.equal(config.demo, false)
  assert.equal(config.port, PORT_SERVEUR)
  assert.equal(config.dossierSortie, path.join('G:\\projet', 'export', 'sortie'))
  assert.equal(config.dossierJournaux, path.join('G:\\projet', 'logs'))
})

test('vraie application : PDF et sauvegardes dans le dossier de EXPORT_DOSSIER_SORTIE', () => {
  const config = lireConfiguration(ressources({ racine: 'G:\\projet' }), { EXPORT_DOSSIER_SORTIE: 'G:\\Finances\\HomeBank' })
  assert.equal(config.dossierSortie, 'G:\\Finances\\HomeBank')
  assert.ok(argumentsServeur(config).includes('--export.dossier-sortie=G:\\Finances\\HomeBank'))
  assert.equal(config.dossierJournaux, path.join('G:\\projet', 'logs'))
})

test('démonstration : jamais le dossier de EXPORT_DOSSIER_SORTIE', () => {
  const config = lireConfiguration(ressources({ racine: 'G:\\projet', demo: { port: 18090, dossierSortie: 'D:\\s', dossierJournaux: 'D:\\l' } }), { EXPORT_DOSSIER_SORTIE: 'G:\\Finances' })
  assert.equal(config.dossierSortie, 'D:\\s')
})

test('démonstration : port, sortie et journaux à part', () => {
  const config = lireConfiguration(ressources({ racine: 'G:\\projet', demo: { port: 18090, dossierSortie: 'D:\\s', dossierJournaux: 'D:\\l' } }))
  assert.equal(config.demo, true)
  assert.equal(config.port, 18090)
  assert.equal(config.dossierSortie, 'D:\\s')
  assert.equal(config.dossierJournaux, 'D:\\l')
})

test('arguments du serveur : contexte précalculé, interface, sortie, sans profil test', () => {
  const dossier = ressources({ racine: 'G:\\projet' })
  const args = argumentsServeur(lireConfiguration(dossier, {}))
  assert.ok(args.includes('-Dspring.aot.enabled=true'))
  assert.ok(args.includes(`--server.port=${PORT_SERVEUR}`))
  assert.ok(args.includes(`--homebank.interface.dossier=${path.join(dossier, 'interface')}`))
  assert.ok(args.includes(`--export.dossier-sortie=${path.join('G:\\projet', 'export', 'sortie')}`))
  assert.ok(!args.some(a => a.startsWith('--spring.profiles.active')))
  // Pas de cache AOT construit : la JVM démarre sans.
  assert.ok(!args.some(a => a.startsWith('-XX:AOTCache=')))
})

test('arguments du serveur : cache AOT utilisé s\'il existe, profil test en démonstration', () => {
  const dossier = ressources({ racine: 'G:\\projet', demo: { port: 18090 } })
  const cache = path.join(dossier, NOM_CACHE_AOT)
  writeFileSync(cache, '')
  const args = argumentsServeur(lireConfiguration(dossier), { cacheAot: cache })
  assert.ok(args.includes(`-XX:AOTCache=${cache}`))
  assert.ok(args.includes('--spring.profiles.active=test'))
  // Options de la JVM avant -jar, arguments de l'application après.
  assert.ok(args.indexOf(`-XX:AOTCache=${cache}`) < args.indexOf('-jar'))
})
