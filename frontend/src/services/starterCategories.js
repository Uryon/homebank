/**
 * Catégories courantes proposées sur une base neuve : sans catégorie, aucune
 * opération ne peut être classée (la saisie n'accepte qu'une catégorie
 * existante, voir CategoryAutocomplete.vue). Un clic les crée toutes ;
 * l'utilisateur les renomme ou les supprime ensuite à son goût.
 */
export const STARTER_CATEGORIES = [
  { name: 'Alimentation', icon: '🛒', type: 'EXPENSE', children: ['Supermarché', 'Restaurant'] },
  { name: 'Logement', icon: '🏠', type: 'EXPENSE', children: ['Loyer ou crédit', 'Énergie', 'Assurance habitation'] },
  { name: 'Transport', icon: '🚗', type: 'EXPENSE', children: ['Carburant', 'Transports en commun', 'Entretien'] },
  { name: 'Santé', icon: '🩺', type: 'EXPENSE', children: ['Médecin', 'Pharmacie'] },
  { name: 'Abonnements', icon: '📱', type: 'EXPENSE', children: ['Téléphone et internet', 'Streaming'] },
  { name: 'Loisirs', icon: '🎉', type: 'EXPENSE', children: ['Sorties', 'Vacances'] },
  { name: 'Shopping', icon: '🛍️', type: 'EXPENSE', children: ['Vêtements', 'Maison'] },
  { name: 'Banque et impôts', icon: '🧾', type: 'EXPENSE', children: ['Frais bancaires', 'Impôts'] },
  { name: 'Salaire', icon: '💼', type: 'INCOME', children: [] },
  { name: 'Autres revenus', icon: '🎁', type: 'INCOME', children: ['Remboursements', 'Aides et allocations'] }
]

const normalize = name => name.trim().toLocaleLowerCase('fr-FR')

/**
 * Crée les catégories courantes absentes (un nom déjà pris, casse ignorée,
 * est gardé tel quel : relancer ne crée aucun doublon). `create` : appel
 * d'API qui renvoie la catégorie créée. Renvoie les ids à supprimer pour
 * tout annuler : les racines créées (leurs sous-catégories partent avec
 * elles) et les sous-catégories ajoutées sous une racine qui existait déjà.
 */
export async function createStarterCategories(existing, create) {
  const idsToRemoveOnUndo = []
  for (const root of STARTER_CATEGORIES) {
    let parent = existing.find(c => c.parentId == null && normalize(c.name) === normalize(root.name))
    const parentIsNew = !parent
    if (parentIsNew) {
      parent = await create({ name: root.name, type: root.type, parentId: null, icon: root.icon })
      idsToRemoveOnUndo.push(parent.id)
    }
    for (const childName of root.children) {
      const childExists = existing.some(c => c.parentId === parent.id && normalize(c.name) === normalize(childName))
      if (childExists) continue
      const child = await create({ name: childName, type: root.type, parentId: parent.id, icon: null })
      if (!parentIsNew) idsToRemoveOnUndo.push(child.id)
    }
  }
  return idsToRemoveOnUndo
}
