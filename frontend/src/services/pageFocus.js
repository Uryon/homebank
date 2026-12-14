/**
 * Accessibilité : après un changement de page, le focus restait sur le lien du
 * menu, et un lecteur d'écran n'annonçait pas la nouvelle page. Le titre (h1)
 * de la page affichée reçoit donc le focus (sans défilement), sauf si la page
 * l'a déjà placé elle-même dans son contenu (champ de recherche, ligne à
 * modifier ouverte depuis un lien...).
 *
 * Appelée par la transition des pages d'App.vue (after-enter), qui ne joue pas
 * au premier affichage ni quand seuls les paramètres de l'adresse changent
 * (filtres) : le focus n'est déplacé que lors d'un vrai changement de page.
 */
export function focusPageHeading(pageElement, doc = document) {
  const heading = pageElement?.querySelector?.('h1')
  if (!heading) return
  const active = doc.activeElement
  if (active && active !== doc.body && pageElement.contains(active)) return
  // Focusable par script seulement : le titre ne rejoint pas l'ordre de tabulation.
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
  heading.focus({ preventScroll: true })
}
