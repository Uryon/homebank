import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Démo web (npm run build:demo-web) : interface seule, chemins relatifs (page
// hébergée dans un sous-dossier), données enregistrées copiées depuis demo-web/
// (voir scripts/enregistrer-demo-web.mjs et src/demo/fauxServeur.js).
const DEMO_WEB_DESCRIPTION = 'Démo en ligne de HomeBank, application de gestion de budget personnel, '
  + 'avec des données fictives : tableau de bord, comptes, transactions, catégories, tiers et prêts. '
  + 'On peut tout essayer (saisir, catégoriser, valider) : soldes et graphiques suivent, '
  + 'et les modifications sont oubliées au rechargement de la page.'

/** Description de la page hébergée (balise claude:search, juste après le titre). */
const demoWebDescription = {
  name: 'demo-web-description',
  transformIndexHtml: html => html.replace('</title>', `</title>\n    <meta name="claude:search" content="${DEMO_WEB_DESCRIPTION}">`)
}

const DEMO_WEB = {
  base: './',
  publicDir: 'demo-web',
  build: { outDir: 'dist-demo-web' }
}

export default defineConfig(({ mode }) => ({
  ...(mode === 'demo-web' ? DEMO_WEB : {}),
  plugins: mode === 'demo-web' ? [vue(), demoWebDescription] : [vue()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    // Modules de l'appli et du tableau de bord (page d'accueil) transformés
    // dès le démarrage de Vite, pendant que le serveur Spring démarre :
    // premier affichage 709 -> 456 ms mesurés, au lieu de les transformer à
    // la première demande.
    warmup: {
      clientFiles: ['./src/main.js', './src/views/Dashboard.vue']
    },
    proxy: {
      '/api': {
        // 127.0.0.1 plutôt que localhost : pas d'essai IPv6 (::1) avant
        // chaque connexion, notamment pendant le démarrage du serveur.
        target: 'http://127.0.0.1:8080',
        changeOrigin: true
      }
    }
  },
  test: {
    // npm run test:coverage : couverture de src/, transmise à Sonar
    // (sonar.javascript.lcov.reportPaths dans sonar-project.properties).
    coverage: {
      include: ['src/**/*.{js,vue}'],
      exclude: ['src/**/*.test.js', 'src/test/**'],
      reporter: ['text-summary', 'lcov']
    }
  }
}))
