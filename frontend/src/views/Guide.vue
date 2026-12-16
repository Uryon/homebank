<template>
  <div class="guide-page">
    <div class="page-header">
      <div>
        <h1>Comment ça marche</h1>
        <div class="subtitle">HomeBank en quelques minutes : le parcours d'un mois, puis les mots à connaître</div>
      </div>
    </div>

    <section class="card guide-section" aria-labelledby="guide-cycle">
      <h2 id="guide-cycle">Le parcours d'un mois</h2>
      <ol class="guide-steps">
        <li v-for="step in CYCLE_STEPS" :key="step.title" class="guide-step">
          <Icon :name="step.icon" class="guide-step-icon" />
          <div>
            <h3>{{ step.title }}</h3>
            <p>{{ step.text }}</p>
            <div class="guide-links">
              <RouterLink v-for="link in step.links" :key="link.label" :to="link.to" class="guide-link">
                {{ link.label }}<Icon name="chevron-right" size="sm" />
              </RouterLink>
            </div>
          </div>
        </li>
      </ol>
    </section>

    <section class="card guide-section" aria-labelledby="guide-glossary">
      <h2 id="guide-glossary">Les mots à connaître</h2>
      <dl class="guide-glossary">
        <div v-for="entry in GLOSSARY" :key="entry.term" class="guide-term">
          <dt>{{ entry.term }}</dt>
          <dd>{{ entry.definition }}</dd>
        </div>
      </dl>
    </section>

    <section class="card guide-section" aria-labelledby="guide-tips">
      <h2 id="guide-tips">Gagner du temps</h2>
      <ul class="guide-tips">
        <li v-for="tip in TIPS" :key="tip.keys">
          <kbd>{{ tip.keys }}</kbd>
          <span>{{ tip.text }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup>
/**
 * Page d'aide « Comment ça marche » : le cycle d'utilisation (importer,
 * classer, rapprocher, suivre), le vocabulaire de l'application et les
 * gestes qui font gagner du temps. Contenu statique, liens vers les pages
 * et actions concernées (?action=… : voir services/routeActions.js).
 */
import Icon from '../components/Icon.vue'
import { routeAction } from '../services/routeActions'

const CYCLE_STEPS = [
  {
    icon: 'import',
    title: '1. Ajouter les opérations',
    text: 'Importez le relevé téléchargé depuis votre banque (CSV ou QIF) : les opérations arrivent « à traiter », et celles déjà présentes sont écartées. Vous pouvez aussi saisir une opération à la main.',
    links: [
      { label: 'Importer un relevé', to: '/import' },
      { label: 'Nouvelle transaction', to: routeAction('/transactions', 'new-transaction') }
    ]
  },
  {
    icon: 'categories',
    title: '2. Classer chaque opération',
    text: 'Chaque libellé du relevé est rattaché à un tiers (le commerçant, l\'employeur…) grâce à son motif de reconnaissance, et la catégorie du tiers est reprise automatiquement. Il ne reste qu\'à classer les opérations encore sans catégorie.',
    links: [
      { label: 'Transactions sans catégorie', to: { path: '/transactions', query: { uncategorized: '1' } } },
      { label: 'Tiers et motifs', to: '/payees' }
    ]
  },
  {
    icon: 'check',
    title: '3. Rapprocher avec le relevé',
    text: 'Sur la page Comptes, « Rapprocher » compare le solde de votre relevé bancaire à celui de HomeBank à la même date. Sans écart, les opérations à traiter jusqu\'à cette date sont validées : vous savez que tout est juste.',
    links: [
      { label: 'Comptes', to: '/accounts' },
      { label: 'Transactions à traiter', to: { path: '/transactions', query: { pending: '1' } } }
    ]
  },
  {
    icon: 'dashboard',
    title: '4. Suivre vos finances',
    text: 'Le tableau de bord montre le solde et sa prévision, l\'épargne de chaque mois, la répartition des dépenses et l\'analyse mois par mois de chaque catégorie, comparée à l\'année précédente.',
    links: [
      { label: 'Tableau de bord', to: '/' }
    ]
  }
]

const GLOSSARY = [
  { term: 'Tiers', definition: 'Celui que vous payez ou qui vous paie : un commerçant, un employeur, un organisme. Un tiers peut avoir une catégorie par défaut, appliquée à ses opérations.' },
  { term: 'Motif de reconnaissance', definition: 'Le texte qui permet de retrouver un tiers dans le libellé bancaire, quelle que soit la casse : « Carrefour » reconnaît « CB CARREFOUR MARKET 12/03 ».' },
  { term: 'À traiter / validée', definition: 'Une opération importée est « à traiter » tant que vous ne l\'avez pas vérifiée. Le rapprochement, ou la coche de la ligne, la valide.' },
  { term: 'Rapprochement', definition: 'La comparaison du solde de votre relevé bancaire avec celui de HomeBank à une date. Un écart signale une opération oubliée, en double ou mal saisie.' },
  { term: 'Ajustement de solde', definition: 'Une opération qui aligne un compte sur sa valeur réelle (un livret, un placement dont vous ne saisissez pas chaque mouvement). Elle compte dans le solde, jamais comme dépense ou revenu.' },
  { term: 'Virement entre comptes', definition: 'Un mouvement d\'un de vos comptes vers un autre : deux opérations liées, ni dépense ni revenu, sans catégorie.' },
  { term: 'Transaction périodique', definition: 'Une dépense ou un revenu qui revient chaque mois (loyer, abonnement, salaire). HomeBank en suggère à partir de vos opérations, et le tableau de bord les regroupe.' },
  { term: 'Transaction exceptionnelle', definition: 'Une opération rare et importante (l\'achat d\'une voiture) : elle reste dans les soldes mais est exclue des tableaux de bord, pour ne pas fausser les moyennes.' },
  { term: 'Transaction future', definition: 'Une opération datée de demain ou plus tard : elle n\'a pas encore eu lieu et n\'est pas comptée dans les statistiques.' },
  { term: 'Catégorie annuelle', definition: 'Une catégorie payée une fois par an (taxe foncière, assurance) : son montant est lissé sur 12 mois dans l\'analyse mensuelle.' },
  { term: 'Doublon', definition: 'Deux opérations du même compte, à la même date et du même montant : souvent un relevé importé deux fois. La page Doublons les montre pour que vous choisissiez.' },
  { term: 'Compte archivé', definition: 'Un compte fermé : masqué de la barre latérale et des listes de saisie, son historique et son solde restent comptés.' },
  { term: 'Patrimoine net', definition: 'La somme des soldes de tous vos comptes, cartes de crédit déduites.' }
]

const TIPS = [
  { keys: 'Ctrl K', text: 'Chercher une page, une action, un tiers, une catégorie ou un compte.' },
  { keys: 'N', text: 'Saisir une nouvelle transaction, depuis n\'importe quelle page.' },
  { keys: 'Ctrl Z', text: 'Annuler la dernière action (création, suppression, import, rapprochement…).' },
  { keys: '?', text: 'Afficher tous les raccourcis clavier.' },
  { keys: '21000-500', text: 'Dans un champ de montant, tapez un calcul : il est appliqué en validant.' },
  { keys: '+20', text: 'En modifiant une ligne, un montant tapé sans signe garde le sens de l\'opération (une dépense reste une dépense) ; tapez + ou - devant pour le changer.' }
]
</script>

<style scoped>
.guide-page { max-width: 960px; }
.guide-section { margin-bottom: 18px; }
.guide-section h2 { margin: 0 0 14px; font-size: 17px; }

.guide-steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.guide-step {
  display: flex;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
}
.guide-step-icon { flex-shrink: 0; margin-top: 2px; color: var(--azure); }
.guide-step h3 { margin: 0 0 6px; font-size: 14.5px; }
.guide-step p { margin: 0 0 10px; color: var(--text-muted); font-size: 13.5px; line-height: 1.5; }
.guide-links { display: flex; flex-wrap: wrap; gap: 6px 12px; }
.guide-link {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--azure);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}
.guide-link:hover { text-decoration: underline; }

.guide-glossary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 12px 24px;
  margin: 0;
}
.guide-term dt { font-weight: 700; font-size: 14px; }
.guide-term dd { margin: 3px 0 0; color: var(--text-muted); font-size: 13.5px; line-height: 1.5; }

.guide-tips { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.guide-tips li { display: flex; align-items: baseline; gap: 12px; font-size: 13.5px; }
.guide-tips kbd {
  flex-shrink: 0;
  min-width: 84px;
  padding: 2px 8px;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  background: var(--surface-sunken);
  font-family: var(--font-ui);
  font-size: 12px;
  text-align: center;
}
</style>
