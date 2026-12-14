import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
// Polices livrées avec l'appli (avant : Google Fonts à chaque ouverture) :
// aucune requête vers Google, affichage identique hors ligne, et plus de
// changement de police visible le temps de leur téléchargement. Inter avec
// son axe de taille optique, comme la version Google utilisée jusqu'ici.
import '@fontsource-variable/inter/opsz.css'
import '@fontsource-variable/sora/wght.css'
import './style.css'
import { vDialog } from './directives/dialog'
import { vGridNav } from './directives/gridNav'
import { vRowNav } from './directives/rowNav'
import SingleWindowNotice from './components/SingleWindowNotice.vue'
import { startSingleWindow } from './services/singleWindow'

// Une seule fenêtre active (voir services/singleWindow.js) : l'appli n'est
// montée que dans celle-ci ; une autre fenêtre affiche un écran d'attente.
let mounted = null
let appWasMounted = false

function mountApp() {
  mounted = createApp(App)
    .use(router)
    .directive('dialog', vDialog)
    .directive('grid-nav', vGridNav)
    .directive('row-nav', vRowNav)
  mounted.mount('#app')
  appWasMounted = true
}

function unmountCurrent() {
  mounted?.unmount()
  mounted = null
}

function startWithSingleWindow() {
  const singleWindow = startSingleWindow({
    onActive() {
      // Main reprise après l'avoir perdue : rechargement, pour repartir de
      // données à jour (l'autre fenêtre a pu les modifier entre-temps).
      if (appWasMounted) {
        location.reload()
        return
      }
      unmountCurrent()
      mountApp()
    },
    onInactive() {
      unmountCurrent()
      mounted = createApp(SingleWindowNotice, { onTakeOver: () => singleWindow.takeOver() })
      mounted.mount('#app')
    }
  })
}

// Démo web : pas de verrou de fenêtre (page hébergée dans un cadre, données en mémoire).
if (import.meta.env.MODE === 'demo-web') mountApp()
else startWithSingleWindow()
