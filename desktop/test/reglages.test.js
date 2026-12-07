import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ecrireReglages, lireReglages, placementFenetre } from '../src/reglages.js'

const dossier = mkdtempSync(path.join(tmpdir(), 'homebank-reglages-'))
const ECRAN_PRINCIPAL = { x: 0, y: 0, width: 1920, height: 1040 }
const ECRAN_DROITE = { x: 1920, y: 0, width: 2560, height: 1400 }

test('premier lancement : valeurs par défaut, fenêtre agrandie', () => {
  const reglages = lireReglages(path.join(dossier, 'absent.json'))
  assert.deepEqual(reglages, { theme: 'light', fenetre: null, zoom: 0 })
  assert.deepEqual(placementFenetre(reglages.fenetre, [ECRAN_PRINCIPAL]), { bounds: null, maximisee: true })
})

test('réglages enregistrés puis relus à l\'identique', () => {
  const fichier = path.join(dossier, 'aller-retour.json')
  const reglages = { theme: 'dark', fenetre: { x: 100, y: 50, width: 1200, height: 800, maximisee: false }, zoom: 1 }
  ecrireReglages(fichier, reglages)
  assert.deepEqual(lireReglages(fichier), reglages)
})

test('ancien fichier (thème seul) et valeurs invalides : défauts, zoom borné', () => {
  const fichier = path.join(dossier, 'invalide.json')
  writeFileSync(fichier, JSON.stringify({ theme: 'rose', fenetre: { x: 'a', y: 0, width: 10, height: 10 }, zoom: 42 }))
  assert.deepEqual(lireReglages(fichier), { theme: 'light', fenetre: null, zoom: 3 })
  writeFileSync(fichier, 'pas du JSON')
  assert.equal(lireReglages(fichier).theme, 'light')
})

test('fenêtre trop petite agrandie au minimum utilisable', () => {
  const fichier = path.join(dossier, 'petite.json')
  writeFileSync(fichier, JSON.stringify({ fenetre: { x: 0, y: 0, width: 300, height: 200 } }))
  assert.deepEqual(lireReglages(fichier).fenetre, { x: 0, y: 0, width: 800, height: 600, maximisee: false })
})

test('fenêtre replacée là où elle était, agrandie ou non, y compris sur un second écran', () => {
  const fenetre = { x: 2000, y: 100, width: 1400, height: 900, maximisee: true }
  assert.deepEqual(placementFenetre(fenetre, [ECRAN_PRINCIPAL, ECRAN_DROITE]),
    { bounds: { x: 2000, y: 100, width: 1400, height: 900 }, maximisee: true })
})

test('écran débranché ou fenêtre presque hors champ : agrandie sur l\'écran principal', () => {
  const surEcranDebranche = { x: 2000, y: 100, width: 1400, height: 900, maximisee: false }
  assert.deepEqual(placementFenetre(surEcranDebranche, [ECRAN_PRINCIPAL]), { bounds: null, maximisee: true })
  const presqueHorsChamp = { x: 1850, y: 100, width: 1000, height: 800, maximisee: false }
  assert.deepEqual(placementFenetre(presqueHorsChamp, [ECRAN_PRINCIPAL]), { bounds: null, maximisee: true })
})
