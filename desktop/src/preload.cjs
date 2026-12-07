/**
 * Pont entre l'interface et l'application de bureau : seule fonction exposée,
 * l'export PDF du tableau de bord (voir frontend/src/services/dashboardExport.js).
 * Hors de l'application (navigateur, serveur de développement), l'objet
 * n'existe pas et l'interface passe par le serveur.
 */
const { contextBridge, ipcRenderer } = require('electron')

// Thème retenu par l'application (voir main.js), posé avant les scripts de la
// page s'il n'y en a pas encore à cette adresse (index.html le lit aussitôt).
const CLE_THEME = 'homebank-theme'
const themeRetenu = process.argv.find(argument => argument.startsWith('--homebank-theme='))?.split('=')[1]
try {
  if (themeRetenu && !localStorage.getItem(CLE_THEME)) localStorage.setItem(CLE_THEME, themeRetenu)
} catch {
  // Stockage indisponible : thème clair par défaut.
}

contextBridge.exposeInMainWorld('homebankBureau', {
  exporterTableauDeBord: () => ipcRenderer.invoke('exporter-tableau-de-bord')
})
