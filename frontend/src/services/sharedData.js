import { computed, onMounted } from 'vue'
import { dataStore } from './dataStore'
import { flattenCategories } from './categories'
import { alertApiError } from './errors'

/*
 * Index du cache partagé (voir dataStore.js), calculés une seule fois pour
 * toute l'application quand la liste concernée change, au lieu d'être
 * recalculés par chaque page qui en a besoin. Jamais refaits à la frappe.
 */

/** Comptes par id. */
export const accountsById = computed(() => new Map(dataStore.state.accounts.map(a => [a.id, a])))

/** Catégories par id. */
export const categoriesById = computed(() => new Map(dataStore.state.categories.map(c => [c.id, c])))

/** Catégories à plat { id, label, type, selectable }, pour les autocomplétions (voir flattenCategories). */
export const flatCategories = computed(() => flattenCategories(dataStore.state.categories))

/** Libellé complet (« Parent : Enfant », icône comprise) par id de catégorie. */
export const categoryLabelById = computed(() => new Map(flatCategories.value.map(c => [c.id, c.label])))

/**
 * Montage d'une page qui lit le cache partagé : attend le premier chargement
 * (instantané si le préchargement de l'application est terminé), affiche
 * l'erreur s'il échoue, relance une revalidation silencieuse en arrière-plan
 * (données modifiées ailleurs depuis), puis appelle `onReady`.
 */
export function useSharedDataOnMount(onReady, { revalidate = true } = {}) {
  onMounted(async () => {
    try {
      await dataStore.ensureLoaded()
    } catch (e) {
      alertApiError('Erreur lors du chargement des données', e)
      return
    }
    if (revalidate) dataStore.revalidate()
    onReady?.()
  })
}
