// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { focusPageHeading } from './pageFocus'

/** Menu (lien focalisé avant la navigation) et page affichée, avec son titre et un champ. */
function monterPage() {
  document.body.innerHTML = `
    <nav><a href="#" id="lien">Tiers</a></nav>
    <main><div id="page"><h1>Tiers</h1><input id="recherche"></div></main>`
  return document.getElementById('page')
}

describe('focusPageHeading', () => {
  afterEach(() => { document.body.innerHTML = '' })

  it('place le focus sur le titre de la nouvelle page, hors de l’ordre de tabulation', () => {
    const page = monterPage()
    document.getElementById('lien').focus()

    focusPageHeading(page)

    const titre = page.querySelector('h1')
    expect(document.activeElement).toBe(titre)
    expect(titre.getAttribute('tabindex')).toBe('-1')
  })

  it('laisse le focus que la page a déjà placé dans son contenu', () => {
    const page = monterPage()
    const recherche = document.getElementById('recherche')
    recherche.focus()

    focusPageHeading(page)

    expect(document.activeElement).toBe(recherche)
  })

  it('ne fait rien sur une page sans titre', () => {
    document.body.innerHTML = '<a href="#" id="lien">x</a><div id="page"><p>Chargement</p></div>'
    const lien = document.getElementById('lien')
    lien.focus()

    focusPageHeading(document.getElementById('page'))

    expect(document.activeElement).toBe(lien)
  })
})
