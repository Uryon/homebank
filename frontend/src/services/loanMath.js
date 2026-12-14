/**
 * Mensualité théorique (hors assurance) d'un prêt amortissable à taux fixe :
 * P × r / (1 − (1 + r)^−n), avec r le taux mensuel ; P / n à taux nul.
 * Arrondie au centime. Renvoie null tant que capital ou durée manquent.
 */
export function monthlyPaymentFor(principal, annualRatePercent, termMonths) {
  const capital = Number(principal)
  const months = Number(termMonths)
  // NaN (saisie vide ou illisible) refusé explicitement : « capital <= 0 » seul le laisserait passer.
  if (Number.isNaN(capital) || capital <= 0 || Number.isNaN(months) || months <= 0) return null
  const monthlyRate = Number(annualRatePercent || 0) / 100 / 12
  const payment = monthlyRate === 0
    ? capital / months
    : capital * monthlyRate / (1 - (1 + monthlyRate) ** -months)
  return Math.round(payment * 100) / 100
}

/** Durée maximale d'un prêt, même limite que le backend (ServicePret#MAX_TERM_MONTHS). */
export const MAX_TERM_MONTHS = 600

/** Message d'erreur du champ Durée, vide si la durée est valide. */
export function termMonthsError(termMonths) {
  if (!termMonths) return 'Saisissez la durée en mois.'
  if (termMonths > MAX_TERM_MONTHS) return `La durée ne peut pas dépasser ${MAX_TERM_MONTHS} mois (50 ans).`
  return ''
}

/**
 * Message d'erreur du champ Taux, vide si le taux est valide. Champ vidé :
 * `v-model.number` donne '' (envoyé null), refusé par ServicePret ; 0 reste
 * accepté (prêt sans intérêts).
 */
export function annualRateError(annualRate) {
  if (annualRate === '' || annualRate == null) return 'Saisissez le taux (0 pour un prêt sans intérêts).'
  if (annualRate < 0) return 'Le taux ne peut pas être négatif.'
  return ''
}

/** Vrai si le prêt a une assurance : la mensualité affichée l'inclut, l'échéancier non. */
export function hasInsurance(loan) {
  return (loan?.monthlyInsurance || 0) > 0
}

/** Mensualité totale payée chaque mois : remboursement et assurance. */
export function totalMonthly(loan) {
  return (loan.monthlyPayment || 0) + (loan.monthlyInsurance || 0)
}

/** Prêt en cours : capital encore dû (un prêt remboursé reste enregistré, à 0). */
export function isOngoingLoan(loan) {
  return Number(loan?.currentRemainingBalance) > 0
}

/** Prêt affiché à l'ouverture : le premier encore en cours, sinon le premier tout court. */
export function defaultLoan(loans) {
  return loans.find(isOngoingLoan) ?? loans[0] ?? null
}

/** Capital déjà remboursé = ce qui vous appartient réellement dans le bien financé. */
export function ownedAmount(loan) {
  return (loan.principal || 0) - (loan.currentRemainingBalance || 0)
}

export function ownedPercent(loan) {
  if (!loan.principal) return 0
  return Math.round((ownedAmount(loan) / loan.principal) * 100)
}

/** Avancement du remboursement en %, borné à 0–100 pour la barre de progression. */
export function progressPercent(loan) {
  if (!loan.principal) return 0
  const paid = loan.principal - loan.currentRemainingBalance
  return Math.min(100, Math.max(0, (paid / loan.principal) * 100))
}

/** Paramètres saisis d'un prêt (sans les valeurs calculées par le backend), pour le recréer à l'identique. */
export function loanPayload(loan) {
  const { name, principal, annualRate, termMonths, startDate, monthlyPayment, monthlyInsurance, notes } = loan
  return { name, principal, annualRate, termMonths, startDate, monthlyPayment, monthlyInsurance, notes }
}

/** Échéancier avec `isCurrent` sur la première échéance non payée (ligne mise en évidence). */
export function markCurrentRow(schedule) {
  let currentAssigned = false
  return schedule.map(row => {
    const isCurrent = !currentAssigned && !row.paid
    if (isCurrent) currentAssigned = true
    return { ...row, isCurrent }
  })
}

/**
 * Date d'une échéance au format jj/mm/aaaa. Repli « — » (au lieu de « »
 * côté format.js) : une échéance sans date doit rester visuellement signalée
 * dans le tableau d'amortissement, contrairement à un mémo vide.
 */
export function formatScheduleDate(iso) {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/**
 * Libellé de l'axe du graphique pour l'échéance d'index donné : l'année si
 * elle ouvre une année retenue, sinon rien. Au plus ~`maxTicks` repères
 * (12 par défaut), quelle que soit la durée du prêt : voir maxYearTicks pour
 * l'adapter à la largeur du graphique.
 *
 * Les repères tombent tous sur une première échéance de l'année : un prêt
 * commencé en octobre ne porte pas son année sur sa première échéance, sans
 * quoi l'écart entre les deux premiers repères était plus court que les
 * autres (« 2023 » en octobre, puis « 2025 » en janvier). Exception : un
 * échéancier qui ne change jamais d'année garde son unique repère.
 */
export function yearTickLabel(rows, index, maxTicks = 12) {
  const year = Number(rows[index]?.date?.slice(0, 4))
  if (!year) return ''
  const firstYear = Number(rows[0].date.slice(0, 4))
  const lastYear = Number(rows[rows.length - 1].date.slice(0, 4))
  const startsInJanuary = rows[0].date.slice(5, 7) === '01'
  const firstLabeledYear = startsInJanuary || firstYear === lastYear ? firstYear : firstYear + 1

  const opensYear = index === 0 ? year === firstLabeledYear : Number(rows[index - 1].date.slice(0, 4)) !== year
  if (!opensYear) return ''
  const step = Math.max(1, Math.ceil((lastYear - firstLabeledYear + 1) / maxTicks))
  return (year - firstLabeledYear) % step === 0 ? String(year) : ''
}

/** Place minimale d'un repère d'année sur l'axe (libellé « 2024 » et marge), en px. */
const YEAR_TICK_MIN_SPACING = 64

/**
 * Nombre de repères d'année que l'axe peut porter sans que les libellés se
 * touchent : sur téléphone, 12 années sur ~310 px étaient collées les unes
 * aux autres. Entre 2 et 12.
 */
export function maxYearTicks(axisWidth) {
  return Math.min(12, Math.max(2, Math.floor((axisWidth || 0) / YEAR_TICK_MIN_SPACING)))
}
