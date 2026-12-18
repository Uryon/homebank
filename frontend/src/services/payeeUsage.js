import { nextSort as nextTableSort } from './tableSort'

/**
 * Utilisation des tiers (nombre de transactions, date de la dernière) et tri
 * de la liste des tiers, pour la page Tiers.
 */

/** Map payeeId → { count, lastDate } en un seul passage sur les transactions. */
export function usageByPayeeId(transactions) {
  const usage = new Map()
  for (const t of transactions) {
    if (!t.payeeId) continue
    const entry = usage.get(t.payeeId)
    if (entry) {
      entry.count += 1
      if (t.date > entry.lastDate) entry.lastDate = t.date
    } else {
      usage.set(t.payeeId, { count: 1, lastDate: t.date || '' })
    }
  }
  return usage
}

const EMPTY_USAGE = { count: 0, lastDate: '' }

/** Utilisation d'un tiers, nulle s'il n'a aucune transaction. */
export function usageOf(usage, payeeId) {
  return usage.get(payeeId) || EMPTY_USAGE
}

const nameCollator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true })

/** Sens par défaut au premier clic sur une colonne : A→Z pour le nom, le plus grand / le plus récent d'abord sinon. */
const DEFAULT_SORT_DIRECTION = { name: 'asc', count: 'desc', lastDate: 'desc' }

/** Nouveau tri de la liste des tiers après un clic sur l'en-tête `key` (voir tableSort.js). */
export function nextSort(current, key) {
  return nextTableSort(current, key, DEFAULT_SORT_DIRECTION)
}

function compareBy(key, usage) {
  if (key === 'name') return (a, b) => nameCollator.compare(a.name, b.name)
  const get = (p) => usageOf(usage, p.id)
  if (key === 'count') return (a, b) => get(a).count - get(b).count || get(a).lastDate.localeCompare(get(b).lastDate)
  if (key === 'lastDate') return (a, b) => get(a).lastDate.localeCompare(get(b).lastDate) || get(a).count - get(b).count
  return null
}

/**
 * Copie triée de la liste selon sort = { key: 'name' | 'count' | 'lastDate', dir: 'asc' | 'desc' }.
 * Sans tri (null) ou clé inconnue : la liste d'origine, inchangée. Les égalités
 * sont départagées par le nom, pour un ordre stable et lisible.
 */
export function sortPayees(payees, sort, usage) {
  const compare = sort && compareBy(sort.key, usage)
  if (!compare) return payees
  const sign = sort.dir === 'desc' ? -1 : 1
  return [...payees].sort((a, b) => sign * compare(a, b) || nameCollator.compare(a.name, b.name))
}
