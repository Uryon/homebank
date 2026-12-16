<template>
  <section class="card getting-started" aria-labelledby="getting-started-title">
    <div class="getting-started-head">
      <h2 id="getting-started-title">Bien démarrer</h2>
      <span class="getting-started-progress">{{ doneCount }} sur {{ steps.length }} étapes faites</span>
      <RouterLink to="/guide" class="getting-started-guide">Comment ça marche ?</RouterLink>
      <button type="button" class="btn secondary getting-started-dismiss" @click="emit('dismiss')">Masquer</button>
    </div>
    <ol class="getting-started-steps">
      <li v-for="step in steps" :key="step.key" class="getting-started-step" :class="{ done: step.done }">
        <span class="getting-started-mark" aria-hidden="true">
          <Icon v-if="step.done" name="check" size="sm" />
        </span>
        <div>
          <h3>
            {{ step.title }}
            <span class="sr-only">{{ step.done ? '(fait)' : '(à faire)' }}</span>
          </h3>
          <p v-if="!step.done">{{ step.text }}</p>
          <div v-if="!step.done && step.links.length" class="getting-started-links">
            <RouterLink v-for="link in step.links" :key="link.label" :to="link.to" class="getting-started-link">
              {{ link.label }}<Icon name="chevron-right" size="sm" />
            </RouterLink>
          </div>
        </div>
      </li>
    </ol>
  </section>
</template>

<script setup>
/**
 * Carte « Bien démarrer » du tableau de bord (étapes calculées par
 * gettingStartedSteps, services/gettingStarted.js) : affichée tant qu'une
 * étape reste à faire, masquable. Une étape faite est réduite à son titre coché.
 */
import { computed } from 'vue'
import Icon from '../Icon.vue'
import { noPayload } from '../../services/emitValidators'

const props = defineProps({
  /** Étapes { key, title, text, done, links: [{ label, to }] }. */
  steps: { type: Array, required: true }
})
const emit = defineEmits({ dismiss: noPayload })

const doneCount = computed(() => props.steps.filter(step => step.done).length)
</script>

<style scoped>
.getting-started {
  margin-bottom: 18px;
  border-left: 3px solid var(--azure);
}
.getting-started-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  margin-bottom: 12px;
}
.getting-started-head h2 { margin: 0; font-size: 17px; }
.getting-started-progress { color: var(--text-muted); font-size: 13px; }
.getting-started-guide {
  margin-left: auto;
  color: var(--azure);
  font-size: 13px;
  font-weight: 600;
}
.getting-started-dismiss { padding: 4px 12px; font-size: 13px; }

.getting-started-steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.getting-started-step { display: flex; gap: 10px; }
.getting-started-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  margin-top: 1px;
  border: 2px solid var(--line-strong);
  border-radius: 50%;
}
.done .getting-started-mark { border-color: var(--mint); background: var(--mint); color: var(--ink-900); }
.getting-started-step h3 { margin: 0 0 4px; font-size: 14px; }
.done h3 { color: var(--text-muted); font-weight: 600; }
.getting-started-step p { margin: 0 0 8px; color: var(--text-muted); font-size: 13px; line-height: 1.5; }
.getting-started-links { display: flex; flex-wrap: wrap; gap: 4px 12px; }
.getting-started-link {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--azure);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}
.getting-started-link:hover { text-decoration: underline; }
</style>
