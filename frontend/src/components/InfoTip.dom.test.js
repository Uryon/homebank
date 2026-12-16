// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { h } from 'vue'
import InfoTip from './InfoTip.vue'
import { cliquer, monter, rendu, touche } from '../test/dom'

/**
 * Bouton d'aide « ? » : l'explication s'ouvre au clic (souris, doigt ou
 * clavier), se ferme par Échap ou un clic ailleurs, et est annoncée par les
 * lecteurs d'écran (zone role="status").
 */
let montage

afterEach(() => montage?.demonter())

async function monterAide() {
  montage = monter(() => h('div', [
    h(InfoTip, { label: 'recherche' }, () => 'Séparez les critères par un point-virgule.'),
    h('button', { id: 'ailleurs' }, 'Ailleurs')
  ]))
  await rendu()
  return montage.hote.querySelector('.info-tip-btn')
}

const bulle = () => montage.hote.querySelector('.info-tip-bubble')

describe('InfoTip', () => {
  it('fermée au départ, avec un nom accessible qui dit son sujet', async () => {
    const bouton = await monterAide()
    expect(bouton.getAttribute('aria-label')).toBe('Aide : recherche')
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    expect(bulle()).toBeNull()
  })

  it('un clic ouvre l’explication dans une zone annoncée, un second la ferme', async () => {
    const bouton = await monterAide()
    await cliquer(bouton)
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
    expect(bulle().textContent).toContain('point-virgule')
    expect(bulle().closest('[role="status"]')).not.toBeNull()

    await cliquer(bouton)
    expect(bulle()).toBeNull()
  })

  it('Échap ferme la bulle sans remonter à la fenêtre qui la contient', async () => {
    const bouton = await monterAide()
    await cliquer(bouton)
    let remontee = false
    montage.hote.addEventListener('keydown', () => { remontee = true })

    const evenement = touche(bouton, 'Escape')
    await rendu()
    expect(bulle()).toBeNull()
    expect(evenement.defaultPrevented).toBe(true)
    expect(remontee).toBe(false)
  })

  it('Échap bulle fermée : laissé à la fenêtre (qui se ferme alors)', async () => {
    const bouton = await monterAide()
    const evenement = touche(bouton, 'Escape')
    expect(evenement.defaultPrevented).toBe(false)
  })

  it('un clic ailleurs ferme la bulle', async () => {
    const bouton = await monterAide()
    await cliquer(bouton)
    document.getElementById('ailleurs').dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await rendu()
    expect(bulle()).toBeNull()
  })
})
