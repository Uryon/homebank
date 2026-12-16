// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, reactive } from 'vue'
import TransactionRow from './TransactionRow.vue'
import { flattenCategories } from '../services/categories'
import { indexPayeesByName } from '../services/payee'
import { bouton, cliquer, monterAppli, rendu, saisir, touche } from '../test/dom'

const comptes = [
  { id: 1, name: 'Compte courant', archived: false },
  { id: 2, name: 'Ancien compte', archived: true }
]
const categories = [
  { id: 10, name: 'Alimentation', parentId: null, type: 'EXPENSE' },
  { id: 11, name: 'Supermarché', parentId: 10, type: 'EXPENSE' },
  { id: 20, name: 'Restaurant', parentId: null, type: 'EXPENSE' }
]
const tiers = [{ id: 5, name: 'Carrefour', categoryId: 11 }, { id: 6, name: 'Le Bistrot', categoryId: 20 }]

const courses = {
  id: 42, accountId: 1, date: '2026-12-01', payee: 'Boulangerie', amount: -12.5, categoryId: null,
  memo: 'Pain', validated: false, periodicExpense: false, exceptional: false, paymentMode: 'CARD'
}

/**
 * Ligne montée dans un vrai tableau, avec un état réactif pour passer en
 * édition et des espions pour chaque événement émis.
 */
async function monterLigne(transaction = courses, { isEditing = false } = {}) {
  const etat = reactive({ isEditing })
  const evenements = {
    onStartEdit: vi.fn(), onCancelEdit: vi.fn(), onConfirmEdit: vi.fn(), onToggleValidated: vi.fn(),
    onToggleSelect: vi.fn(), onRemove: vi.fn(), onSplit: vi.fn(), onDuplicate: vi.fn()
  }
  const montage = await monterAppli(() => h('table', h('tbody', h(TransactionRow, {
    transaction,
    isEditing: etat.isEditing,
    accounts: comptes,
    payees: tiers,
    flatCategories: flattenCategories(categories),
    accountsById: new Map(comptes.map(c => [c.id, c])),
    categoriesById: new Map(categories.map(c => [c.id, c])),
    payeeIndex: indexPayeesByName(tiers),
    todayIso: '2026-12-14',
    ...evenements
  }))))
  return { montage, etat, ...evenements, ligne: () => document.querySelector('tr') }
}

/** Passe la ligne en édition, comme le ferait la page après start-edit. */
async function editer(contexte) {
  contexte.etat.isEditing = true
  await rendu()
  await rendu()
}

describe('TransactionRow', () => {
  let contexte
  afterEach(() => contexte?.montage.demonter())

  describe('en lecture', () => {
    it('affiche la transaction : date, compte, tiers, montant en dépense, catégorie manquante', async () => {
      contexte = await monterLigne()
      const texte = contexte.ligne().textContent.replace(/\s+/g, ' ')

      expect(texte).toContain('01/12/2026')
      expect(texte).toContain('Compte courant')
      expect(texte).toContain('Boulangerie')
      expect(texte).toContain('Sans catégorie')
      expect(contexte.ligne().querySelector('.cell-expense').textContent.replace(/\s/g, '')).toBe('-12,50€')
      expect(contexte.ligne().querySelector('.cell-income').textContent.trim()).toBe('')
      expect(contexte.ligne().classList.contains('row-pending')).toBe(true)
    })

    it('signale une transaction future et décrit la ligne aux lecteurs d’écran', async () => {
      contexte = await monterLigne({ ...courses, date: '2026-12-24', categoryId: 11 })

      expect(contexte.ligne().querySelector('.future-badge').textContent).toBe('Prévu')
      expect(contexte.ligne().getAttribute('aria-label')).toMatch(/^24\/12\/2026, Boulangerie, -12,50\s€, Alimentation › Supermarché — Entrée pour modifier/)
    })

    it('un clic sur la ligne ouvre l’édition, un clic sur la pastille valide sans l’ouvrir', async () => {
      contexte = await monterLigne()

      await cliquer(contexte.ligne().querySelector('.col-payee'))
      expect(contexte.onStartEdit).toHaveBeenCalledOnce()

      await cliquer(contexte.ligne().querySelector('.status-dot'))
      expect(contexte.onToggleValidated).toHaveBeenCalledWith(courses)
      expect(contexte.onStartEdit).toHaveBeenCalledOnce()
    })

    it('les touches de la ligne déclenchent ses actions (Entrée, V, Suppr)', async () => {
      contexte = await monterLigne()
      const ligne = contexte.ligne()

      touche(ligne, 'Enter')
      touche(ligne, 'v')
      touche(ligne, 'Delete')

      expect(contexte.onStartEdit).toHaveBeenCalledOnce()
      expect(contexte.onToggleValidated).toHaveBeenCalledWith(courses)
      expect(contexte.onRemove).toHaveBeenCalledWith(courses)
    })

    it('les boutons dupliquer, diviser et supprimer émettent la transaction', async () => {
      contexte = await monterLigne()

      await cliquer(contexte.ligne().querySelector('[aria-label^="Dupliquer"]'))
      await cliquer(contexte.ligne().querySelector('[aria-label^="Diviser"]'))
      await cliquer(contexte.ligne().querySelector('[aria-label^="Supprimer"]'))

      expect(contexte.onDuplicate).toHaveBeenCalledWith(courses)
      expect(contexte.onSplit).toHaveBeenCalledWith(courses)
      expect(contexte.onRemove).toHaveBeenCalledWith(courses)
      expect(contexte.onStartEdit).not.toHaveBeenCalled()
    })
  })

  describe('en édition', () => {
    it('pré-remplit les champs, place le focus sur la date et ne propose pas les comptes archivés', async () => {
      contexte = await monterLigne()
      await editer(contexte)

      const date = document.getElementById('tx-edit-date')
      expect(document.activeElement).toBe(date)
      expect(date.value).toBe('2026-12-01')
      expect(document.getElementById('tx-edit-payee').value).toBe('Boulangerie')
      expect(document.querySelector('input[aria-label="Mémo"]').value).toBe('Pain')
      expect([...document.querySelectorAll('#tx-edit-account option')].map(o => o.textContent.trim()))
        .toEqual([expect.stringContaining('Compte courant')])
    })

    it('Entrée enregistre les champs modifiés', async () => {
      contexte = await monterLigne()
      await editer(contexte)

      await saisir(document.querySelector('input[aria-label="Mémo"]'), 'Pain et croissants')
      touche(document.querySelector('input[aria-label="Mémo"]'), 'Enter')

      expect(contexte.onConfirmEdit).toHaveBeenCalledWith(expect.objectContaining({
        accountId: 1, date: '2026-12-01', payee: 'Boulangerie', amount: -12.5, memo: 'Pain et croissants', validated: false
      }))
    })

    it('refuse un montant vide, avec le message sous le champ', async () => {
      contexte = await monterLigne()
      await editer(contexte)

      const montant = document.getElementById('tx-edit-amount')
      await saisir(montant, '')
      montant.dispatchEvent(new Event('blur'))
      await cliquer(bouton('', contexte.ligne().querySelector('.row-actions')))

      expect(contexte.onConfirmEdit).not.toHaveBeenCalled()
      expect(document.getElementById('tx-edit-amount-error').textContent).toContain('Saisissez un montant.')
    })

    it('un montant retapé sans signe garde le sens : une dépense reste une dépense', async () => {
      contexte = await monterLigne()
      await editer(contexte)

      const montant = document.getElementById('tx-edit-amount')
      await saisir(montant, '20')
      touche(montant, 'Enter')

      expect(contexte.onConfirmEdit).toHaveBeenCalledWith(expect.objectContaining({ amount: -20 }))
    })

    it('« + » tapé en tête change une dépense en revenu', async () => {
      contexte = await monterLigne()
      await editer(contexte)

      const montant = document.getElementById('tx-edit-amount')
      await saisir(montant, '+20')
      touche(montant, 'Enter')

      expect(contexte.onConfirmEdit).toHaveBeenCalledWith(expect.objectContaining({ amount: 20 }))
    })

    it('le champ affiche le montant signé, même quand la valeur ne change pas', async () => {
      contexte = await monterLigne({ ...courses, amount: -20 })
      await editer(contexte)

      const montant = document.getElementById('tx-edit-amount')
      await saisir(montant, '20')
      montant.dispatchEvent(new Event('blur'))
      await rendu()

      expect(montant.value.startsWith('-')).toBe(true)
    })

    it('choisir un tiers connu reprend sa catégorie par défaut', async () => {
      contexte = await monterLigne()
      await editer(contexte)

      await saisir(document.getElementById('tx-edit-payee'), 'Carrefour')
      touche(document.querySelector('input[aria-label="Mémo"]'), 'Enter')

      expect(contexte.onConfirmEdit).toHaveBeenCalledWith(expect.objectContaining({ payee: 'Carrefour', categoryId: 11 }))
    })

    it('ouvrir l’édition ne remplace jamais une catégorie choisie à la main', async () => {
      contexte = await monterLigne({ ...courses, payee: 'Carrefour', categoryId: 20 })
      await editer(contexte)

      touche(document.querySelector('input[aria-label="Mémo"]'), 'Enter')

      expect(contexte.onConfirmEdit).toHaveBeenCalledWith(expect.objectContaining({ categoryId: 20 }))
    })

    it('Échap annule, et le focus revient sur la ligne à la sortie de l’édition', async () => {
      contexte = await monterLigne()
      await editer(contexte)

      touche(document.getElementById('tx-edit-date'), 'Escape')
      expect(contexte.onCancelEdit).toHaveBeenCalledOnce()

      contexte.etat.isEditing = false
      await rendu()
      await rendu()
      expect(document.activeElement).toBe(contexte.ligne())
    })
  })
})
