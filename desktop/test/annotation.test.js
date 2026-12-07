// Annotation des PDF partagée avec export/export-dashboard.mjs (voir export/annotation-pdf.mjs).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib/dist/pdf-lib.esm.min.js'
import { annoter, datesExport } from '../../export/annotation-pdf.mjs'

test('dates : dernier import absent ou en heure locale', () => {
  const maintenant = new Date(2026, 11, 5, 22, 41)
  assert.deepEqual(datesExport('', maintenant), { dateGeneration: '5 décembre 2026 à 22:41', dateDernierImport: null })
  assert.equal(datesExport('2026-12-05T19:41:00', maintenant).dateDernierImport, '5 décembre 2026 à 19:41')
})

test('annotation : titre et producteur posés, pages conservées', async () => {
  const documentPdf = await PDFDocument.create()
  documentPdf.addPage(); documentPdf.addPage()
  await annoter(documentPdf, { StandardFonts, rgb }, { dateDernierImport: null, dateGeneration: '5 décembre 2026', producteur: 'test' })
  assert.equal(documentPdf.getPageCount(), 2)
  assert.equal(documentPdf.getTitle(), 'Tableau de bord Homebank')
  assert.equal(documentPdf.getProducer(), 'test')
})
