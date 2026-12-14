/**
 * Faux serveur de la démo web (build `npm run build:demo-web`) : l'interface
 * tourne seule dans le navigateur, sans le serveur Spring.
 *
 * Les données de départ viennent de donnees-demo.json, enregistré depuis le
 * serveur lancé en profil test (données fictives, voir
 * scripts/enregistrer-demo-web.mjs). Les modifications sont gardées en
 * mémoire le temps de la visite (un rechargement repart des données de
 * départ) ; soldes, rapports et prêts sont recalculés à chaque lecture avec
 * les mêmes règles que le serveur (voir rapportsDemo.js).
 */
import * as rapports from './rapportsDemo.js'

export const DEMO_UNAVAILABLE_MESSAGE = 'Démo en ligne : cette action n’est pas disponible.'

const TRANSFER_TO_PREFIX = 'Virement vers '
const TRANSFER_FROM_PREFIX = 'Virement depuis '
const BALANCE_ADJUSTMENT_LABEL = 'Ajustement de solde'

/** Erreur métier : statut HTTP et message pour l'utilisateur. */
export class DemoError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const invalid = message => new DemoError(400, message)
const unavailable = () => new DemoError(403, DEMO_UNAVAILABLE_MESSAGE)

/** Date du jour du navigateur, « AAAA-MM-JJ ». */
export function todayIso() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// --- Décalage des dates ------------------------------------------------------

const monthIndex = date => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1

/**
 * Les données enregistrées sont décalées d'autant de mois qu'il s'en est
 * écoulé depuis l'enregistrement : la démo montre toujours une activité
 * récente, quel que soit le jour de la visite.
 */
export function shiftRecording(recording, today) {
  const months = monthIndex(today) - monthIndex(recording.dateEnregistrement)
  if (months === 0) return structuredClone(recording)
  const shift = date => (date ? rapports.addMonths(date.slice(0, 10), months) + date.slice(10) : date)
  const shiftTransaction = t => ({ ...t, date: shift(t.date) })
  return {
    ...structuredClone(recording),
    dateEnregistrement: shift(recording.dateEnregistrement),
    transactions: recording.transactions.map(shiftTransaction),
    loans: recording.loans.map(l => ({ ...l, startDate: shift(l.startDate) })),
    duplicates: recording.duplicates.map(g => ({ ...g, transactions: g.transactions.map(shiftTransaction) })),
    periodicSuggestions: recording.periodicSuggestions.map(s => ({
      ...s, lastDate: shift(s.lastDate), transactions: s.transactions.map(shiftTransaction)
    }))
  }
}

// --- Petits utilitaires ------------------------------------------------------

const nextId = items => items.reduce((max, item) => Math.max(max, item.id), 0) + 1
const byDateDescIdDesc = (a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1)

/** Montant arrondi au centime, null si absent. */
function amountOrNull(value, label) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  if (!Number.isFinite(number)) throw invalid(`${label} n'est pas un nombre valide.`)
  return rapports.toEuros(rapports.toCents(number))
}

function requiredText(value, message) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw invalid(message)
  return text
}

/** Mémo vide ou « NULL » : pas de mémo (ServiceTransaction#sanitizeMemo). */
function sanitizeMemo(memo) {
  const trimmed = typeof memo === 'string' ? memo.trim() : ''
  return trimmed && !['(null)', 'null'].includes(trimmed.toLowerCase()) ? trimmed : null
}

/** Texte comparé sans casse ni accents. */
const normalized = text => String(text ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()

/** Motif par défaut d'un tiers : son nom (MotifsTiers#defaultPattern). */
const defaultPattern = name => name.trim().replaceAll(';', '*')

/** Précision avec laquelle un motif « a;b*c » reconnaît un texte (0 : pas du tout). */
function patternPrecision(pattern, text) {
  const label = normalized(text)
  let best = 0
  for (const segment of String(pattern ?? '').split(';').map(normalized).filter(Boolean)) {
    const regex = new RegExp(segment.split('*').map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*'))
    if (regex.test(label)) best = Math.max(best, segment.replaceAll('*', '').length)
  }
  return best
}

// --- Le serveur --------------------------------------------------------------

/**
 * Serveur en mémoire construit sur un enregistrement (déjà décalé, voir
 * shiftRecording) : handle(méthode, chemin, paramètres, corps) renvoie les
 * données de la réponse, ou lève une DemoError.
 */
export function createDemoServer(recording, today) {
  const state = structuredClone(recording)
  const accounts = state.accounts
  const categories = state.categories
  const payees = state.payees
  const loans = state.loans
  // Transactions stockées avec leur tiers par id : le nom affiché suit les renommages.
  let transactions = state.transactions.map(t => {
    const stored = { ...t }
    delete stored.payee
    return stored
  })

  const find = (items, id, label) => {
    const item = items.find(i => i.id === Number(id))
    if (!item) throw new DemoError(404, `${label} introuvable : ${id}`)
    return item
  }
  const findTransaction = id => find(transactions, id, 'Transaction')
  const findAccount = id => find(accounts, id, 'Compte')
  const categoryOrNull = id => (id === null || id === undefined || id === '' ? null : find(categories, id, 'Catégorie').id)

  // -- Lecture --------------------------------------------------------------

  function payeeLabel(t) {
    if (t.payeeId != null) return payees.find(p => p.id === t.payeeId)?.name ?? null
    if (t.transferTransactionId != null) {
      const twin = transactions.find(x => x.id === t.transferTransactionId)
      const account = twin && accounts.find(a => a.id === twin.accountId)
      return (t.amount < 0 ? TRANSFER_TO_PREFIX : TRANSFER_FROM_PREFIX) + (account?.name ?? '')
    }
    return t.balanceAdjustment ? BALANCE_ADJUSTMENT_LABEL : null
  }

  const toDto = t => ({ ...t, payee: payeeLabel(t) })
  const reportData = () => ({ accounts, categories, transactions, loans })

  function balances() {
    const result = {}
    for (const account of accounts) {
      let cents = rapports.toCents(account.initialBalance)
      for (const t of transactions) if (t.accountId === account.id && t.date <= today) cents += rapports.toCents(t.amount)
      result[account.id] = rapports.toEuros(cents)
    }
    return result
  }

  /** Groupes de doublons enregistrés, tenus à jour : transactions existantes et non écartées. */
  function duplicates() {
    return state.duplicates
      .map(group => ({
        ...group,
        transactions: group.transactions
          .map(t => transactions.find(x => x.id === t.id))
          .filter(t => t && !t.duplicateIgnored)
          .map(toDto)
      }))
      .filter(group => group.transactions.length >= 2)
      .map(group => ({ ...group, count: group.transactions.length }))
  }

  /** Suggestions de dépenses périodiques enregistrées, sans celles écartées ou déjà marquées. */
  function periodicSuggestions() {
    return state.periodicSuggestions
      .map(s => ({ ...s, transactions: s.transactions.map(t => transactions.find(x => x.id === t.id)).filter(Boolean) }))
      .filter(s => s.transactions.length >= 2
        && !s.transactions.some(t => t.periodicSuggestionIgnored || t.periodicExpense))
      .map(s => ({ ...s, transactions: s.transactions.map(toDto) }))
  }

  const loanDto = loan => rapports.loanWithIndicators(loan, today)

  // -- Tiers ------------------------------------------------------------------

  /** Tiers reconnu par son motif (même montant d'abord, sinon générique), ou créé (ServiceTiers#resolveOrCreate). */
  function resolveOrCreatePayee(text, amount) {
    let sameAmount = null
    let generic = null
    const better = (candidate, current, precision) =>
      !current || precision > current.precision || (precision === current.precision && candidate.id < current.payee.id)
    for (const payee of payees) {
      const precision = patternPrecision(payee.pattern, text)
      if (!precision) continue
      if (payee.amount == null) {
        if (better(payee, generic, precision)) generic = { payee, precision }
      } else if (Number(payee.amount) === Math.abs(amount) && better(payee, sameAmount, precision)) {
        sameAmount = { payee, precision }
      }
    }
    const found = sameAmount?.payee ?? generic?.payee
    if (found) return found.id
    const name = text.trim()
    const created = { amount: null, categoryId: null, id: nextId(payees), name, pattern: defaultPattern(name) }
    payees.push(created)
    return created.id
  }

  /** Tiers encore tel que créé automatiquement (MotifsTiers#isAutoCreatedState, sans préfixes bancaires). */
  const isAutoCreated = p => p.categoryId == null && p.amount == null && p.pattern === defaultPattern(p.name)

  /** Supprime les anciens tiers devenus orphelins (ElagageTiersOrphelins). */
  function pruneOrphanPayees(payeeIds) {
    for (const id of new Set(payeeIds.filter(id => id != null))) {
      const payee = payees.find(p => p.id === id)
      if (payee && isAutoCreated(payee) && !transactions.some(t => t.payeeId === id)) payees.splice(payees.indexOf(payee), 1)
    }
  }

  function applyPayeePayload(payee, body) {
    const name = requiredText(body.name, 'Le nom du tiers est obligatoire.')
    const amount = amountOrNull(body.amount, 'Le montant du tiers')
    const duplicate = payees.find(p => p.id !== payee.id && normalized(p.name) === normalized(name)
      && (p.amount == null ? amount == null : amount != null && Number(p.amount) === Math.abs(amount)))
    if (duplicate) throw invalid(`Un tiers « ${duplicate.name} » existe déjà : modifiez-le, ou fusionnez les deux tiers.`)
    const pattern = typeof body.pattern === 'string' && body.pattern.trim()
      ? body.pattern.split(';').map(s => s.trim()).filter(Boolean).join(';')
      : payee.pattern || defaultPattern(name)
    Object.assign(payee, { name, pattern, amount: amount == null ? null : Math.abs(amount), categoryId: categoryOrNull(body.categoryId) })
    return payee
  }

  // -- Transactions -----------------------------------------------------------

  function requiredFields(payload) {
    if (payload.accountId == null) throw invalid('Le compte est obligatoire')
    if (!payload.date) throw invalid('La date est obligatoire')
    const amount = amountOrNull(payload.amount, 'Le montant')
    if (amount === null) throw invalid('Le montant est obligatoire')
    return amount
  }

  /** Applique une saisie à une transaction (ServiceTransaction#applyPayload). */
  function applyTransactionPayload(t, payload) {
    const amount = requiredFields(payload)
    const computedLabel = t.id != null && t.payeeId == null ? payeeLabel(t) : null
    const account = findAccount(payload.accountId)
    if (amount === 0 && t.amount !== 0) throw invalid('Le montant ne peut pas être nul.')
    if (account.archived && t.accountId !== account.id) throw invalid(`Le compte « ${account.name} » est archivé.`)
    const categoryId = categoryOrNull(payload.categoryId)

    const payeeText = typeof payload.payee === 'string' ? payload.payee : ''
    const currentPayee = payees.find(p => p.id === t.payeeId)
    let payeeId = null
    if (payeeText.trim() && payeeText !== computedLabel) {
      const unchanged = currentPayee && payeeText.trim() === currentPayee.name
        && (currentPayee.amount == null || Number(currentPayee.amount) === Math.abs(amount))
      if (payload.payeeId != null && payees.some(p => p.id === payload.payeeId)) payeeId = payload.payeeId
      else payeeId = unchanged ? currentPayee.id : resolveOrCreatePayee(payeeText, amount)
    }

    Object.assign(t, {
      accountId: account.id,
      date: payload.date,
      amount,
      payeeId,
      memo: sanitizeMemo(payload.memo),
      paymentMode: payload.paymentMode || 'NONE',
      periodicExpense: Boolean(payload.periodicExpense),
      exceptional: Boolean(payload.exceptional),
      validated: Boolean(payload.validated),
      categoryId
    })
  }

  function newTransaction(fields) {
    return {
      accountId: null, amount: null, balanceAdjustment: false, bankLabel: null, categoryId: null, date: today,
      duplicateIgnored: false, exceptional: false, id: nextId(transactions), memo: null, payeeId: null,
      paymentMode: 'NONE', periodicExpense: false, transferTransactionId: null, validated: true, ...fields
    }
  }

  const twinOf = t => (t.transferTransactionId != null ? transactions.find(x => x.id === t.transferTransactionId) : null)

  /** Les deux côtés d'un virement restent synchronisés (ServiceTransaction#syncTransferTwin). */
  function syncTransferTwin(t, twin) {
    if (t.amount === 0) throw invalid("Le montant d'un virement ne peut pas être nul.")
    if (t.accountId === twin.accountId) throw invalid('Le compte source et le compte destination doivent être différents.')
    t.paymentMode = 'TRANSFER'
    Object.assign(twin, { date: t.date, amount: -t.amount, memo: t.memo, validated: t.validated })
  }

  function setValidatedWithTwin(t, validated) {
    t.validated = validated
    const twin = twinOf(t)
    if (twin) twin.validated = validated
  }

  /** Supprime des transactions, jumelles de virement comprises ; renvoie les ids supprimés. */
  function deleteTransactions(ids) {
    if (!ids?.length) throw invalid('Aucune transaction sélectionnée.')
    const deleted = new Set()
    for (const id of ids) {
      const t = transactions.find(x => x.id === Number(id))
      if (!t) continue
      deleted.add(t.id)
      if (t.transferTransactionId != null) deleted.add(t.transferTransactionId)
    }
    const payeeIds = transactions.filter(t => deleted.has(t.id)).map(t => t.payeeId)
    transactions = transactions.filter(t => !deleted.has(t.id))
    pruneOrphanPayees(payeeIds)
    return [...deleted]
  }

  function bulkUpdate(payload) {
    const ids = payload.ids ?? []
    if (!ids.length) throw invalid('Aucune transaction sélectionnée.')
    const selected = ids.map(findTransaction)
    const categoryId = payload.categoryIdProvided ? categoryOrNull(payload.categoryId) : null
    const previousPayees = []
    for (const t of selected) {
      if (payload.categoryIdProvided) t.categoryId = categoryId
      if (payload.payeeProvided) {
        previousPayees.push(t.payeeId)
        const text = typeof payload.payee === 'string' ? payload.payee : ''
        if (payload.payeeId != null && payees.some(p => p.id === payload.payeeId)) t.payeeId = payload.payeeId
        else t.payeeId = text.trim() ? resolveOrCreatePayee(text, t.amount) : null
      }
      if (payload.paymentModeProvided && t.transferTransactionId == null) t.paymentMode = payload.paymentMode || 'NONE'
      if (payload.periodicExpenseProvided) t.periodicExpense = Boolean(payload.periodicExpense)
      if (payload.exceptionalProvided) t.exceptional = Boolean(payload.exceptional)
      if (payload.validatedProvided) setValidatedWithTwin(t, Boolean(payload.validated))
    }
    pruneOrphanPayees(previousPayees)
    return selected.map(toDto)
  }

  function createTransfer(body) {
    if (body.fromAccountId == null || body.toAccountId == null) throw invalid('Les deux comptes sont obligatoires.')
    if (Number(body.fromAccountId) === Number(body.toAccountId)) throw invalid('Le compte source et le compte destination doivent être différents.')
    const amount = amountOrNull(body.amount, 'Le montant du virement')
    if (!(amount > 0)) throw invalid('Le montant du virement doit être positif.')
    const from = findAccount(body.fromAccountId)
    const to = findAccount(body.toAccountId)
    if (from.archived || to.archived) throw invalid('Un compte archivé ne peut pas recevoir de virement.')
    const common = { date: body.date || today, memo: sanitizeMemo(body.memo), paymentMode: 'TRANSFER', validated: body.validated !== false }
    const debit = newTransaction({ ...common, accountId: from.id, amount: -amount })
    transactions.push(debit)
    const credit = newTransaction({ ...common, accountId: to.id, amount, transferTransactionId: debit.id })
    transactions.push(credit)
    debit.transferTransactionId = credit.id
    return [toDto(debit), toDto(credit)]
  }

  function split(id, body) {
    const original = findTransaction(id)
    if (original.transferTransactionId != null) throw invalid('Un virement ne peut pas être divisé.')
    if (original.balanceAdjustment) throw invalid('Un ajustement de solde ne peut pas être divisé.')
    const firstAmount = amountOrNull(body.firstAmount, 'Le montant de la 1re partie')
    if (!firstAmount) throw invalid('Le montant de la 1re partie est obligatoire et ne peut pas être nul.')
    if (Math.sign(firstAmount) !== Math.sign(original.amount)) throw invalid("Le montant de la 1re partie doit avoir le même signe que le montant d'origine.")
    if (Math.abs(firstAmount) >= Math.abs(original.amount)) {
      throw invalid("Le montant de la 1re partie doit être strictement inférieur, en valeur absolue, au montant d'origine.")
    }
    const secondAmount = rapports.toEuros(rapports.toCents(original.amount) - rapports.toCents(firstAmount))
    original.splitFromAmount ??= original.amount
    Object.assign(original, { amount: firstAmount, categoryId: categoryOrNull(body.firstCategoryId), memo: sanitizeMemo(body.firstMemo) })
    const second = newTransaction({
      accountId: original.accountId, date: original.date, amount: secondAmount, payeeId: original.payeeId,
      paymentMode: original.paymentMode, validated: original.validated, periodicExpense: original.periodicExpense,
      exceptional: original.exceptional, categoryId: categoryOrNull(body.secondCategoryId), memo: sanitizeMemo(body.secondMemo)
    })
    transactions.push(second)
    return [toDto(original), toDto(second)]
  }

  function undoSplit(id, body) {
    const previous = body.original
    if (!previous || body.secondPartId == null || Number(body.secondPartId) === Number(id)) {
      throw invalid("La transaction d'origine et sa 2e partie sont obligatoires.")
    }
    const originalAmount = requiredFields(previous)
    const first = findTransaction(id)
    const second = findTransaction(body.secondPartId)
    const total = rapports.toCents(first.amount) + rapports.toCents(second.amount)
    if (first.accountId !== second.accountId || total !== rapports.toCents(originalAmount)) {
      throw new DemoError(409, 'Cette division ne peut plus être annulée : ses parties ont été modifiées.')
    }
    transactions = transactions.filter(t => t.id !== second.id)
    applyTransactionPayload(first, previous)
    first.splitFromAmount = previous.splitFromAmount ?? null
    pruneOrphanPayees([second.payeeId])
    return toDto(first)
  }

  /** Recrée des transactions supprimées à partir de leur état d'avant, virements reliés. */
  function restore(snapshots) {
    if (!snapshots?.length) throw invalid('Aucune transaction à restaurer.')
    const restored = new Map()
    for (const snapshot of snapshots) {
      if (snapshot?.id == null) throw invalid("Chaque transaction à restaurer doit indiquer son identifiant d'origine.")
      if (restored.has(snapshot.id)) continue
      const t = newTransaction({
        balanceAdjustment: Boolean(snapshot.balanceAdjustment), bankLabel: snapshot.bankLabel ?? null,
        duplicateIgnored: Boolean(snapshot.duplicateIgnored), splitFromAmount: snapshot.splitFromAmount ?? null
      })
      if (!transactions.some(x => x.id === snapshot.id)) t.id = snapshot.id
      applyTransactionPayload(t, snapshot.transferTransactionId != null ? { ...snapshot, payee: null } : snapshot)
      if (snapshot.transferTransactionId != null) t.paymentMode = 'TRANSFER'
      transactions.push(t)
      restored.set(snapshot.id, t)
    }
    for (const snapshot of snapshots) {
      const twin = restored.get(snapshot.transferTransactionId)
      if (twin) restored.get(snapshot.id).transferTransactionId = twin.id
    }
    return [...restored.values()].map(toDto)
  }

  function deletePending(accountId) {
    const pending = transactions.filter(t => !t.validated && (accountId == null || t.accountId === Number(accountId))
      && !(twinOf(t)?.validated))
    const deletedIds = pending.length ? deleteTransactions(pending.map(t => t.id)) : []
    return { deleted: deletedIds.length, deletedIds }
  }

  function validateAll(accountId) {
    const pending = transactions.filter(t => !t.validated && (accountId == null || t.accountId === Number(accountId)))
    pending.forEach(t => setValidatedWithTwin(t, true))
    return { validated: pending.length }
  }

  function toggle(id, apply) {
    const t = findTransaction(id)
    apply(t)
    return toDto(t)
  }

  function adjustBalance(id, { date, actualBalance }) {
    if (!date) throw invalid('La date est obligatoire.')
    if (date > today) throw invalid('La date ne peut pas être dans le futur.')
    const actual = amountOrNull(actualBalance, 'Le solde réel')
    if (actual === null) throw invalid('Le solde réel est obligatoire.')
    const account = findAccount(id)
    let cents = rapports.toCents(account.initialBalance)
    for (const t of transactions) if (t.accountId === account.id && t.date <= date) cents += rapports.toCents(t.amount)
    const gap = rapports.toCents(actual) - cents
    if (gap === 0) throw invalid('Le solde est déjà juste à cette date : aucun ajustement nécessaire.')
    const adjustment = newTransaction({ accountId: account.id, date, amount: rapports.toEuros(gap), balanceAdjustment: true })
    transactions.push(adjustment)
    return toDto(adjustment)
  }

  // -- Comptes, catégories, prêts ---------------------------------------------

  function applyAccountPayload(account, body) {
    const initialBalance = amountOrNull(body.initialBalance, 'Le solde initial') ?? 0
    Object.assign(account, {
      name: requiredText(body.name, 'Le nom du compte est obligatoire.'),
      type: body.type || account.type || 'CHECKING',
      initialBalance,
      currency: body.currency || account.currency || 'EUR',
      notes: body.notes?.trim() || null,
      archived: Boolean(body.archived)
    })
    return account
  }

  function deleteAccount(id) {
    const account = findAccount(id)
    const count = transactions.filter(t => t.accountId === account.id).length
    if (count) throw new DemoError(409, `Ce compte contient ${count} transaction(s). Archivez-le plutôt que de le supprimer afin de conserver votre historique.`)
    accounts.splice(accounts.indexOf(account), 1)
  }

  const subtreeIds = id => [id, ...categories.filter(c => c.parentId === id).flatMap(c => subtreeIds(c.id))]

  function applyCategoryPayload(category, body) {
    const name = requiredText(body.name, 'Le nom de la catégorie est obligatoire.')
    const parentId = categoryOrNull(body.parentId)
    if (parentId != null && category.id != null && subtreeIds(category.id).includes(parentId)) {
      throw invalid('Une catégorie ne peut pas être rangée sous elle-même ou sous une de ses sous-catégories.')
    }
    const sibling = categories.find(c => c.id !== category.id && c.parentId === parentId && normalized(c.name) === normalized(name))
    if (sibling) throw invalid(`La catégorie « ${sibling.name} » existe déjà à cet endroit.`)
    const parent = categories.find(c => c.id === parentId)
    Object.assign(category, {
      name,
      parentId,
      type: parent?.type ?? body.type ?? category.type ?? 'EXPENSE',
      icon: body.icon || null,
      hidden: body.hidden ?? category.hidden ?? false,
      annualized: body.annualized ?? category.annualized ?? false
    })
    return category
  }

  function deleteCategory(id) {
    const category = find(categories, id, 'Catégorie')
    const subtree = subtreeIds(category.id)
    const count = transactions.filter(t => subtree.includes(t.categoryId)).length
    if (count) {
      const scope = subtree.length > 1 ? "Cette catégorie ou l'une de ses sous-catégories est utilisée" : 'Cette catégorie est utilisée'
      throw new DemoError(409, `${scope} par ${count} transaction(s). Fusionnez-la avec une autre catégorie plutôt que de la supprimer.`)
    }
    for (const payee of payees) if (subtree.includes(payee.categoryId)) payee.categoryId = null
    for (const removed of subtree) categories.splice(categories.findIndex(c => c.id === removed), 1)
  }

  function mergeCategories({ sourceIds, targetId }) {
    const target = find(categories, targetId, 'Catégorie')
    for (const sourceId of sourceIds ?? []) {
      if (Number(sourceId) === target.id) continue
      const source = find(categories, sourceId, 'Catégorie')
      if (subtreeIds(source.id).includes(target.id)) throw invalid('Une catégorie ne peut pas être fusionnée dans une de ses sous-catégories.')
      for (const t of transactions) if (t.categoryId === source.id) t.categoryId = target.id
      for (const p of payees) if (p.categoryId === source.id) p.categoryId = target.id
      for (const child of categories.filter(c => c.parentId === source.id)) child.parentId = target.id
      categories.splice(categories.indexOf(source), 1)
    }
    return target
  }

  function mergePayees({ sourceIds, targetId, pattern }) {
    if (targetId == null) throw invalid('Le tiers à conserver est obligatoire.')
    const target = find(payees, targetId, 'Tiers')
    for (const sourceId of sourceIds ?? []) {
      if (sourceId == null || Number(sourceId) === target.id) continue
      const source = find(payees, sourceId, 'Tiers')
      for (const t of transactions) if (t.payeeId === source.id) t.payeeId = target.id
      target.categoryId ??= source.categoryId
      payees.splice(payees.indexOf(source), 1)
    }
    if (typeof pattern === 'string' && pattern.trim()) target.pattern = pattern.split(';').map(s => s.trim()).filter(Boolean).join(';')
    return target
  }

  function applyLoanPayload(loan, body) {
    const principal = amountOrNull(body.principal, 'Le capital emprunté')
    const monthlyPayment = amountOrNull(body.monthlyPayment, 'Le montant de la mensualité')
    const annualRate = Number(body.annualRate)
    const termMonths = Number(body.termMonths)
    if (!(principal > 0)) throw invalid('Le capital emprunté doit être positif.')
    if (!(monthlyPayment > 0)) throw invalid('La mensualité doit être positive.')
    if (!(annualRate >= 0) || annualRate > 999.999) throw invalid('Le taux annuel doit être compris entre 0 et 999,999 %.')
    if (!Number.isInteger(termMonths) || termMonths < 1) throw invalid('La durée doit être d’au moins un mois.')
    if (!body.startDate) throw invalid('La date de la première échéance est obligatoire.')
    Object.assign(loan, {
      name: requiredText(body.name, 'Le nom du prêt est obligatoire.'),
      principal, monthlyPayment, annualRate: Math.round(annualRate * 1000) / 1000, termMonths,
      startDate: body.startDate,
      monthlyInsurance: amountOrNull(body.monthlyInsurance, "Le montant de l'assurance"),
      notes: body.notes?.trim() || null
    })
    return loanDto(loan)
  }

  // -- Routes -----------------------------------------------------------------

  const created = (items, item) => {
    item.id = nextId(items)
    items.push(item)
    return item
  }

  /** [méthode, chemin (:id = nombre), traitement(id, paramètres, corps)] */
  const routes = [
    ['get', '/accounts', () => accounts],
    ['get', '/accounts/balances', balances],
    ['post', '/accounts', (_, __, body) => created(accounts, applyAccountPayload({}, body))],
    ['put', '/accounts/:id', (id, _, body) => applyAccountPayload(findAccount(id), body)],
    ['delete', '/accounts/:id', id => deleteAccount(id)],
    ['post', '/accounts/:id/balance-adjustment', (id, params) => adjustBalance(id, params)],

    ['get', '/categories', () => categories],
    ['get', '/categories/:id', id => find(categories, id, 'Catégorie')],
    ['post', '/categories', (_, __, body) => {
      const category = applyCategoryPayload({ id: null }, body)
      return created(categories, category)
    }],
    ['put', '/categories/:id', (id, _, body) => applyCategoryPayload(find(categories, id, 'Catégorie'), body)],
    ['delete', '/categories/:id', id => deleteCategory(id)],
    ['post', '/categories/:id/toggle-hidden', id => {
      const category = find(categories, id, 'Catégorie')
      category.hidden = !category.hidden
      return category
    }],
    ['post', '/categories/:id/toggle-annualized', id => {
      const category = find(categories, id, 'Catégorie')
      category.annualized = !category.annualized
      return category
    }],
    ['post', '/categories/merge', (_, __, body) => mergeCategories(body)],

    ['get', '/payees', () => payees],
    ['get', '/payees/computed-label-cleanup', () => state.computedLabelCleanup],
    ['post', '/payees', (_, __, body) => created(payees, applyPayeePayload({ id: null }, body))],
    ['put', '/payees/:id', (id, _, body) => applyPayeePayload(find(payees, id, 'Tiers'), body)],
    ['delete', '/payees/:id', id => {
      const payee = find(payees, id, 'Tiers')
      const count = transactions.filter(t => t.payeeId === payee.id).length
      if (count) throw new DemoError(409, `Ce tiers est utilisé par ${count} transaction(s). Fusionnez-le avec un autre tiers plutôt que de le supprimer.`)
      payees.splice(payees.indexOf(payee), 1)
    }],
    ['post', '/payees/merge', (_, __, body) => mergePayees(body)],

    ['get', '/transactions', () => [...transactions].sort(byDateDescIdDesc).map(toDto)],
    ['post', '/transactions', (_, __, body) => {
      const t = newTransaction({})
      applyTransactionPayload(t, body)
      transactions.push(t)
      return toDto(t)
    }],
    ['put', '/transactions/bulk', (_, __, body) => bulkUpdate(body)],
    ['delete', '/transactions/bulk', (_, __, body) => ({ deleted: deleteTransactions(body).length })],
    ['delete', '/transactions/pending', (_, params) => deletePending(params.accountId)],
    ['put', '/transactions/:id', (id, _, body) => {
      const t = findTransaction(id)
      const previousPayee = t.payeeId
      applyTransactionPayload(t, body)
      const twin = twinOf(t)
      if (twin) syncTransferTwin(t, twin)
      pruneOrphanPayees([previousPayee])
      return toDto(t)
    }],
    ['delete', '/transactions/:id', id => {
      findTransaction(id)
      deleteTransactions([id])
    }],
    ['post', '/transactions/validate-all', (_, params) => validateAll(params.accountId)],
    ['post', '/transactions/:id/toggle-validated', id => toggle(id, t => setValidatedWithTwin(t, !t.validated))],
    ['post', '/transactions/:id/toggle-periodic-expense', id => toggle(id, t => { t.periodicExpense = !t.periodicExpense })],
    ['post', '/transactions/:id/toggle-exceptional', id => toggle(id, t => { t.exceptional = !t.exceptional })],
    ['post', '/transactions/:id/split', (id, _, body) => split(id, body)],
    ['post', '/transactions/:id/undo-split', (id, _, body) => undoSplit(id, body)],
    ['post', '/transactions/transfer', (_, __, body) => createTransfer(body)],
    ['post', '/transactions/undo-creation', (_, __, body) => ({ deleted: deleteTransactions(body).length })],
    ['post', '/transactions/restore', (_, __, body) => restore(body)],
    ['get', '/transactions/duplicates', duplicates],
    ['get', '/transactions/duplicates/count', () => ({ count: duplicates().length })],
    ['post', '/transactions/mark-not-duplicate', (_, __, body) => {
      for (const id of body ?? []) findTransaction(id).duplicateIgnored = true
    }],
    ['post', '/transactions/unmark-not-duplicate', (_, __, body) => {
      for (const id of body ?? []) findTransaction(id).duplicateIgnored = false
    }],
    ['get', '/transactions/periodic-suggestions', periodicSuggestions],
    ['post', '/transactions/ignore-periodic-suggestion', (_, __, body) => {
      for (const id of body ?? []) findTransaction(id).periodicSuggestionIgnored = true
    }],
    ['post', '/transactions/unignore-periodic-suggestion', (_, __, body) => {
      for (const id of body ?? []) findTransaction(id).periodicSuggestionIgnored = false
    }],

    ['get', '/reports/expenses-by-category', (_, params) => rapports.expensesByCategory(reportData(), params, today)],
    ['get', '/reports/monthly-category-analysis', (_, params) => rapports.monthlyCategoryAnalysis(reportData(), params, today)],
    ['get', '/reports/monthly-savings', (_, params) => rapports.monthlySavings(reportData(), params, today)],
    ['get', '/reports/balance-forecast', (_, params) => rapports.balanceForecast(reportData(), params, today)],
    ['get', '/reports/periodic-expenses', () => rapports.periodicExpenses(reportData(), today, payeeLabel)],
    ['get', '/reports/cell-transactions', (_, params) => rapports.cellTransactions(reportData(), params, today, toDto)],

    ['get', '/loans', () => loans.map(loanDto)],
    ['get', '/loans/:id/schedule', id => {
      const loan = find(loans, id, 'Prêt')
      return { loan: loanDto(loan), rows: rapports.loanSchedule(loan, today) }
    }],
    ['post', '/loans', (_, __, body) => {
      const loan = { id: nextId(loans) }
      const dto = applyLoanPayload(loan, body)
      loans.push(loan)
      return dto
    }],
    ['put', '/loans/:id', (id, _, body) => applyLoanPayload(find(loans, id, 'Prêt'), body)],
    ['delete', '/loans/:id', id => {
      loans.splice(loans.indexOf(find(loans, id, 'Prêt')), 1)
    }],

    ['get', '/import/last', () => ({ dateTime: state.dateEnregistrement })],
    // Pas de sauvegarde dans la démo : aucun dossier local à montrer.
    ['get', '/sauvegarde/info', () => ({ dossier: 'Démo en ligne : pas de sauvegarde', derniere: null, nombre: 0 })]
  ].map(([method, pattern, handler]) => ({
    method,
    regex: new RegExp(`^${pattern.replace(':id', '(\\d+)')}$`),
    handler
  }))

  return {
    handle(method, path, params = {}, body = null) {
      const route = routes.find(r => r.method === method && r.regex.test(path))
      if (!route) throw unavailable()
      const id = path.match(route.regex)[1]
      const result = route.handler(id === undefined ? undefined : Number(id), params, body)
      // Copie : l'interface peut modifier ce qu'elle reçoit (tri, champs ajoutés).
      return result === undefined ? null : structuredClone(result)
    }
  }
}

// --- Adaptateur axios ---------------------------------------------------------

let server = null

function loadServer() {
  server ??= fetch(new URL('donnees-demo.json', document.baseURI))
    .then(response => {
      if (!response.ok) throw new Error(`donnees-demo.json : HTTP ${response.status}`)
      return response.json()
    })
    .then(recording => {
      const today = todayIso()
      return createDemoServer(shiftRecording(recording, today), today)
    })
  return server
}

/** Erreur au format d'axios, message lu par services/errors.js (response.data.error). */
function failure(config, status, message) {
  const error = new Error(message)
  error.config = config
  error.response = { status, data: { error: message }, headers: {}, config }
  return error
}

/** Corps de la requête : JSON déjà sérialisé par axios ; un envoi de fichier n'est pas pris en charge. */
function requestBody(data) {
  if (typeof data !== 'string') return data ?? null
  return data ? JSON.parse(data) : null
}

/** Adaptateur axios : répond depuis le serveur en mémoire. */
export async function demoAdapter(config) {
  const method = (config.method || 'get').toLowerCase()
  const url = new URL(config.url, 'http://demo')
  const params = { ...Object.fromEntries(url.searchParams), ...config.params }
  const demo = await loadServer()
  try {
    const data = demo.handle(method, url.pathname, params, requestBody(config.data))
    return { data, status: data === null ? 204 : 200, statusText: 'OK', headers: {}, config }
  } catch (error) {
    if (error instanceof DemoError) throw failure(config, error.status, error.message)
    throw failure(config, 500, error.message)
  }
}
