import { describe, expect, it } from 'vitest'
import { STARTER_CATEGORIES, createStarterCategories } from './starterCategories'

/** Faux appel d'API : enregistre chaque création et renvoie la catégorie avec un id. */
function fausseApi() {
  const creees = []
  let prochainId = 100
  return {
    creees,
    create: async payload => {
      const categorie = { ...payload, id: prochainId++ }
      creees.push(categorie)
      return categorie
    }
  }
}

const nombreTotal = STARTER_CATEGORIES.reduce((total, root) => total + 1 + root.children.length, 0)

describe('createStarterCategories', () => {
  it('base vide : crée toutes les racines et leurs sous-catégories, du bon type', async () => {
    const api = fausseApi()
    const aSupprimer = await createStarterCategories([], api.create)

    expect(api.creees).toHaveLength(nombreTotal)
    const supermarche = api.creees.find(c => c.name === 'Supermarché')
    const alimentation = api.creees.find(c => c.name === 'Alimentation')
    expect(supermarche).toMatchObject({ parentId: alimentation.id, type: 'EXPENSE' })
    expect(api.creees.find(c => c.name === 'Salaire')).toMatchObject({ parentId: null, type: 'INCOME' })
    // Annuler = supprimer les racines, leurs sous-catégories partent avec elles.
    expect(aSupprimer).toEqual(api.creees.filter(c => c.parentId == null).map(c => c.id))
  })

  it('garde ce qui existe déjà (casse ignorée) et complète sans doublon', async () => {
    const existantes = [
      { id: 1, name: 'alimentation', parentId: null, type: 'EXPENSE' },
      { id: 2, name: 'Supermarché', parentId: 1, type: 'EXPENSE' }
    ]
    const api = fausseApi()
    const aSupprimer = await createStarterCategories(existantes, api.create)

    expect(api.creees.filter(c => c.name.toLowerCase() === 'alimentation')).toEqual([])
    expect(api.creees.filter(c => c.name === 'Supermarché')).toEqual([])
    const restaurant = api.creees.find(c => c.name === 'Restaurant')
    expect(restaurant.parentId).toBe(1)
    // Sous-catégorie ajoutée sous une racine existante : à supprimer une par une à l'annulation.
    expect(aSupprimer).toContain(restaurant.id)
    expect(aSupprimer).not.toContain(1)
  })

  it('relancer ne crée plus rien', async () => {
    const premiere = fausseApi()
    await createStarterCategories([], premiere.create)
    const seconde = fausseApi()
    const aSupprimer = await createStarterCategories(premiere.creees, seconde.create)
    expect(seconde.creees).toEqual([])
    expect(aSupprimer).toEqual([])
  })
})
