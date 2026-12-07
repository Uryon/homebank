// Annotation des PDF du tableau de bord, partagee par les deux exports :
// export-dashboard.mjs (Playwright, serveur de developpement) et
// l'application de bureau (desktop/src/exportPdf.js, copie de ce fichier dans
// ses ressources). pdf-lib est passe en parametre : ce fichier est charge
// depuis deux emplacements qui n'ont pas les memes node_modules.

/** Dates affichees dans le PDF : generation (maintenant) et dernier import de fichier (ISO local, ou vide). */
export function datesExport(dateDernierImportIso, maintenant = new Date()) {
  const format = { dateStyle: 'long', timeStyle: 'short' }
  return {
    dateGeneration: maintenant.toLocaleString('fr-FR', format),
    // LocalDateTime cote backend (pas de fuseau) : interprete en heure locale,
    // coherent avec dateGeneration (meme machine).
    dateDernierImport: dateDernierImportIso ? new Date(dateDernierImportIso).toLocaleString('fr-FR', format) : null
  }
}

/**
 * En-tete (date du dernier import, premiere page) et pied (date de generation,
 * numero de page) de chaque page.
 * @param {import('pdf-lib').PDFDocument} documentPdf
 * @param {{ StandardFonts: object, rgb: Function }} pdfLib
 * @param {{ dateDernierImport: string|null, dateGeneration: string, producteur: string }} textes
 */
export async function annoter(documentPdf, { StandardFonts, rgb }, { dateDernierImport, dateGeneration, producteur }) {
  const police = await documentPdf.embedFont(StandardFonts.Helvetica)
  const nombreTotalPages = documentPdf.getPageCount()
  documentPdf.getPages().forEach((p, i) => {
    const { width, height } = p.getSize()
    const taille = 8

    if (i === 0) {
      // Date du dernier import de fichier en haut de la premiere page, pour
      // la voir sans avoir a faire defiler (le pied de page ci-dessous,
      // present sur chaque page, garde lui la date de generation du PDF —
      // utile pour verifier une page isolee/imprimee).
      const texteEntete = dateDernierImport
        ? `Dernier import de fichier : ${dateDernierImport}`
        : 'Dernier import de fichier : aucun'
      p.drawText(texteEntete, { x: 24, y: height - 16, size: taille, font: police, color: rgb(0.55, 0.55, 0.55) })
    }

    // Page unique (PDF telephone) : pas de numero de page.
    const textePied = nombreTotalPages > 1
      ? `Genere le ${dateGeneration} — page ${i + 1}/${nombreTotalPages}`
      : `Genere le ${dateGeneration}`
    p.drawText(textePied, {
      x: Math.max(24, width - police.widthOfTextAtSize(textePied, taille) - 24),
      y: 18,
      size: taille,
      font: police,
      color: rgb(0.55, 0.55, 0.55)
    })
  })
  documentPdf.setTitle('Tableau de bord Homebank')
  documentPdf.setProducer(producteur)
  documentPdf.setCreationDate(new Date())
}
