/**
 * Rapports du tableau de bord recalculés dans le navigateur, pour la démo web
 * modifiable (voir fauxServeur.js) : mêmes règles que le serveur
 * (AttributionTransactions, ServiceRapport, ServiceAnalyseMensuelle,
 * CalculEcheancier côté backend), montants calculés en centimes.
 *
 * `data` : { accounts, categories, transactions, loans } (formats de l'API) ;
 * `today` : date du jour « AAAA-MM-JJ ».
 */

export const INCOME = 'income'
export const EXPENSE = 'expense'

// --- Montants et dates -----------------------------------------------------

export const toCents = value => Math.round(Number(value || 0) * 100)
export const toEuros = cents => cents / 100

/** Division arrondie au plus proche, moitié en s'éloignant de zéro (RoundingMode.HALF_UP). */
export function divideHalfUp(cents, divisor) {
  const quotient = Math.abs(cents) / divisor
  const rounded = Math.floor(quotient + 0.5 + 1e-9)
  return cents < 0 ? -rounded : rounded
}

const pad = n => String(n).padStart(2, '0')
const isoDate = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`
const partsOf = date => date.split('-').map(Number)
const daysInMonth = (year, month) => new Date(year, month, 0).getDate()

/** Date décalée de `months` mois, jour ramené au dernier du mois si besoin (LocalDate#plusMonths). */
export function addMonths(date, months) {
  const [year, month, day] = partsOf(date)
  const index = year * 12 + (month - 1) + months
  const newYear = Math.floor(index / 12)
  const newMonth = index - newYear * 12 + 1
  return isoDate(newYear, newMonth, Math.min(day, daysInMonth(newYear, newMonth)))
}

export const monthStart = date => `${date.slice(0, 7)}-01`
const monthEnd = date => {
  const [year, month] = partsOf(date)
  return isoDate(year, month, daysInMonth(year, month))
}
const dayBefore = date => {
  const d = new Date(`${date}T12:00:00`)
  d.setDate(d.getDate() - 1)
  return isoDate(d.getFullYear(), d.getMonth() + 1, d.getDate())
}
const monthsBetween = (from, to) => {
  const [y1, m1] = partsOf(from)
  const [y2, m2] = partsOf(to)
  return (y2 - y1) * 12 + (m2 - m1)
}

const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1)
const shortMonth = date => capitalize(MONTHS_SHORT[partsOf(date)[1] - 1])
/** « Déc. 2025 » (ServiceRapport#monthLabel). */
const monthLabel = date => `${shortMonth(date)} ${partsOf(date)[0]}`

/** Comparaison sans tenir compte de la casse (String.CASE_INSENSITIVE_ORDER). */
function compareIgnoringCase(a, b) {
  const x = String(a ?? '').toLowerCase()
  const y = String(b ?? '').toLowerCase()
  if (x === y) return 0
  return x < y ? -1 : 1
}

// --- Attribution des transactions (AttributionTransactions) ----------------

const ANNUALIZED_MONTHS = 12

/** Part d'un mois (0 à 11) d'un montant lissé sur 12 mois : le dernier prend le reste. */
export function annualizedShare(cents, monthIndex) {
  const share = divideHalfUp(cents, ANNUALIZED_MONTHS)
  return monthIndex < ANNUALIZED_MONTHS - 1 ? share : cents - share * (ANNUALIZED_MONTHS - 1)
}

/** Virement interne, ajustement de solde, transaction future ou exceptionnelle : hors des rapports. */
export function isExcludedFromReports(t, today) {
  return t.transferTransactionId != null || t.balanceAdjustment || t.date > today || t.exceptional
}

function categoryIndex(data) {
  return new Map(data.categories.map(c => [c.id, c]))
}

/**
 * Transactions attribuées à [from, to] : sur leur date, ou, pour une
 * catégorie annuelle, une part par mois des 12 mois qui suivent le paiement.
 */
function attributedTransactions(data, from, to, today) {
  const categories = categoryIndex(data)
  const result = []
  for (const t of data.transactions) {
    if (isExcludedFromReports(t, today)) continue
    const category = categories.get(t.categoryId)
    const cents = toCents(t.amount)
    if (category?.annualized) {
      const first = monthStart(t.date)
      for (let i = 0; i < ANNUALIZED_MONTHS; i++) {
        const month = addMonths(first, i)
        if (month < from || month > to) continue
        result.push({ source: t, date: month, amount: annualizedShare(cents, i), category })
      }
    } else if (t.date >= from && t.date <= to) {
      result.push({ source: t, date: t.date, amount: cents, category })
    }
  }
  return result
}

const categoryKeyOf = at => (at.category ? String(at.category.id) : 'uncategorized')

/** Net de chaque catégorie sur chaque mois (remboursements déduits), avec sa catégorie. */
function netByCategoryMonth(transactions) {
  const nets = new Map()
  for (const at of transactions) {
    const key = `${categoryKeyOf(at)}|${monthStart(at.date)}`
    const entry = nets.get(key)
    if (entry) entry.amount += at.amount
    else nets.set(key, { categoryKey: categoryKeyOf(at), category: at.category, month: monthStart(at.date), amount: at.amount })
  }
  return [...nets.values()]
}

/** Premier jour du mois d'ancrage : mois suivant referenceMonth, sinon mois en cours. */
function anchorMonth(referenceMonth, today) {
  return referenceMonth ? addMonths(monthStart(referenceMonth), 1) : monthStart(today)
}

// --- Rapports (ServiceRapport) --------------------------------------------

function categoryLabel(category, categories) {
  if (!category) return 'Non catégorisé'
  const parent = categories.get(category.parentId)
  return parent ? `${parent.name} : ${category.name}` : category.name
}

export function expensesByCategory(data, { from, to }, today) {
  const categories = categoryIndex(data)
  const totals = new Map()
  for (const net of netByCategoryMonth(attributedTransactions(data, from, to, today))) {
    if (net.amount >= 0) continue
    const label = categoryLabel(net.category, categories)
    const entry = totals.get(label) ?? { total: 0, categoryId: null, uncategorized: false }
    entry.total += -net.amount
    if (net.category) entry.categoryId ??= net.category.id
    else entry.uncategorized = true
    totals.set(label, entry)
  }
  const grandTotal = [...totals.values()].reduce((sum, e) => sum + e.total, 0)
  return [...totals.entries()]
    .sort(([, a], [, b]) => b.total - a.total)
    .map(([label, e]) => ({
      category: label,
      categoryId: e.categoryId,
      uncategorized: e.uncategorized,
      total: toEuros(e.total),
      percentage: grandTotal === 0 ? 0 : divideHalfUp(e.total * 1000, grandTotal) / 10
    }))
}

export function cellTransactions(data, { from, to, flow, categoryId, rootCategoryId, uncategorized }, today, toDto) {
  const categories = categoryIndex(data)
  const transactions = attributedTransactions(data, from, to, today)
  const nets = new Map(netByCategoryMonth(transactions).map(n => [`${n.categoryKey}|${n.month}`, n.amount]))
  const matchesFlow = at => {
    if (!flow) return true
    const net = nets.get(`${categoryKeyOf(at)}|${monthStart(at.date)}`)
    return flow === INCOME ? net > 0 : net < 0
  }
  const matchesCategory = at => {
    if (uncategorized === true || uncategorized === 'true') return !at.category
    if (categoryId != null) return at.category?.id === Number(categoryId)
    if (rootCategoryId != null) {
      for (let c = at.category; c; c = categories.get(c.parentId)) {
        if (c.id === Number(rootCategoryId)) return true
      }
      return false
    }
    return true
  }
  return transactions
    .filter(at => matchesFlow(at) && matchesCategory(at))
    // Même ordre que le serveur : date décroissante, puis ordre de saisie.
    .sort((a, b) => (a.date === b.date ? a.source.id - b.source.id : a.date < b.date ? 1 : -1))
    .map(at => ({ ...toDto(at.source), amount: toEuros(at.amount), date: at.date }))
}

/** Net (revenus − dépenses) de chaque mois de [firstMonth, firstMonth + count[. */
function monthlyNets(data, firstMonth, count, today) {
  const nets = new Map()
  if (count <= 0) return nets
  const lastDay = dayBefore(addMonths(firstMonth, count))
  for (const at of attributedTransactions(data, firstMonth, lastDay, today)) {
    const key = monthStart(at.date)
    nets.set(key, (nets.get(key) ?? 0) + at.amount)
  }
  return nets
}

/** Variation mensuelle moyenne sur les 12 vrais derniers mois terminés, en centimes. */
function averageMonthlyNet(data, today) {
  const currentMonth = monthStart(today)
  let total = 0
  for (const net of monthlyNets(data, addMonths(currentMonth, -12), 12, today).values()) total += net
  return divideHalfUp(total, 12)
}

export function monthlySavings(data, { months, referenceMonth }, today) {
  const count = Number(months)
  if (!(count >= 1 && count <= 120)) throw new Error('Le nombre de mois doit être compris entre 1 et 120.')
  const anchor = anchorMonth(referenceMonth, today)
  const currentMonth = monthStart(today)
  const average = averageMonthlyNet(data, today)
  const nets = monthlyNets(data, addMonths(anchor, -count), count, today)
  const result = []
  for (let i = count; i >= 1; i--) {
    const month = addMonths(anchor, -i)
    const forecast = month >= currentMonth
    result.push({ date: month, label: monthLabel(month), savings: toEuros(forecast ? average : nets.get(month) ?? 0), forecast })
  }
  return result
}

/** Solde cumulé de tous les comptes à une date (toutes transactions, virements compris). */
function balanceAsOf(data, date) {
  let cents = data.accounts.reduce((sum, a) => sum + toCents(a.initialBalance), 0)
  for (const t of data.transactions) if (t.date <= date) cents += toCents(t.amount)
  return cents
}

export function balanceForecast(data, { referenceMonth }, today) {
  const anchor = anchorMonth(referenceMonth, today)
  const currentMonth = monthStart(today)
  const average = averageMonthlyNet(data, today)
  const windowStart = addMonths(anchor, -12)
  let projected
  const movements = new Map()
  if (windowStart < currentMonth) {
    projected = balanceAsOf(data, dayBefore(windowStart))
    const windowEnd = addMonths(windowStart, 24)
    const lastHistoricalDay = dayBefore(currentMonth < windowEnd ? currentMonth : windowEnd)
    for (const t of data.transactions) {
      if (t.date < windowStart || t.date > lastHistoricalDay) continue
      const key = monthStart(t.date)
      movements.set(key, (movements.get(key) ?? 0) + toCents(t.amount))
    }
  } else {
    projected = balanceAsOf(data, dayBefore(currentMonth)) + average * monthsBetween(currentMonth, windowStart)
  }
  const points = []
  for (let i = -12; i <= 11; i++) {
    const month = addMonths(anchor, i)
    const end = monthEnd(month)
    const historical = month < currentMonth
    projected += historical ? movements.get(month) ?? 0 : average
    points.push({ date: end, label: monthLabel(end), balance: toEuros(projected), type: historical ? 'historique' : 'previsionnel' })
  }
  return { points, monthlyTrend: toEuros(average) }
}

/** Dernière occurrence de chaque transaction périodique de moins de 3 mois, dépenses et revenus à part. */
export function periodicExpenses(data, today, payeeName) {
  const threeMonthsAgo = addMonths(today, -3)
  const flagged = data.transactions
    .filter(t => t.periodicExpense && !isExcludedFromReports(t, today) && t.date >= threeMonthsAgo)
    .sort((a, b) => (a.date === b.date ? b.id - a.id : a.date < b.date ? 1 : -1))
  const summarize = transactions => {
    const latestByPayee = new Map()
    for (const t of transactions) {
      const key = t.payeeId != null ? `tiers-${t.payeeId}` : `id-${t.id}`
      const latest = latestByPayee.get(key) ?? []
      if (!latest.length || latest[0].date === t.date) latest.push(t)
      latestByPayee.set(key, latest)
    }
    let total = 0
    const items = [...latestByPayee.values()].map(latest => {
      const amount = latest.reduce((sum, t) => sum + Math.abs(toCents(t.amount)), 0)
      total += amount
      return { transactionId: latest[0].id, payee: payeeName(latest[0]), date: latest[0].date, amount }
    })
    items.sort((a, b) => b.amount - a.amount)
    return { items: items.map(i => ({ ...i, amount: toEuros(i.amount) })), total: toEuros(total) }
  }
  return {
    expenses: summarize(flagged.filter(t => toCents(t.amount) < 0)),
    revenues: summarize(flagged.filter(t => toCents(t.amount) >= 0))
  }
}

// --- Analyse mensuelle (ServiceAnalyseMensuelle) ---------------------------

function monthsWindow(from, end, currentMonth) {
  const months = []
  for (let month = from; month < end; month = addMonths(month, 1)) {
    const [year, number] = partsOf(month)
    months.push({ key: month, label: shortMonth(month), year, month: number, forecast: month >= currentMonth })
  }
  return months
}

const zeroed = months => new Map(months.map(m => [m.key, 0]))
const totalKey = type => `total-${type}`

function blankRow(key, category, type, months, categories) {
  const parent = category ? categories.get(category.parentId) : null
  return {
    key,
    categoryId: category?.id ?? null,
    name: category ? category.name : 'Sans catégorie',
    parentId: parent?.id ?? null,
    parentName: parent?.name ?? null,
    type,
    values: zeroed(months)
  }
}

function buildRows(transactions, months, incomeTotals, expenseTotals, categories) {
  const rows = new Map()
  for (const net of netByCategoryMonth(transactions)) {
    const type = net.amount > 0 ? INCOME : EXPENSE
    const key = `${net.categoryKey}|${type}`
    if (!rows.has(key)) rows.set(key, blankRow(key, net.category, type, months, categories))
    const row = rows.get(key)
    row.values.set(net.month, (row.values.get(net.month) ?? 0) + Math.abs(net.amount))
    if (net.amount > 0) incomeTotals.set(net.month, (incomeTotals.get(net.month) ?? 0) + net.amount)
    else if (net.amount < 0) expenseTotals.set(net.month, (expenseTotals.get(net.month) ?? 0) - net.amount)
  }
  return rows
}

function forecastAverages(data, today) {
  const currentMonth = monthStart(today)
  const totals = new Map()
  const categoriesByKey = new Map()
  let income = 0
  let expense = 0
  const transactions = attributedTransactions(data, addMonths(currentMonth, -12), dayBefore(currentMonth), today)
  for (const net of netByCategoryMonth(transactions)) {
    if (!categoriesByKey.has(net.categoryKey)) categoriesByKey.set(net.categoryKey, net.category)
    const key = `${net.categoryKey}|${net.amount > 0 ? INCOME : EXPENSE}`
    totals.set(key, (totals.get(key) ?? 0) + Math.abs(net.amount))
    if (net.amount > 0) income += net.amount
    else if (net.amount < 0) expense -= net.amount
  }
  totals.set(totalKey(INCOME), income)
  totals.set(totalKey(EXPENSE), expense)
  const averages = new Map([...totals].map(([key, total]) => [key, divideHalfUp(total, 12)]))
  return { averages, categoriesByKey }
}

/** Valeurs mois par mois, mois prévisionnels remplacés par la moyenne. */
function completedValues(values, months, average) {
  return new Map(months.map(m => [m.key, m.forecast ? average : values.get(m.key) ?? 0]))
}

const sumOf = values => [...values].reduce((sum, v) => sum + v, 0)

function completeRow(row, currentMonth, average, previousTotal) {
  const values = new Map([...row.values].map(([key, value]) => [key, key >= currentMonth ? average : value]))
  const total = sumOf(values.values())
  return {
    key: row.key,
    categoryId: row.categoryId,
    name: row.name,
    parentId: row.parentId,
    parentName: row.parentName,
    level: row.parentId == null ? 0 : 1,
    type: row.type,
    values: Object.fromEntries([...values].map(([key, value]) => [key, toEuros(value)])),
    average: toEuros(values.size ? divideHalfUp(total, values.size) : 0),
    total: toEuros(total),
    previousTotal: toEuros(previousTotal)
  }
}

function summary(months, income, expenses) {
  return months.map(m => {
    const i = income.get(m.key) ?? 0
    const e = expenses.get(m.key) ?? 0
    return { key: m.key, income: toEuros(i), expenses: toEuros(e), net: toEuros(i - e), forecast: m.forecast }
  })
}

const centsMap = row => new Map(Object.entries(row.values).map(([key, value]) => [key, toCents(value)]))

export function monthlyCategoryAnalysis(data, { referenceMonth }, today) {
  const categories = categoryIndex(data)
  const anchor = anchorMonth(referenceMonth, today)
  const from = addMonths(anchor, -12)
  const to = dayBefore(anchor)
  const currentMonth = monthStart(today)
  const previousFrom = addMonths(from, -12)
  const previousTo = dayBefore(from)

  const months = monthsWindow(from, anchor, currentMonth)
  const previousMonths = monthsWindow(previousFrom, from, currentMonth)
  const incomeTotals = zeroed(months)
  const expenseTotals = zeroed(months)
  const previousIncomeTotals = zeroed(previousMonths)
  const previousExpenseTotals = zeroed(previousMonths)

  const current = []
  const previous = []
  for (const at of attributedTransactions(data, previousFrom, to, today)) (at.date < from ? previous : current).push(at)

  const rows = buildRows(current, months, incomeTotals, expenseTotals, categories)
  const previousRows = buildRows(previous, previousMonths, previousIncomeTotals, previousExpenseTotals, categories)

  const forecast = forecastAverages(data, today)
  for (const key of forecast.averages.keys()) {
    if (key === totalKey(INCOME) || key === totalKey(EXPENSE) || rows.has(key)) continue
    const [categoryKey, type] = key.split('|')
    rows.set(key, blankRow(key, forecast.categoriesByKey.get(categoryKey), type, months, categories))
  }
  for (const previousRow of previousRows.values()) {
    if (!rows.has(previousRow.key)) rows.set(previousRow.key, { ...previousRow, values: zeroed(months) })
  }

  const averageOf = key => forecast.averages.get(key) ?? 0
  const previousTotalOf = key => sumOf(completedValues(previousRows.get(key)?.values ?? new Map(), previousMonths, averageOf(key)).values())

  const sortedRows = type => [...rows.values()]
    .filter(r => r.type === type)
    .sort((a, b) => compareIgnoringCase(a.parentName, b.parentName)
      || (a.parentId == null ? 0 : 1) - (b.parentId == null ? 0 : 1)
      || compareIgnoringCase(a.name, b.name))
    .map(r => completeRow(r, currentMonth, averageOf(r.key), previousTotalOf(r.key)))

  const previousIncome = completedValues(previousIncomeTotals, previousMonths, averageOf(totalKey(INCOME)))
  const previousExpenses = completedValues(previousExpenseTotals, previousMonths, averageOf(totalKey(EXPENSE)))
  const totalRow = (name, type, totals, previousValues) => completeRow(
    { key: totalKey(type), categoryId: null, name, parentId: null, parentName: null, type, values: completedValues(totals, months.map(m => ({ ...m, forecast: false })), 0) },
    currentMonth, averageOf(totalKey(type)), sumOf(previousValues.values()))
  const incomeTotal = totalRow('Total revenus', INCOME, incomeTotals, previousIncome)
  const expenseTotal = totalRow('Total dépenses', EXPENSE, expenseTotals, previousExpenses)

  const earliest = data.transactions.reduce((min, t) => (min == null || t.date < min ? t.date : min), null)
  return {
    from,
    to,
    months,
    income: sortedRows(INCOME),
    incomeTotal,
    expenses: sortedRows(EXPENSE),
    expenseTotal,
    summary: summary(months, centsMap(incomeTotal), centsMap(expenseTotal)),
    previousFrom,
    previousTo,
    historyStart: earliest,
    previousSummary: summary(previousMonths, previousIncome, previousExpenses)
  }
}

// --- Prêts (CalculEcheancier) ---------------------------------------------

const RATE_DIVISION_SCALE = 1e10

/** Échéancier mois par mois ; la dernière échéance solde exactement le capital. */
export function loanSchedule(loan, today) {
  const rows = []
  const monthlyRate = Math.round(Number(loan.annualRate) / 1200 * RATE_DIVISION_SCALE) / RATE_DIVISION_SCALE
  let remaining = toCents(loan.principal)
  for (let i = 1; i <= loan.termMonths && remaining > 0; i++) {
    const date = addMonths(loan.startDate, i - 1)
    const interest = divideHalfUp(Math.round(remaining * monthlyRate * 1e6), 1e6)
    let payment = toCents(loan.monthlyPayment)
    let principal = payment - interest
    if (i === loan.termMonths || principal >= remaining) {
      principal = remaining
      payment = principal + interest
    }
    remaining -= principal
    rows.push({
      date,
      interest: toEuros(interest),
      month: i,
      paid: date <= today,
      payment: toEuros(payment),
      principal: toEuros(principal),
      remainingBalance: toEuros(remaining)
    })
  }
  return rows
}

/** Prêt au format de l'API, avec ses indicateurs calculés (MappeurPret). */
export function loanWithIndicators(loan, today) {
  const schedule = loanSchedule(loan, today)
  const lastPaid = schedule.filter(r => r.paid).at(-1)
  return {
    ...loan,
    currentRemainingBalance: lastPaid ? lastPaid.remainingBalance : Number(loan.principal),
    payoffDate: schedule.at(-1)?.date ?? null,
    totalInterest: toEuros(schedule.reduce((sum, r) => sum + toCents(r.interest), 0))
  }
}
