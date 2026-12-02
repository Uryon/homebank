import { nextTick, ref } from 'vue'
import { handleRowEnter, restoreFocusToRow } from './rowKeyboard'

/**
 * Édition en ligne d'une ligne de liste (tiers, catégories) : une seule ligne
 * éditée à la fois, focus sur son premier champ à l'ouverture, rendu à la
 * ligne à la fermeture, Entrée pour ouvrir ou enregistrer.
 *
 * L'édition n'est fermée qu'APRÈS un enregistrement réussi : sinon, un échec
 * (validation, réseau) la refermait sans rien enregistrer ni l'expliquer, et
 * l'utilisateur devait tout retaper sans savoir pourquoi.
 *
 * - `rowSelector(id)` : sélecteur CSS de la ligne, pour lui rendre le focus ;
 * - `formFrom(entity)` : formulaire d'édition initial ;
 * - `onStart()` : appelé à l'ouverture (ex : effacer les erreurs précédentes) ;
 * - `submit(id, form)` : valide et enregistre. Renvoie `false` pour garder
 *   l'édition ouverte (saisie invalide, erreur déjà signalée), sinon
 *   éventuellement une fonction lancée après la fermeture (rechargement,
 *   annulation).
 *
 * `firstEditField` est la ref du template (`ref="firstEditField"`, dans un
 * v-for : un tableau) dont le premier élément reçoit le focus.
 */
export function useInlineRowEdit({ rowSelector, formFrom, onStart = () => {}, submit }) {
  const editingId = ref(null)
  const editForm = ref(null)
  const firstEditField = ref(null)

  function focusFirstField() {
    firstEditField.value?.[0]?.focus?.()
  }

  function isEditing(id) {
    return editingId.value === id
  }

  function startEdit(entity) {
    onStart()
    editingId.value = entity.id
    editForm.value = formFrom(entity)
    nextTick(focusFirstField)
  }

  function close() {
    const id = editingId.value
    editingId.value = null
    editForm.value = null
    if (id != null) restoreFocusToRow(rowSelector(id))
  }

  function cancelEdit() {
    close()
  }

  async function confirmEdit() {
    if (editingId.value == null || !editForm.value) return
    const id = editingId.value
    const after = await submit(id, editForm.value)
    if (after === false) return
    // La ligne a pu changer entre-temps (autre ligne ouverte pendant l'appel) :
    // on ne ferme que celle qui vient d'être enregistrée.
    if (editingId.value === id) close()
    if (typeof after === 'function') await after()
  }

  /** Entrée sur une ligne : ouvre l'édition, ou enregistre si elle est déjà en édition (voir rowKeyboard.js). */
  function onRowEnter(event, entity) {
    handleRowEnter(event, {
      isEditing: isEditing(entity.id),
      confirm: confirmEdit,
      startEdit: () => startEdit(entity)
    })
  }

  return { editingId, editForm, firstEditField, focusFirstField, isEditing, startEdit, cancelEdit, confirmEdit, onRowEnter }
}
