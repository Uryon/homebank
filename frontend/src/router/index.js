import { createMemoryHistory, createRouter, createWebHistory } from 'vue-router'

// Pages chargées à la demande : chacune devient un fichier JS séparé, et
// Chart.js (tableau de bord, prêts) n'est plus téléchargé pour les autres pages.
const routes = [
    { path: '/', name: 'dashboard', component: () => import('../views/Dashboard.vue'), meta: { title: 'Tableau de bord' } },
    { path: '/accounts', name: 'accounts', component: () => import('../views/Accounts.vue'), meta: { title: 'Comptes' } },
    { path: '/transactions', name: 'transactions', component: () => import('../views/Transactions.vue'), meta: { title: 'Transactions' } },
    { path: '/transactions/periodiques', name: 'transactions-periodic-suggestions', component: () => import('../views/TransactionsPeriodicSuggestions.vue'), meta: { title: 'Transactions périodiques' } },
    { path: '/transactions/doublons', name: 'transactions-duplicates', component: () => import('../views/TransactionsDuplicates.vue'), meta: { title: 'Doublons' } },
    { path: '/categories', name: 'categories', component: () => import('../views/Categories.vue'), meta: { title: 'Catégories' } },
    { path: '/payees', name: 'payees', component: () => import('../views/Payees.vue'), meta: { title: 'Tiers' } },
    { path: '/loans', name: 'loans', component: () => import('../views/Loans.vue'), meta: { title: 'Prêts' } },
    { path: '/import', name: 'import', component: () => import('../views/ImportView.vue'), meta: { title: 'Importer' } },
    { path: '/guide', name: 'guide', component: () => import('../views/Guide.vue'), meta: { title: 'Comment ça marche' } },
    // Toute autre adresse : page « introuvable » plutôt qu'une zone principale vide.
    { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('../views/NotFound.vue'), meta: { title: 'Page introuvable' } }
]

const router = createRouter({
    // Démo web : page hébergée dans un cadre dont l'adresse ne peut pas
    // changer ; navigation gardée en mémoire.
    history: import.meta.env.MODE === 'demo-web' ? createMemoryHistory() : createWebHistory(),
    routes,
    // Nouvelle page : en haut (sinon elle s'ouvrait défilée comme la précédente,
    // ex. clic sur un montant en bas du tableau de bord). Retour arrière : position
    // retrouvée. Simple changement de paramètres sur la même page : pas de saut.
    scrollBehavior(to, from, savedPosition) {
        if (savedPosition) return savedPosition
        if (to.path === from.path) return false
        return { top: 0 }
    }
})

// Titre de l'onglet du navigateur propre à chaque page (repérage parmi plusieurs onglets, historique).
router.afterEach((to) => {
    document.title = to.meta.title ? `${to.meta.title} · HomeBank` : 'HomeBank'
})

export default router
