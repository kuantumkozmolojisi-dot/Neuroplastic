import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialState} from '../src/engine/kozaEngine.ts';
import {AGENT_ROSTER, buildInitialPipeline, getNextRunnableTask, orchestrateTaskStep} from '../src/engine/agentOrchestrator.ts';
import {createResearchTask} from '../src/engine/researchAgent.ts';
import {WebSourceRecord} from '../src/engine/types.ts';

test('all nine specialist roles have explicit execution contracts', () => {
  assert.equal(AGENT_ROSTER.length, 9);
  for (const agent of AGENT_ROSTER) {
    assert.ok(agent.inputSchema.length > 0, `${agent.id} input contract`);
    assert.ok(agent.outputSchema.length > 0, `${agent.id} output contract`);
    assert.ok(agent.tools.length > 0, `${agent.id} tools`);
    assert.ok(agent.failurePolicy.length > 0, `${agent.id} failure policy`);
    assert.ok(agent.completionCriteria.length > 0, `${agent.id} completion criteria`);
  }
});

test('queue orders by priority and excludes explicitly paused tasks', () => {
  const state = createInitialState();
  const normal = {...createResearchTask('Normal task', 'kullanici', 2, ['wikipedia_tr']), id: 'normal-task', updatedAt: 1};
  const urgent = {...createResearchTask('Urgent task', 'kullanici', 5, ['wikipedia_tr']), id: 'urgent-task', updatedAt: 2};
  const paused = {...createResearchTask('Paused task', 'kullanici', 5, ['wikipedia_tr']), id: 'paused-task', status: 'duraklatildi' as const, pausedByUser: true, updatedAt: 0};
  state.researchTasks = [normal, paused, urgent];
  assert.equal(getNextRunnableTask(state)?.topic, 'Urgent task');
  urgent.pausedByUser = true;
  assert.equal(getNextRunnableTask(state)?.topic, 'Normal task');
});

test('one orchestrated research step executes and records all nine agent roles', async () => {
  const state = createInitialState();
  const task = createResearchTask('Nöroplastisite ve öğrenme', 'kullanici', 4, ['wikipedia_tr']);
  task.pipelineSteps = buildInitialPipeline(task.topic);
  state.researchTasks = [task];

  const source: WebSourceRecord = {
    id: 'fixture-neuroplasticity-source',
    adapter: 'wikipedia_tr',
    kind: 'ansiklopedi',
    title: 'Nöroplastisite ve sinaptik değişim',
    url: 'https://tr.wikipedia.org/wiki/N%C3%B6roplastisite',
    venue: 'Test fixture',
    excerpt: 'Nöroplastisite sinir sisteminin deneyime bağlı olarak değişebilme özelliğidir. Sinaptik güçlenme öğrenme süreçleriyle ilişkilidir. Örneğin tekrar edilen bir beceri sinir ağlarının etkinliğini değiştirebilir. Bu değişim çevresel etkenler ve deneyim sonucunda ortaya çıkar.',
    depth: 'genis_metin',
    fullTextAccess: 'ozet',
    credibilityScore: 70,
    credibilityNote: 'Deterministic test fixture',
    retrievedAt: Date.now(),
    outdated: false,
  };

  const result = await orchestrateTaskStep(state, task.id, async () => ({sources: [source], errors: []}));
  assert.equal(result.ok, true);
  const executed = new Set((result.state.agentRunHistory || []).map((run) => run.agent));
  for (const agent of AGENT_ROSTER) {
    assert.ok(executed.has(agent.id), `expected ${agent.id} to run`);
  }
});
