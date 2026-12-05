import { isImportableFormat } from './importFormat'
/**
 * Interprétation du résultat d'un import CSV/QIF (ImportResult côté backend :
 * imported, duplicates, skipped, errors) pour la notification affichée
 * après l'import (voir ImportView.vue).
 */
import { pluralize } from './format'

/** Nombre d'erreurs affichées d'emblée : au-delà, la liste est repliée (fichier entièrement mal formé). */
export const VISIBLE_ERRORS_LIMIT = 50

/**
 * Message et type de notification selon l'issue réelle de l'import, plutôt
 * qu'un « succès » systématique : un fichier au mauvais format (toutes les
 * lignes en erreur) ou déjà importé (que des doublons) doit se voir tout de suite.
 */
export function importOutcome(result) {
  const imported = Number(result?.imported || 0)
  const duplicates = Number(result?.duplicates || 0)
  const skipped = Number(result?.skipped || 0)

  // Toutes les lignes en erreur : là seulement, le format du fichier est en cause.
  if (imported === 0 && duplicates === 0 && skipped > 0) {
    return {
      type: 'error',
      message: `Aucune transaction importée : ${pluralize(skipped, 'ligne en erreur', 'lignes en erreur')}. Vérifiez le format du fichier.`
    }
  }
  // Relevé réimporté avec quelques lignes en erreur : le fichier est lisible.
  if (imported === 0 && skipped > 0) {
    return {
      type: 'warning',
      message: `Aucune nouvelle transaction : ${pluralize(duplicates, 'ligne déjà présente', 'lignes déjà présentes')}, ${pluralize(skipped, 'ligne en erreur', 'lignes en erreur')}.`
    }
  }
  if (skipped > 0) {
    return {
      type: 'warning',
      message: `${pluralize(imported, 'transaction importée', 'transactions importées')}, ${pluralize(skipped, 'ligne en erreur', 'lignes en erreur')}.`
    }
  }
  if (imported === 0 && duplicates > 0) {
    return {
      type: 'info',
      message: `Aucune nouvelle transaction : ${pluralize(duplicates, 'ligne déjà présente', 'lignes déjà présentes')}.`
    }
  }
  if (imported === 0) {
    // Fichier vide, en-tête seule ou fichier qui n'est pas un relevé (voir ServiceImport#reportFileWithoutOperation).
    return { type: 'warning', message: "Aucune transaction trouvée dans ce fichier : vérifiez qu'il s'agit bien d'un relevé CSV ou QIF." }
  }
  return { type: 'success', message: `${pluralize(imported, 'transaction importée', 'transactions importées')}.` }
}

/**
 * Taille maximale acceptée par le backend (spring.servlet.multipart.max-file-size
 * dans application.properties) : contrôlée avant l'envoi pour ne pas
 * transférer un gros fichier juste pour recevoir un refus (413).
 */
export const MAX_IMPORT_FILE_BYTES = 8 * 1024 * 1024

/** Taille lisible : « 12 Ko », « 3,4 Mo » (au moins 1 Ko pour un fichier non vide). */
export function formatFileSize(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} Ko`
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`
}

/**
 * Raison pour laquelle ce fichier ne peut pas être importé, ou null s'il est
 * acceptable. `format` : format détecté d'après son contenu (voir
 * services/importFormat.js), null s'il n'a pas pu être lu. Même contrôle pour
 * le sélecteur de fichier et le glisser-déposer.
 */
export function importFileProblem(file, format) {
  if (!file) return null
  if (file.size === 0) return 'Ce fichier est vide.'
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return `Fichier trop volumineux (${formatFileSize(file.size)}, maximum ${formatFileSize(MAX_IMPORT_FILE_BYTES)}) : vérifiez qu'il s'agit bien d'un relevé bancaire, ou découpez-le en plusieurs imports.`
  }
  if (format === 'ofx') {
    return "Les relevés OFX ne sont pas pris en charge : téléchargez plutôt votre relevé en CSV ou en QIF depuis votre banque."
  }
  if (format === 'binary') {
    return "Ce fichier n'est pas un relevé au format texte (fichier Excel, PDF… ?) : téléchargez votre relevé en CSV ou en QIF depuis votre banque."
  }
  if (!isImportableFormat(format)) return 'Ce fichier ne peut pas être lu.'
  return null
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

/**
 * Libellé de fraîcheur des données importées (page Import), à partir de la
 * date-heure ISO du dernier import réussi renvoyée par le backend :
 * « aujourd'hui à 14:45 », « hier à 09:12 », « il y a 12 jours (le 01/11/2026) ».
 * Null si aucun import n'a encore été fait.
 */
export function lastImportLabel(isoDateTime, now = new Date()) {
  if (!isoDateTime) return null
  const date = new Date(isoDateTime)
  if (Number.isNaN(date.getTime())) return null
  const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const days = Math.round((startOfDay(now) - startOfDay(date)) / MS_PER_DAY)
  if (days <= 0) return `aujourd'hui à ${time}`
  if (days === 1) return `hier à ${time}`
  return `il y a ${days} jours (le ${date.toLocaleDateString('fr-FR')})`
}

/**
 * Libellés des tuiles du résultat d'import, accordés au nombre réel
 * (« 1 importée », « 3 importées ») plutôt qu'en « importée(s) ».
 */
export function resultTileLabels(result) {
  const imported = Number(result?.imported) || 0
  const duplicates = Number(result?.duplicates) || 0
  return {
    imported: imported > 1 ? 'importées' : 'importée',
    duplicates: duplicates > 1 ? 'déjà présentes, ignorées' : 'déjà présente, ignorée',
    skipped: 'en erreur'
  }
}
