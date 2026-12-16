<template>
  <div class="card-grid">
    <div class="card kpi">
      <div class="stat-label">Solde total</div>
      <div class="stat-value amount" :class="balanceKnown ? totalBalanceClass : null">
        <Money v-if="balanceKnown" :value="totalBalance" />
        <span v-else class="kpi-unknown" title="Soldes indisponibles : le serveur n'a pas pu être joint">—</span>
      </div>
      <div class="kpi-foot">
        <span v-if="balanceDelta" class="kpi-delta" :class="balanceDelta.tone">{{ balanceDelta.text }}</span>
        <Sparkline :values="balanceSeries" color="var(--hero-sparkline)" />
      </div>
    </div>
    <div v-for="kpi in monthKpis" :key="kpi.key" class="card kpi">
      <div class="stat-label">
        {{ kpi.label }} ({{ monthInSentence }})
        <span v-if="summary.forecast" class="forecast-badge">Prévu</span>
        <InfoTip v-if="summary.forecast" label="montant prévu" class="screen-only">
          Le mois n'est pas terminé : ce montant est une prévision, la moyenne des mois précédents.
        </InfoTip>
      </div>
      <div class="stat-value amount" :class="monthKnown ? [kpi.tone, { 'forecast-cell': summary.forecast }] : null">
        <Money v-if="monthKnown" :value="kpi.value" />
        <span v-else class="kpi-unknown" title="Montant pas encore chargé, ou indisponible">—</span>
      </div>
      <div v-if="kpi.rate" class="kpi-rate">{{ kpi.rate }}</div>
      <div v-if="kpi.yearAgo" class="kpi-yoy" :class="kpi.yearAgo.tone" :title="kpi.yearAgo.title">{{ kpi.yearAgo.text }}</div>
      <div class="kpi-foot">
        <span v-if="kpi.delta" class="kpi-delta" :class="kpi.delta.tone">{{ kpi.delta.text }}</span>
        <Sparkline :values="kpi.series" :color="kpi.sparkColor" />
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * Chiffres clés du tableau de bord : solde total (avec son évolution sur
 * 12 mois) puis Revenus / Dépenses / Net du mois affiché, chacun avec sa
 * variation sur un mois, l'écart avec le même mois un an plus tôt et une
 * courbe miniature sur la fenêtre de 12 mois.
 */
import { computed } from 'vue'
import { amountToneClass } from '../../services/accounts'
import {
  balanceChangeOverPeriod,
  monthDelta,
  savingsRateLabel,
  yearAgoKpi,
  yearOverYearCoverage
} from '../../services/dashboardAnalysis'
import InfoTip from '../InfoTip.vue'
import Money from '../Money.vue'
import Sparkline from '../Sparkline.vue'

const props = defineProps({
  /** Patrimoine net, tous comptes confondus (voir computeNetWorth). */
  totalBalance: { type: Number, required: true },
  /** Soldes lus au moins une fois : sinon « — » au lieu d'un 0,00 € pris pour réel. */
  balanceKnown: { type: Boolean, default: true },
  /** Points du solde prévisionnel (ReportsAPI.balanceForecast) : seuls les points réels font la courbe. */
  forecastPoints: { type: Array, required: true },
  /** Analyse mensuelle de la fenêtre de 12 mois (ReportsAPI.monthlyCategoryAnalysis), null avant chargement. */
  monthlyAnalysis: { type: Object, default: null },
  /** Premier jour du mois affiché. */
  viewedMonthStart: { type: Date, required: true },
  /** Libellé du mois affiché (« Octobre 2026 »). */
  monthLabel: { type: String, required: true }
})

const totalBalanceClass = computed(() => amountToneClass(props.totalBalance))
/** Mois en milieu de phrase, sans majuscule : « Revenus (octobre 2026) ». */
const monthInSentence = computed(() => props.monthLabel.toLocaleLowerCase('fr-FR'))
/** Analyse du mois chargée : avant (ou en cas d'échec), « — » plutôt que 0,00 €. */
const monthKnown = computed(() => !!props.monthlyAnalysis)
/** Solde réel de fin de mois sur 12 mois (sans le prévisionnel), pour la courbe miniature du solde. */
const balanceSeries = computed(() => props.forecastPoints.filter(p => p.type !== 'previsionnel').map(p => Number(p.balance)))
const balanceDelta = computed(() => balanceChangeOverPeriod(balanceSeries.value, '12 mois'))

/**
 * Dernier mois du résumé de l'analyse mensuelle : toujours exactement le mois
 * affiché (prévisionnel compris quand on navigue dans le futur), plutôt qu'un
 * appel séparé.
 */
const summary = computed(() => props.monthlyAnalysis?.summary.at(-1) || { income: 0, expenses: 0, net: 0 })
/** Même mois un an plus tôt : dernier mois de la fenêtre précédente, si l'historique le couvre. */
const summaryYearAgo = computed(() => {
  const analysis = props.monthlyAnalysis
  if (!yearOverYearCoverage(analysis).available) return null
  return analysis.previousSummary?.at(-1) ?? null
})
const yearAgoMonthLabel = computed(() => {
  const date = new Date(props.viewedMonthStart)
  date.setFullYear(date.getFullYear() - 1)
  return date.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })
})

/** La courbe prend la couleur de la variation (bonne nouvelle = vert) : une baisse des dépenses se lit comme positive. */
function sparkColor(delta) {
  if (!delta) return 'var(--text-faint)'
  return delta.tone === 'good' ? 'var(--chart-positive)' : 'var(--chart-negative)'
}

/** Cartes Revenus / Dépenses / Net, rendues par le même gabarit. */
const monthKpis = computed(() => {
  const rows = props.monthlyAnalysis?.summary || []
  const series = (field) => rows.map(m => Number(m[field]))
  const { income, expenses, net } = summary.value
  const yearAgo = summaryYearAgo.value
  const label = yearAgoMonthLabel.value
  const kpis = [
    { key: 'income', label: 'Revenus', value: Number(income), tone: 'positive', series: series('income'), higherIsBetter: true,
      yearAgo: yearAgoKpi(income, yearAgo?.income, 'income', label) },
    { key: 'expenses', label: 'Dépenses', value: Number(expenses), tone: 'negative', series: series('expenses'), higherIsBetter: false,
      yearAgo: yearAgoKpi(expenses, yearAgo?.expenses, 'expense', label) },
    { key: 'net', label: 'Net', value: Number(net), tone: net >= 0 ? 'positive' : 'negative', series: series('net'), higherIsBetter: true,
      yearAgo: yearAgoKpi(net, yearAgo?.net, 'net', label), rate: savingsRateLabel(income, net) }
  ]
  return kpis.map(({ higherIsBetter, ...kpi }) => {
    const delta = monthDelta(kpi.series, higherIsBetter)
    return { ...kpi, delta, sparkColor: sparkColor(delta) }
  })
})
</script>

<style scoped>
.kpi-unknown { color: var(--text-faint); }
/* Taux d'épargne sous le solde du mois. */
.kpi-rate { margin-top: 4px; font-size: 12.5px; color: var(--text-muted); font-variant-numeric: tabular-nums; }
/* Même mois un an plus tôt (voir monthKpis) : teinte selon le sens de l'écart. */
.kpi-yoy { margin-top: 4px; font-size: 12.5px; font-weight: 600; color: var(--text-muted); font-variant-numeric: tabular-nums; }
.kpi-yoy.good { color: var(--mint); }
.kpi-yoy.bad { color: var(--coral); }
.kpi { display: flex; flex-direction: column; }
.kpi-foot {
  margin-top: auto;
  padding-top: 14px;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px;
}
.kpi-delta { font-size: 12.5px; font-weight: 600; white-space: nowrap; }
.kpi-delta.good { color: var(--mint); }
.kpi-delta.bad { color: var(--coral); }
/* Carte « Solde total » : teintés dédiées, lisibles sur --hero-bg. */
.kpi:first-child .kpi-delta.good { color: var(--hero-positive); }
.kpi:first-child .kpi-delta.bad { color: var(--hero-negative); }

/* Cartes Revenus/Dépenses/Net : même traitement (italique, même teinte que
   le prévisionnel du graphique et des tableaux) quand le mois affiché est
   prévisionnel (summary.forecast). */
.stat-value.forecast-cell {
  color: var(--text-muted);
  font-style: italic;
}

/* Même recette visuelle que .future-badge dans TransactionRow.vue (badge
   discret "Prévu"), dupliquee ici plutot que globalisee : les badges de ce
   type restent scoped par composant dans ce projet. */
.forecast-badge {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--ink-700);
  color: var(--text-muted);
  font-size: 10px;
  font-weight: 700;
  text-transform: none;
  letter-spacing: .04em;
  vertical-align: middle;
}
</style>
