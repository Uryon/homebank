<template>
  <div class="dashboard-page">
    <div class="page-header">
      <div>
        <h1>Tableau de bord</h1>
        <div class="subtitle">Vue d'ensemble de vos finances</div>
      </div>
      <div class="month-nav">
        <button
          class="month-nav-btn"
          @click="goToPreviousMonth"
          title="Mois précédent (←)"
          aria-label="Mois précédent"
        ><Icon name="chevron-left" size="sm" /></button>
        <button
          class="month-nav-label month-nav-label-btn"
          :disabled="isCurrentMonth"
          @click="goToCurrentMonth"
          title="Revenir au mois actuel"
        >{{ monthLabel }}</button>
        <button
          class="month-nav-btn"
          @click="goToNextMonth"
          title="Mois suivant (→)"
          aria-label="Mois suivant"
        ><Icon name="chevron-right" size="sm" /></button>
      </div>
    </div>

    <div v-if="reportsLoadFailed" class="card reports-error" role="alert">
      <span>Les rapports n'ont pas pu être chargés ({{ monthLabel }}). Vos données n'ont pas été modifiées.</span>
      <button class="btn secondary" type="button" @click="loadMonthlyReports">Réessayer</button>
    </div>

    <GettingStartedCard v-if="showGettingStarted" :steps="gettingStarted" class="screen-only" @dismiss="hideGettingStarted" />

    <nav v-if="todoItems.length" class="todo-banner" aria-label="À traiter">
      <span class="todo-banner-title">À traiter</span>
      <RouterLink v-for="item in todoItems" :key="item.key" :to="item.to" class="todo-banner-item">
        {{ item.label }}
        <Icon name="chevron-right" size="sm" />
      </RouterLink>
    </nav>

    <KpiCards
      :total-balance="totalBalance"
      :balance-known="balanceKnown"
      :forecast-points="forecast.points"
      :monthly-analysis="monthlyAnalysis"
      :viewed-month-start="viewedMonthStart"
      :month-label="monthLabel"
    />

    <!-- Liste des comptes : réservée à l'export PDF (voir AccountsPrintCard.vue). -->
    <AccountsPrintCard :accounts="accounts" :balances="balances" />

    <!-- Aucune opération encore : un message plutôt que des graphiques et tableaux à zéro. -->
    <div v-if="noTransactionsYet" class="empty-state">
      <span>Les graphiques et l'analyse mois par mois apparaîtront ici dès vos premières opérations.</span>
      <div class="empty-state-actions">
        <RouterLink class="btn" to="/import">Importer un relevé</RouterLink>
        <RouterLink class="btn secondary" to="/guide">Comment ça marche</RouterLink>
      </div>
    </div>

    <template v-else>
      <div class="card forecast-card chart-card" :class="{ 'section-collapsed': isCollapsed('solde') }">
        <ForecastChart :points="forecast.points" :loan-owned-series="loanOwnedSeries" :monthly-trend="forecast.monthlyTrend" />
      </div>

      <div class="top-row-grid">
        <div class="card compact-card savings-card chart-card" :class="{ 'section-collapsed': isCollapsed('epargne') }">
          <div class="card-title"><SectionToggle section="epargne" label="Épargne mensuelle" />Épargne mensuelle — {{ periodLabel }}</div>
          <div class="section-body savings-body">
            <SavingsChart :points="savingsPoints" />
            <p class="chart-note">Épargne = revenus du mois − dépenses du mois. Cliquez sur une barre pour voir les transactions du mois.</p>
          </div>
        </div>

        <PeriodicCards :periodic="periodicExpenses" :status="periodicStatus" />
      </div>

      <WhereMoneyCard
        :data="whereMoneyData"
        :range="whereMoneyRange"
        :scope="whereMoneyScope"
        :month-label="monthLabel"
        :period-label="whereMoneyPeriodLabel"
        :unavailable="reportsLoadFailed"
        :loading="!whereMoneyLoaded"
        @update:scope="setWhereMoneyScope"
      />

      <MonthlyAnalysisTables :analysis="monthlyAnalysis" :period-label="periodLabel" :unavailable="reportsLoadFailed" />
    </template>

    <CellTransactionsPopover
      :visible="hover.visible"
      :loading="hover.loading"
      :x="hover.x"
      :y="hover.y"
      :above="hover.above"
      :title="hover.title"
      :rows="hover.rows"
      :total="hover.total"
      @stay="cancelHideTimer"
      @leave="scheduleHide"
    />
  </div>
</template>

<script setup>
/**
 * Tableau de bord : cartes du mois, graphiques et tableaux d'analyse sur une
 * fenêtre glissante de 12 mois se terminant sur le mois affiché (flèches de
 * l'en-tête). La page charge les rapports et les répartit entre ses cartes
 * (components/dashboard/), qui partagent le détail des montants au survol et
 * au clic (services/cellDetail.js).
 */
import { ref, shallowRef, onMounted, onBeforeUnmount, computed } from 'vue'
import { monthStepFromKey } from '../services/shortcuts'
import { ReportsAPI, LoansAPI, TransactionsAPI } from '../services/api'
import { needsCategory } from '../services/categories'
import { dataStore } from '../services/dataStore'
import { computeNetWorth } from '../services/accounts'
import { alertApiError } from '../services/errors'
import { onReconnect } from '../services/reconnect'
import { provideCellDetail } from '../services/cellDetail'
import { provideCollapsibleSections } from '../services/collapsibleSections'
import SectionToggle from '../components/dashboard/SectionToggle.vue'
import CellTransactionsPopover from '../components/CellTransactionsPopover.vue'
import Icon from '../components/Icon.vue'
import KpiCards from '../components/dashboard/KpiCards.vue'
import GettingStartedCard from '../components/dashboard/GettingStartedCard.vue'
import { dismissGettingStarted, gettingStartedSteps, isGettingStartedDismissed } from '../services/gettingStarted'
import AccountsPrintCard from '../components/dashboard/AccountsPrintCard.vue'
import ForecastChart from '../components/dashboard/ForecastChart.vue'
import SavingsChart from '../components/dashboard/SavingsChart.vue'
import PeriodicCards from '../components/dashboard/PeriodicCards.vue'
import WhereMoneyCard from '../components/dashboard/WhereMoneyCard.vue'
import MonthlyAnalysisTables from '../components/dashboard/MonthlyAnalysisTables.vue'
import {
  buildLoanOwnedSeries,
  dashboardTodoItems,
  last12MonthsRange,
  monthKeyOf,
  monthRange,
  monthTitle,
  monthWindowLabel
} from '../services/dashboardAnalysis'

// Détail des montants (popover au survol, transactions au clic), partagé par toutes les cartes.
const { hover, scheduleHide, cancelHideTimer } = provideCellDetail()

// Cartes repliables, état mémorisé dans le navigateur (voir services/collapsibleSections.js).
const { collapsed: collapsedSections } = provideCollapsibleSections('homebank-tableau-de-bord-replie')
function isCollapsed(section) {
  return collapsedSections.value.has(section)
}

// --- Bandeau « À traiter » : ce qui attend une action, avec un lien direct ---
// Transactions lues dans le cache partagé (comme le badge de la barre latérale) ;
// les doublons, eux, sont comptés côté backend : une requête, sans bloquer la page.
const duplicateCount = ref(0)
const todoItems = computed(() => {
  const transactions = dataStore.state.transactions
  return dashboardTodoItems({
    pending: transactions.filter(t => !t.validated).length,
    uncategorized: transactions.filter(needsCategory).length,
    duplicates: duplicateCount.value
  })
})

async function loadDuplicateCount() {
  try {
    duplicateCount.value = (await TransactionsAPI.duplicateCount()).count
  } catch {
    duplicateCount.value = 0 // point secondaire : le bandeau se passe simplement de ce chiffre
  }
}

// --- Mois affiché ---

/**
 * Dernier mois calendaire terminé (le mois en cours n'est pas complet) :
 * point de départ de la navigation. Calculé une fois : la date du jour ne
 * change pas en cours de session.
 */
const lastCompletedMonthStart = (() => {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth() - 1, 1)
})()

/**
 * Mois des cartes du haut, navigable sans limite haute (les rapports
 * affichent alors le prévisionnel, voir ServiceAnalyseMensuelle#completeAnalysisRow).
 */
const viewedMonthStart = ref(lastCompletedMonthStart)
const monthLabel = computed(() => monthTitle(viewedMonthStart.value))

function shiftViewedMonth(step) {
  viewedMonthStart.value = new Date(viewedMonthStart.value.getFullYear(), viewedMonthStart.value.getMonth() + step, 1)
  loadMonthlyReports()
}
const goToPreviousMonth = () => shiftViewedMonth(-1)
const goToNextMonth = () => shiftViewedMonth(1)

/** Vrai quand le mois affiché est déjà le dernier mois terminé (clic sur le libellé alors sans effet). */
const isCurrentMonth = computed(() => viewedMonthStart.value.getTime() === lastCompletedMonthStart.getTime())

/** Clic sur le libellé du mois : retour direct au dernier mois terminé. */
function goToCurrentMonth() {
  if (isCurrentMonth.value) return
  viewedMonthStart.value = lastCompletedMonthStart
  loadMonthlyReports()
}

/** Fenêtre de 12 mois en clair : « 12 derniers mois », ou les mois exacts dès qu'on navigue. */
const periodLabel = computed(() => {
  if (isCurrentMonth.value) return '12 derniers mois'
  const { from, to } = last12MonthsRange(viewedMonthStart.value)
  return monthWindowLabel(from, to)
})

// --- Données des rapports (shallowRef : passées telles quelles aux graphiques) ---
const forecast = shallowRef({ points: [], monthlyTrend: 0 })
const loanOwnedSeries = shallowRef(null)
const savingsPoints = shallowRef([])
const monthlyAnalysis = shallowRef(null)
const periodicExpenses = shallowRef({ expenses: { items: [], total: 0 }, revenues: { items: [], total: 0 } })
/** Chargement des périodiques : 'loading', 'ok' ou 'failed' (« Aucune dépense périodique » seulement si 'ok'). */
const periodicStatus = ref('loading')

// --- Chiffres clés (KpiCards.vue) et liste des comptes du PDF (AccountsPrintCard.vue) ---
// Comptes et soldes lus dans le cache partagé (même source que la barre latérale).
const accounts = computed(() => dataStore.state.accounts)

/*
 * Carte « Bien démarrer » : seulement une fois comptes et transactions
 * chargés (sinon elle apparaîtrait un instant à chaque ouverture), tant
 * qu'une étape reste à faire et que l'utilisateur ne l'a pas masquée.
 */
const gettingStartedHidden = ref(isGettingStartedDismissed())
const gettingStarted = computed(() => gettingStartedSteps({
  accountCount: dataStore.state.accounts.length,
  categoryCount: dataStore.state.categories.length,
  transactionCount: dataStore.state.transactions.length,
  uncategorizedCount: todoItems.value.find(item => item.key === 'uncategorized')?.count ?? 0
}))
/** Base sans aucune opération (une fois chargée) : graphiques et tableaux remplacés par un message. */
const noTransactionsYet = computed(() => dataStore.state.loaded.transactions && !dataStore.state.transactions.length)
const showGettingStarted = computed(() =>
  !gettingStartedHidden.value
  && dataStore.state.loaded.accounts
  && dataStore.state.loaded.categories
  && dataStore.state.loaded.transactions
  && gettingStarted.value.some(step => !step.done)
)
function hideGettingStarted() {
  dismissGettingStarted()
  gettingStartedHidden.value = true
}
const balances = computed(() => dataStore.state.balances)
const totalBalance = computed(() => computeNetWorth(accounts.value, balances.value))
/** Soldes lus au moins une fois : sinon « — » plutôt qu'un solde de 0,00 € pris pour réel (serveur injoignable). */
const balanceKnown = computed(() => dataStore.state.loaded.accounts)

// --- « Où va mon argent ? » : mois affiché ('month') ou ses 12 mois ('year') ---
const whereMoneyScope = ref('year')
const whereMoneyData = shallowRef([])
/** Répartition reçue au moins une fois : « Chargement… » plutôt qu'un faux « Aucune dépense » avant. */
const whereMoneyLoaded = ref(false)
const whereMoneyRange = ref({ from: '', to: '' })
const whereMoneyPeriodLabel = computed(() => (whereMoneyScope.value === 'month' ? monthLabel.value : periodLabel.value))
let whereMoneyToken = 0

function whereMoneyRangeFor(monthStart) {
  return whereMoneyScope.value === 'year' ? last12MonthsRange(monthStart) : monthRange(monthKeyOf(monthStart))
}

/** Bascule mois / 12 mois : seul ce bloc est rechargé. */
async function setWhereMoneyScope(scope) {
  const previousScope = whereMoneyScope.value
  if (previousScope === scope) return
  whereMoneyScope.value = scope
  const token = ++whereMoneyToken
  const range = whereMoneyRangeFor(viewedMonthStart.value)
  try {
    const data = await ReportsAPI.expensesByCategory(range)
    if (token !== whereMoneyToken) return
    whereMoneyRange.value = range
    whereMoneyData.value = data
  } catch (e) {
    if (token !== whereMoneyToken) return
    // Les données affichées sont restées celles de l'ancienne période : le
    // sélecteur et le titre y reviennent aussi, sinon ils les présentaient
    // comme celles du choix qui a échoué.
    whereMoneyScope.value = previousScope
    alertApiError('Erreur lors du chargement de la répartition des dépenses', e)
  }
}

// --- Chargement ---

/**
 * Prêts et échéanciers : indépendants du mois affiché, chargés une seule fois
 * pour la visite (et non à chaque flèche) ; un échec est retenté au
 * chargement suivant.
 */
let loansPromise = null
function loadLoans() {
  if (!loansPromise) {
    loansPromise = LoansAPI.list().then(async (loansList) => ({
      loansList,
      schedules: await Promise.all(loansList.map(l => LoansAPI.schedule(l.id)))
    }))
    loansPromise.catch(() => { loansPromise = null })
  }
  return loansPromise
}

// Jeton du dernier chargement mensuel : en cliquant vite sur les flèches, une
// réponse plus ancienne arrivée en dernier affichait sinon un autre mois.
let monthlyReportsToken = 0
/** Dernier chargement des rapports en échec : encadré « Réessayer ». */
const reportsLoadFailed = ref(false)

/**
 * Recharge tout ce qui dépend du mois affiché : cartes du haut, solde,
 * épargne, « Où va mon argent ? » et tableaux d'analyse, pour que tout le
 * tableau de bord se décale ensemble.
 */
async function loadMonthlyReports() {
  const token = ++monthlyReportsToken
  // Fenêtre glissante de 12 mois se terminant sur le mois affiché.
  const referenceMonth = monthKeyOf(viewedMonthStart.value)
  whereMoneyToken++ // une bascule mois / 12 mois encore en vol est remplacée par ce chargement
  const range = whereMoneyRangeFor(viewedMonthStart.value)
  let reports
  try {
    reports = await Promise.all([
      ReportsAPI.balanceForecast({ referenceMonth }),
      ReportsAPI.monthlySavings({ months: 12, referenceMonth }),
      ReportsAPI.expensesByCategory(range),
      ReportsAPI.monthlyCategoryAnalysis({ referenceMonth }),
      loadLoans()
    ])
  } catch (e) {
    if (token === monthlyReportsToken) {
      reportsLoadFailed.value = true
      clearMonthlyReports()
      alertApiError('Erreur lors du chargement des rapports', e)
    }
    return
  }
  if (token !== monthlyReportsToken) return
  reportsLoadFailed.value = false
  const [balanceForecast, savings, whereMoney, monthly, { loansList, schedules }] = reports
  forecast.value = { points: balanceForecast.points, monthlyTrend: Number(balanceForecast.monthlyTrend) }
  loanOwnedSeries.value = buildLoanOwnedSeries(balanceForecast.points, loansList, schedules)
  savingsPoints.value = savings
  whereMoneyRange.value = range
  whereMoneyData.value = whereMoney
  whereMoneyLoaded.value = true
  monthlyAnalysis.value = monthly
}

/**
 * Rapports en échec : ceux d'un autre mois ne doivent pas rester affichés sous
 * le libellé du mois demandé ; les cartes affichent « indisponible » ou « — »
 * (voir reportsLoadFailed) au lieu de valeurs vides prises pour réelles.
 */
function clearMonthlyReports() {
  forecast.value = { points: [], monthlyTrend: 0 }
  loanOwnedSeries.value = null
  savingsPoints.value = []
  whereMoneyData.value = []
  monthlyAnalysis.value = null
}

/** Dépenses et revenus périodiques : indépendants du mois affiché (dernière occurrence connue). */
function loadPeriodicExpenses() {
  ReportsAPI.periodicExpenses()
    .then(periodic => {
      periodicExpenses.value = periodic
      periodicStatus.value = 'ok'
    })
    .catch(e => {
      periodicStatus.value = 'failed'
      alertApiError('Erreur lors du chargement du tableau de bord', e)
    })
}

/** Tout ce que la page charge elle-même, hors cache partagé (rechargé aussi au retour de la connexion). */
function loadReports() {
  loadPeriodicExpenses()
  loadDuplicateCount()
  loadMonthlyReports()
}

/**
 * Tout part en même temps. Les rapports n'attendent pas le cache partagé :
 * ce qui en dépend (icônes de catégories, soldes, bandeau « À traiter ») se
 * met à jour seul.
 */
function loadDashboard() {
  // Échec signalé par le bandeau « Serveur injoignable » d'App.vue.
  dataStore.ensureLoaded().catch(() => {})
  loadReports()
}

// Serveur de nouveau joignable (bandeau « Serveur injoignable » d'App.vue) :
// son nouvel essai ne recharge que le cache partagé, la page recharge ses rapports.
onReconnect(() => dataStore.state.loadFailed, loadReports)

/** ← / → : mois précédent / suivant, ignoré pendant qu'une fenêtre ou la palette est ouverte. */
function onMonthKeydown(event) {
  const step = monthStepFromKey(event)
  if (!step || document.querySelector('.modal-overlay, .feedback-overlay, .palette-overlay')) return
  event.preventDefault()
  shiftViewedMonth(step < 0 ? -1 : 1)
}
onMounted(() => window.addEventListener('keydown', onMonthKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onMonthKeydown)
  // Un chargement encore en vol ne doit plus rien appliquer.
  monthlyReportsToken++
  whereMoneyToken++
})

// Données demandées dès la création de la page, sans attendre son premier
// rendu : ~120 ms plus tôt (mesuré). Les graphiques se dessinent à l'arrivée
// des données, une fois leur canvas monté.
loadDashboard()
</script>

<style scoped>
/* --- Bandeau « À traiter » : liens vers ce qui attend une action --- */
.todo-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  margin-bottom: 18px;
  padding: 10px 14px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--amber);
  border-radius: var(--radius-md);
  background: var(--ink-900);
  box-shadow: var(--shadow-xs);
}
.todo-banner-title {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--amber);
  margin-right: 4px;
}
.todo-banner-item {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 4px 6px 4px 10px;
  border-radius: 999px;
  background: var(--ink-800);
  border: 1px solid var(--line);
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}
.todo-banner-item:hover { border-color: var(--azure); color: var(--azure); }
.todo-banner-item .icon { color: var(--text-faint); }
.todo-banner-item:hover .icon { color: inherit; }

/* Échec de chargement des rapports : message et bouton « Réessayer » sur une ligne. */
.reports-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 16px;
  color: var(--text-primary);
}

/*
 * position: fixed (pas sticky) : .page-header est un bandeau très court, un
 * enfant en sticky ne resterait "accroche" que tant que ce bandeau est
 * encore à l'écran, puis défilerait avec lui (testé : les flèches
 * disparaissaient des les premiers pixels de scroll). fixed les maintient
 * ancrées en haut à droite quelle que soit la position de scroll dans la
 * page. Fond translucide flouté (backdrop-filter) + bordure + ombre : reste
 * lisible par-dessus le contenu qui défile dessous sans le masquer d'un bloc
 * opaque.
 */
.month-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  position: fixed;
  top: 24px;
  /* Calée sur le bord droit du contenu : au-delà de 252 + 1600 px (sidebar +
     max-width de .main-content, voir style.css), le contenu ne s'élargit plus
     et 40px depuis le bord de la fenêtre la ferait déborder de la grille.
     100% = largeur de la fenêtre (bloc conteneur d'un élément fixed),
     1808px = 252 + 1600 - 44 (padding droit de .main-content). */
  right: max(40px, calc(100% - 1808px));
  z-index: 50;
  background: color-mix(in srgb, var(--ink-900) 78%, transparent);
  -webkit-backdrop-filter: blur(14px) saturate(1.4);
  backdrop-filter: blur(14px) saturate(1.4);
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
}
.month-nav-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--ink-800);
  color: var(--text-primary);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}
.month-nav-btn:hover:not(:disabled) {
  background: var(--ink-700);
}
.month-nav-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.month-nav-label {
  min-width: 140px;
  text-align: center;
  font-weight: 700;
  font-size: 14px;
  color: var(--text-primary);
}
.month-nav-label-btn {
  border: 0;
  background: transparent;
  font-family: inherit;
  cursor: pointer;
  border-radius: var(--radius-sm);
  padding: 4px 0;
}
.month-nav-label-btn:hover:not(:disabled) {
  background: var(--ink-800);
}
.month-nav-label-btn:disabled {
  cursor: default;
}

/* Rangée "Épargne mensuelle" + "Dépenses/Revenus périodiques" sur la même
   ligne à l'écran (demande : réduire la largeur de ces trois cartes) :
   1 colonne pour l'épargne, 2 colonnes (via .periodic-grid imbriqué) pour les
   périodiques, donc trois blocs de largeur comparable. En impression, cette
   grille est désactivée (voir @media print plus bas) pour retrouver la mise
   en page d'origine (épargne pleine largeur en page 1, périodiques en page 2
   — .periodic-grid garde son saut de page dédié, inchangé).
   Pas d'align-items: la valeur par défaut (stretch) étire la carte épargne
   (moins haute) à la même hauteur que la colonne périodiques : demande
   explicite de faire correspondre les hauteurs. */
.top-row-grid {
  display: grid;
  grid-template-columns: 1fr 2fr;
  gap: 20px;
  margin-bottom: 28px;
}
@media (max-width: 1100px) {
  .top-row-grid { grid-template-columns: 1fr; }
}

/* La carte « Épargne mensuelle » est étirée à la hauteur des cartes
   périodiques voisines (stretch de .top-row-grid) : colonne flex dont le
   graphique (voir SavingsChart.vue) absorbe l'espace restant. */
.savings-card {
  display: flex;
  flex-direction: column;
}
.savings-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
}

/* Sur mobile, la navigation est déjà collée en haut de l'écran : un sélecteur
   de mois en position fixe la recouvrirait. Il rejoint le flux de l'en-tête. */
@media (max-width: 760px) {
  /* Une seule ligne sur toute la largeur : flèches aux bords, mois au centre. */
  .month-nav {
    position: static;
    width: 100%;
    max-width: 100%;
    flex-wrap: nowrap;
    margin-bottom: 0;
  }
  .month-nav-label {
    flex: 1;
    min-width: 0;
  }
  /* Même écart sous l'en-tête que les autres pages en mobile. */
  .dashboard-page > .page-header { margin-bottom: 20px; }
}

/* Le position:fixed de .month-nav se répète sur chaque page imprimée et
   chevauche l'entete — on le desactive pour qu'il rejoigne le flux normal
   du .page-header, et on masque les flèches,
   inutiles sur un PDF. */
@media print {
  .month-nav {
    position: static;
    box-shadow: none;
    background: transparent;
    border: none;
    padding: 0;
  }
  .month-nav-btn {
    display: none;
  }
}

/* Export PDF : ni l'épargne mensuelle, ni les revenus et dépenses
   périodiques, ni « Où va mon argent ? » (demande explicite), visibles
   seulement à l'écran. Page 1 : soldes, comptes et évolution du solde ;
   viennent ensuite les tableaux de 12 mois (voir desktop/src/exportPdf.js). */
@media print {
  .top-row-grid,
  .where-money-card {
    display: none;
  }
}

/* Cartes de graphique (solde, épargne) : contenu dans components/dashboard/. */
.chart-card {
  border: 1px solid var(--line);
  box-shadow: var(--shadow-card);
}
.forecast-card { padding: 22px 24px 18px; margin-bottom: 20px; }
@media (max-width: 640px) {
  .forecast-card { padding: 16px; }
}

/* PDF : interrupteur des prêts remplacé par une légende fixe (voir ForecastChart.vue),
   flèches des liens « À traiter » retirées (non cliquables sur papier). */
@media print {
  .todo-banner-item .icon {
    display: none;
  }
}
</style>
