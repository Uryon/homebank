// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ReconciliationModal from './ReconciliationModal.vue'
import { AccountsAPI } from '../services/api'
import { alertApiError } from '../services/errors'
import { notify } from '../services/feedback'
import { exportDashboardAfterReconciliation } from '../services/dashboardExport'
import { bouton, cliquer, monterAppli, rendu, saisir } from '../test/dom'

vi.mock('../services/api', () => ({ AccountsAPI: { reconciliation: vi.fn(), validateReconciled: vi.fn() } }))
vi.mock('../services/errors', () => ({ alertApiError: vi.fn() }))
vi.mock('../services/feedback', () => ({ notify: vi.fn() }))
vi.mock('../services/dashboardExport', () => ({ exportDashboardAfterReconciliation: vi.fn() }))

const compte = { id: 4, name: 'Compte courant' }
const sansEspaces = texte => texte.replace(/\s/g, '')

/** Saisit le solde du relevé et le valide (sortie du champ), comme l'utilisateur. */
async function saisirSolde(texte) {
  const champ = document.getElementById('reconcile-balance')
  await saisir(champ, texte)
  champ.dispatchEvent(new Event('blur'))
  await rendu()
}

describe('ReconciliationModal', () => {
  let montage
  let fermer
  let valide

  beforeEach(async () => {
    vi.clearAllMocks()
    fermer = vi.fn()
    valide = vi.fn()
    montage = await monterAppli(ReconciliationModal, { account: compte, onClose: fermer, onValidated: valide })
  })
  afterEach(() => montage.demonter())

  it('exige le solde du relevé avant de comparer', async () => {
    await cliquer(bouton('Comparer'))

    expect(AccountsAPI.reconciliation).not.toHaveBeenCalled()
    expect(document.getElementById('reconcile-balance-error').textContent).toContain('Saisissez le solde')
    expect(document.getElementById('reconcile-balance').getAttribute('aria-invalid')).toBe('true')
  })

  it('explique un écart et renvoie vers les opérations en attente du compte', async () => {
    AccountsAPI.reconciliation.mockResolvedValue({
      date: '2026-12-10', statementBalance: 1250, bookBalance: 1200, difference: 50, pendingCount: 2, pendingTotal: -30
    })
    await saisirSolde('1250')
    await cliquer(bouton('Comparer'))

    expect(AccountsAPI.reconciliation).toHaveBeenCalledWith(4, expect.any(String), 1250)
    const resultat = document.querySelector('.reconcile-result')
    expect(resultat.classList.contains('unbalanced')).toBe(true)
    expect(sansEspaces(resultat.textContent)).toContain('Lerelevéindique50,00€deplusqueHomeBank')
    expect(bouton('Valider')).toBeUndefined()

    await cliquer(resultat.querySelector('a'))
    expect(montage.router.currentRoute.value.fullPath).toBe('/transactions?account=4&pending=1')
    expect(fermer).toHaveBeenCalled()
  })

  it('valide d’un clic les opérations en attente quand les soldes concordent', async () => {
    AccountsAPI.reconciliation.mockResolvedValue({
      date: '2026-12-10', statementBalance: 980, bookBalance: 980, difference: 0, pendingCount: 3, pendingTotal: -45
    })
    AccountsAPI.validateReconciled.mockResolvedValue({ validatedCount: 3, validatedIds: [7, 8, 9] })
    await saisirSolde('980')
    await cliquer(bouton('Comparer'))

    expect(document.querySelector('.reconcile-result').classList.contains('balanced')).toBe(true)
    await cliquer(bouton('Valider les 3 opérations'))

    expect(AccountsAPI.validateReconciled).toHaveBeenCalledWith(4, '2026-12-10')
    expect(valide).toHaveBeenCalledWith([7, 8, 9])
    expect(notify).toHaveBeenCalledWith('3 opérations validées : compte rapproché au 10/12/2026.', 'success')
    expect(exportDashboardAfterReconciliation).toHaveBeenCalledOnce()
  })

  it('efface le résultat dès qu’on modifie le solde, pour ne jamais valider un ancien calcul', async () => {
    AccountsAPI.reconciliation.mockResolvedValue({
      date: '2026-12-10', statementBalance: 980, bookBalance: 980, difference: 0, pendingCount: 1, pendingTotal: -5
    })
    await saisirSolde('980')
    await cliquer(bouton('Comparer'))
    expect(bouton("Valider l'opération")).toBeDefined()

    await saisir(document.getElementById('reconcile-balance'), '9800')

    expect(document.querySelector('.reconcile-result')).toBeNull()
    expect(bouton('Comparer')).toBeDefined()
  })

  it('signale une erreur du serveur sans afficher de résultat', async () => {
    const erreur = new Error('HTTP 500')
    AccountsAPI.reconciliation.mockRejectedValue(erreur)
    await saisirSolde('10')
    await cliquer(bouton('Comparer'))

    expect(alertApiError).toHaveBeenCalledWith('Rapprochement impossible', erreur)
    expect(document.querySelector('.reconcile-result')).toBeNull()
  })
})
