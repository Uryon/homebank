import { describe, expect, it } from 'vitest'
import { suggestionSections } from './periodicSuggestions'

describe('suggestionSections', () => {
  it('sépare les séries en cours des séries arrêtées, dans l\'ordre reçu', () => {
    const sections = suggestionSections([
      { payee: 'Netflix', ongoing: true },
      { payee: 'Loyer', ongoing: true },
      { payee: 'Salle de sport', ongoing: false }
    ])

    expect(sections.map(s => s.key)).toEqual(['ongoing', 'stopped'])
    expect(sections[0].groups.map(g => g.payee)).toEqual(['Netflix', 'Loyer'])
    expect(sections[1].groups.map(g => g.payee)).toEqual(['Salle de sport'])
  })

  it('omet une section vide', () => {
    expect(suggestionSections([{ payee: 'Netflix', ongoing: true }]).map(s => s.key)).toEqual(['ongoing'])
    expect(suggestionSections([{ payee: 'Gym', ongoing: false }]).map(s => s.key)).toEqual(['stopped'])
    expect(suggestionSections([])).toEqual([])
  })

  it('considère en cours une suggestion sans indicateur (réponse d\'un ancien serveur)', () => {
    expect(suggestionSections([{ payee: 'Netflix' }])[0].key).toBe('ongoing')
  })
})
