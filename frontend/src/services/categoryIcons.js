import { categoriesById } from './sharedData'
import { categoryIconPrefix } from './categories'

/**
 * Préfixe d'icône (emoji + espace) d'une catégorie désignée par son id, lu
 * dans le cache partagé des catégories (index par id recalculé seulement
 * quand la liste change, voir sharedData.js). Pour les tableaux qui ne reçoivent que des ids de
 * catégorie (rapports du tableau de bord).
 */
export function useCategoryIconPrefix() {
  return (categoryId) => categoryIconPrefix(categoriesById.value.get(categoryId)?.icon)
}
