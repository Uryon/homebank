/**
 * Validateurs d'événements pour defineEmits (vérifiés par Vue en
 * développement seulement). Dans un module à part : defineEmits est remonté
 * hors du setup à la compilation et ne peut pas référencer une variable locale.
 */

/** Élément de liste émis par une ligne (transaction, catégorie…) : doit porter son id. */
export function hasId(item) {
  return item?.id != null
}

/** Identifiant d'entité (compte, catégorie, transaction…). */
export function isId(value) {
  return Number.isInteger(value)
}

/** Identifiant, ou null quand le champ est vidé (ex : catégorie retirée). */
export function isOptionalId(value) {
  return value === null || isId(value)
}

/** Liste d'identifiants (sélection, transactions validées…). */
export function isIdList(value) {
  return Array.isArray(value) && value.every(isId)
}

/** Nombre fini, ou null quand le champ est vide (montant, mois, année). */
export function isOptionalNumber(value) {
  return value === null || Number.isFinite(value)
}

/** Texte saisi (éventuellement vide). */
export function isString(value) {
  return typeof value === 'string'
}

/** Pour un événement sans donnée : Vue appelle le validateur sans argument. */
export function noPayload(...args) {
  return args.length === 0
}
