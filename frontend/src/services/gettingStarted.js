import { pluralize } from './format'
import { routeAction } from './routeActions'

/**
 * Carte « Bien démarrer » du tableau de bord : les premières étapes, cochées
 * d'après les données (un compte, des catégories, des opérations, toutes
 * classées). Elle disparaît quand tout est fait, ou quand l'utilisateur la
 * masque (choix mémorisé dans le navigateur).
 */

export const GETTING_STARTED_STORAGE_KEY = 'homebank.bienDemarrer.masquee'

/** Étapes de démarrage, avec leur état et les liens pour les faire. */
export function gettingStartedSteps({ accountCount, categoryCount, transactionCount, uncategorizedCount }) {
  return [
    {
      key: 'account',
      title: 'Créer votre premier compte',
      text: 'Compte courant, livret, carte de crédit… avec son solde de départ.',
      done: accountCount > 0,
      links: [{ label: 'Nouveau compte', to: routeAction('/accounts', 'new-account') }]
    },
    {
      key: 'categories',
      title: 'Préparer vos catégories',
      text: 'Elles servent à classer chaque opération. Partez des catégories courantes, à renommer ou supprimer ensuite.',
      done: categoryCount > 0,
      links: [
        { label: 'Créer les catégories courantes', to: routeAction('/categories', 'starter') },
        { label: 'Catégories', to: '/categories' }
      ]
    },
    {
      key: 'transactions',
      title: 'Ajouter vos opérations',
      text: 'Importez le relevé téléchargé depuis votre banque (CSV ou QIF), ou saisissez une opération à la main.',
      done: transactionCount > 0,
      links: [
        { label: 'Importer un relevé', to: '/import' },
        { label: 'Nouvelle transaction', to: routeAction('/transactions', 'new-transaction') }
      ]
    },
    {
      key: 'classify',
      title: 'Classer chaque opération',
      text: 'La catégorie du tiers est reprise automatiquement ; classez les opérations qui restent sans catégorie.',
      done: transactionCount > 0 && uncategorizedCount === 0,
      links: uncategorizedCount > 0
        ? [{ label: pluralize(uncategorizedCount, 'opération à classer', 'opérations à classer'), to: { path: '/transactions', query: { uncategorized: '1' } } }]
        : []
    }
  ]
}

export function isGettingStartedDismissed(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(GETTING_STARTED_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function dismissGettingStarted(storage = globalThis.localStorage) {
  try {
    storage?.setItem(GETTING_STARTED_STORAGE_KEY, '1')
  } catch {
    // Préférence d'affichage seulement : la carte reviendra au prochain chargement.
  }
}
