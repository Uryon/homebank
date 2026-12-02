import { watch } from 'vue'

/**
 * Appelle `callback` quand `isFailed` repasse de vrai à faux : serveur de
 * nouveau joignable après le bandeau « Serveur injoignable » d'App.vue, dont
 * le nouvel essai ne recharge que le cache partagé (dataStore). Une page qui
 * charge ses propres données (ex : rapports du tableau de bord) les recharge
 * ainsi d'elle-même, au lieu d'afficher jusqu'au prochain changement de page
 * des valeurs vides prises pour de vraies données. Arrêté avec le composant
 * qui l'appelle pendant son setup.
 */
export function onReconnect(isFailed, callback) {
  return watch(isFailed, (failed, wasFailed) => {
    if (wasFailed && !failed) callback()
  })
}
