/**
 * Détection du format d'un relevé à importer (page Import), d'après son
 * contenu plutôt que son extension ou un choix de l'utilisateur : il n'a plus
 * à indiquer CSV ou QIF, et un relevé mal nommé (« releve.txt ») passe quand
 * même.
 *
 * Seul le début du fichier est lu (HEAD_BYTES), décodé comme le fait le
 * backend (voir ValeursReleve#decodeImportedText : UTF-16 si une marque
 * d'ordre des octets l'annonce, sinon UTF-8, les octets Windows-1252 isolés
 * devenant des caractères de remplacement sans gêner la détection).
 */

/** Taille lue pour détecter le format : l'en-tête d'un QIF est sur sa première ligne. */
export const HEAD_BYTES = 8 * 1024

/**
 * En-tête de section QIF, en début de ligne (blancs et marque BOM tolérés) :
 * « !Type:Bank », « !Type:CCard », « !Account », « !Option:AutoSwitch »…
 * Le backend lit les opérations dans ces sections (voir LecteurQif) ; une
 * ligne de CSV ne commence jamais ainsi.
 */
const QIF_SECTION_HEADER = /^\s*!(type|account|option|clear)\b/im

/** Relevé OFX (SGML ou XML), non pris en charge par l'import. */
const OFX_MARKER = /OFXHEADER|<OFX>/i

/** Signatures de fichiers non textuels courants : PDF, ZIP (Excel .xlsx, .ods). */
const BINARY_SIGNATURES = ['%PDF', 'PK\u0003\u0004']

function looksBinary(head) {
  return head.includes('\u0000') || BINARY_SIGNATURES.some(signature => head.startsWith(signature))
}

/** Texte du début du fichier, décodé comme le backend décode le fichier entier. */
export function decodeFileHead(bytes) {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes.subarray(2))
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes.subarray(2))
  return new TextDecoder('utf-8').decode(bytes)
}

/**
 * Format d'un relevé d'après le début de son texte :
 * - « qif » : au moins un en-tête de section QIF ;
 * - « ofx » : relevé OFX, à refuser avec un message dédié ;
 * - « binary » : fichier non textuel (Excel, PDF, image…), à refuser ;
 * - « csv » sinon : tout autre texte est lu comme un CSV, le backend
 *   signalant ligne par ligne ce qu'il ne comprend pas.
 */
export function detectImportFormat(head) {
  if (looksBinary(head)) return 'binary'
  if (QIF_SECTION_HEADER.test(head)) return 'qif'
  if (OFX_MARKER.test(head)) return 'ofx'
  return 'csv'
}

/** Formats que l'import sait lire (voir ImportAPI). */
export function isImportableFormat(format) {
  return format === 'csv' || format === 'qif'
}

/** Libellé affiché du format détecté. */
export function importFormatLabel(format) {
  return format === 'qif' ? 'QIF' : 'CSV'
}

/** Lit le début du fichier et en détecte le format (voir detectImportFormat). */
export async function readImportFormat(file) {
  const buffer = await file.slice(0, HEAD_BYTES).arrayBuffer()
  return detectImportFormat(decodeFileHead(new Uint8Array(buffer)))
}
