import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

// Pas de DOM : le retour du focus à la ligne est simplement observé.
vi.mock('./rowKeyboard', async importOriginal => ({
  ...(await importOriginal()),
  restoreFocusToRow: vi.fn()
}))

const { restoreFocusToRow } = await import('./rowKeyboard')
const { useInlineRowEdit } = await import('./inlineRowEdit')

const payee = { id: 7, name: 'Carrefour', pattern: 'CARREFOUR' }
let onStart
let submit

function setup() {
  return useInlineRowEdit({
    rowSelector: id => `tr[data-id="${id}"]`,
    formFrom: p => ({ name: p.name, pattern: p.pattern }),
    onStart,
    submit
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  onStart = vi.fn()
  submit = vi.fn()
})

describe('useInlineRowEdit', () => {
  it('ouvre l’édition avec le formulaire initial et place le focus sur le premier champ', async () => {
    const edit = setup()
    const focus = vi.fn()
    edit.firstEditField.value = [{ focus }]

    edit.startEdit(payee)

    expect(onStart).toHaveBeenCalled()
    expect(edit.editingId.value).toBe(7)
    expect(edit.isEditing(7)).toBe(true)
    expect(edit.editForm.value).toEqual({ name: 'Carrefour', pattern: 'CARREFOUR' })
    await nextTick()
    expect(focus).toHaveBeenCalled()
  })

  it('annuler ferme l’édition et rend le focus à la ligne', () => {
    const edit = setup()
    edit.startEdit(payee)

    edit.cancelEdit()

    expect(edit.editingId.value).toBeNull()
    expect(edit.editForm.value).toBeNull()
    expect(restoreFocusToRow).toHaveBeenCalledWith('tr[data-id="7"]')
  })

  it('enregistrement réussi : ferme, puis lance la suite (rechargement, annulation)', async () => {
    const order = []
    const after = vi.fn(() => order.push('after'))
    submit.mockImplementation(async (id, form) => { order.push(`submit ${id} ${form.name}`); return after })
    const edit = setup()
    edit.startEdit(payee)
    edit.editForm.value.name = 'Carrefour Market'

    await edit.confirmEdit()

    expect(order).toEqual(['submit 7 Carrefour Market', 'after'])
    expect(edit.editingId.value).toBeNull()
    expect(restoreFocusToRow).toHaveBeenCalledWith('tr[data-id="7"]')
  })

  it('échec ou saisie invalide (false) : l’édition reste ouverte avec la saisie', async () => {
    submit.mockResolvedValue(false)
    const edit = setup()
    edit.startEdit(payee)
    edit.editForm.value.name = 'Saisie en cours'

    await edit.confirmEdit()

    expect(edit.editingId.value).toBe(7)
    expect(edit.editForm.value.name).toBe('Saisie en cours')
    expect(restoreFocusToRow).not.toHaveBeenCalled()
  })

  it('autre ligne ouverte pendant l’enregistrement : elle reste ouverte', async () => {
    let resolveSubmit
    submit.mockImplementation(() => new Promise(resolve => { resolveSubmit = resolve }))
    const edit = setup()
    edit.startEdit(payee)
    const saving = edit.confirmEdit()
    edit.startEdit({ id: 8, name: 'Lidl', pattern: 'LIDL' })

    resolveSubmit(undefined)
    await saving

    expect(edit.editingId.value).toBe(8)
  })

  it('confirmer sans édition ouverte ne fait rien', async () => {
    await setup().confirmEdit()
    expect(submit).not.toHaveBeenCalled()
  })

  it('Entrée : ouvre une ligne fermée, enregistre une ligne ouverte', async () => {
    submit.mockResolvedValue(undefined)
    const edit = setup()
    const row = {}
    const event = { target: row, currentTarget: row, preventDefault: vi.fn() }

    edit.onRowEnter(event, payee)
    expect(edit.editingId.value).toBe(7)

    edit.onRowEnter(event, payee)
    await vi.waitFor(() => expect(submit).toHaveBeenCalledWith(7, expect.any(Object)))
  })
})
