import { toRaw } from 'vue'
import { normalizeSearch } from './search'

/**
 * Desambiguisation d'un tiers par nom, extraite pour eviter de la dupliquer
 * entre Transactions.vue et TransactionRow.vue.
 */

/**
 * Index des tiers par nom normalisé (minuscules, sans espaces autour), pour
 * findPayeeByName. Un nom peut regrouper plusieurs tiers homonymes, d'où un
 * tableau par nom. À mémoïser dans un computed : jamais reconstruit à la frappe.
 */
export function indexPayeesByName(payees) {
  const index = new Map()
  for (const payee of payees) {
    if (!payee.name) continue
    const key = payee.name.trim().toLowerCase()
    const homonyms = index.get(key)
    if (homonyms) homonyms.push(payee)
    else index.set(key, [payee])
  }
  return index
}

/**
 * Parmi les tiers partageant ce nom (indexes dans payeeIndex, une Map de nom
 * normalise vers un tableau de tiers — un nom peut correspondre a PLUSIEURS
 * tiers, voir Tiers#amount : "Bouygues" a 10€ et a 20€ sont deux tiers
 * distincts avec le meme nom affiche), celui dont le montant de reference
 * correspond exactement (en valeur absolue) au montant de la transaction —
 * meme logique que ServiceTiers#matchPayee cote backend — sinon un tiers
 * "generique" (sans montant de reference) s'il en existe un, sinon le
 * premier. Sans cette distinction par montant, la categorisation automatique
 * pouvait proposer le mauvais tiers (et donc la mauvaise categorie) parmi
 * plusieurs homonymes (ex : plusieurs "Bouygues" a des montants differents).
 */
export function findPayeeByName(payeeIndex, name, amount) {
  if (!name?.trim()) return null
  const candidates = payeeIndex.get(name.trim().toLowerCase())
  if (!candidates?.length) return null
  if (candidates.length === 1) return candidates[0]

  if (amount != null && amount !== '') {
    const absAmount = Math.abs(Number(amount))
    const exactAmountMatch = candidates.find(p => p.amount != null && Math.abs(Number(p.amount)) === absAmount)
    if (exactAmountMatch) return exactAmountMatch
  }
  return candidates.find(p => p.amount == null) || candidates[0]
}

const suggestionIndexByPayees = new WeakMap()

/**
 * Noms de tiers distincts, triés et normalisés pour la recherche, pour
 * PayeeAutocomplete. Partagé entre toutes les instances et calculé une seule
 * fois par liste : dataStore remplace toujours la liste entière, jamais en
 * place, donc l'identité du tableau suffit à savoir s'il a changé (sinon
 * chaque ligne passée en édition retriait des milliers de tiers).
 */
export function payeeSuggestionIndex(payees) {
  const raw = toRaw(payees)
  let index = suggestionIndexByPayees.get(raw)
  if (!index) {
    const seen = new Set()
    index = []
    for (const { name } of raw) {
      if (!name || seen.has(name)) continue
      seen.add(name)
      index.push({ name, normalized: normalizeSearch(name) })
    }
    index.sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    suggestionIndexByPayees.set(raw, index)
  }
  return index
}

/**
 * Suggestions pour la saisie `query` : les `maxResults` premiers noms qui la
 * contiennent, et le nombre total de correspondances. Un seul parcours, sans
 * recopier toute la liste filtrée à chaque frappe.
 */
export function matchPayeeSuggestions(index, query, maxResults) {
  const q = normalizeSearch(query)
  const names = []
  let total = 0
  for (const entry of index) {
    if (q && !entry.normalized.includes(q)) continue
    total++
    if (names.length < maxResults) names.push(entry.name)
  }
  return { names, total }
}

/**
 * Découpe le motif de reconnaissance d'un tiers en ses segments (séparés par
 * ";", voir MotifsTiers#matchesPatternField côté backend), espaces multiples
 * réduits comme au moment de la comparaison, segments vides ignorés.
 */
export function splitPatternSegments(pattern) {
  if (!pattern) return []
  return pattern
    .split(';')
    .map(segment => segment.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
}

/**
 * Segment de motif tiré d'un libellé : un « ; » y devient « * », sinon il
 * couperait le libellé en motifs indépendants, trop larges (miroir de
 * MotifsTiers#defaultPattern).
 */
export function labelToPatternSegment(label) {
  return label.trim().replaceAll(';', '*')
}

/** Échappe les caractères spéciaux d'une expression régulière, sauf l'étoile (gardée comme joker). */
function escapeRegexChars(text) {
  return text.replace(/[.+?^${}()|[\]\\]/g, String.raw`\$&`)
}

/** Motif « joker » (avec *) converti en expression régulière (miroir de MotifsTiers#wildcardToRegex). */
function wildcardToRegex(wildcardPattern) {
  return wildcardPattern
    .split('*')
    .map(part => (part ? escapeRegexChars(part) : ''))
    .join('.*')
}

/**
 * Le motif d'un tiers (un ou plusieurs segments séparés par « ; ») reconnaît-il
 * ce libellé ? Miroir de MotifsTiers#matchesPatternField côté backend : un
 * segment sans étoile est cherché n'importe où dans le libellé (« contient »),
 * sans tenir compte de la casse ni des espaces multiples ; un segment avec
 * étoile est un motif avancé (ex : « Carrefour*Paris »).
 */
export function matchesPatternField(patternField, text) {
  if (!text?.trim()) return false
  const normalizedText = text.trim().replace(/\s+/g, ' ')
  const lowerText = normalizedText.toLowerCase()
  return splitPatternSegments(patternField).some(segment => {
    if (!segment.includes('*')) return lowerText.includes(segment.toLowerCase())
    // Étoiles de début/fin inutiles (la recherche porte déjà sur tout le libellé).
    const core = withoutOuterStars(segment)
    if (!core) return true // motif « * » : correspond à tout
    try {
      return new RegExp(wildcardToRegex(core), 'i').test(normalizedText)
    } catch {
      return false // motif invalide : ignoré, comme côté backend
    }
  })
}

/**
 * Segment sans ses étoiles de début et de fin. Boucles plutôt qu'une
 * expression régulière : « \*+$ » revient en arrière sur chaque suite
 * d'étoiles qui n'est pas en fin de texte (temps quadratique).
 */
function withoutOuterStars(segment) {
  let start = 0
  let end = segment.length
  while (start < end && segment[start] === '*') start++
  while (end > start && segment[end - 1] === '*') end--
  return segment.slice(start, end)
}
