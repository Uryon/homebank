/**
 * Onglet « Périodiques » : sépare les suggestions en séries en cours et
 * séries arrêtées (indicateur `ongoing` calculé par le backend, voir
 * ServiceSuggestionPeriodique#isOngoing), dans l'ordre reçu. Une section vide
 * est omise : avec une seule section, l'écran n'affiche pas d'intertitre.
 */
export function suggestionSections(suggestions) {
  const ongoing = suggestions.filter(s => s.ongoing !== false)
  const stopped = suggestions.filter(s => s.ongoing === false)
  return [
    {
      key: 'ongoing',
      title: 'En cours',
      hint: 'Séries toujours actives : à marquer pour suivre vos charges et revenus récurrents.',
      groups: ongoing
    },
    {
      key: 'stopped',
      title: 'Séries arrêtées',
      hint: "Plus d'occurrence depuis au moins deux échéances (abonnement résilié…) : à marquer seulement pour l'historique.",
      groups: stopped
    }
  ].filter(section => section.groups.length)
}
