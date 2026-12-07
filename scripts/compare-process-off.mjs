// 공정 오픈 모드를 끈 채 80턴을 돌려, 블랙박스 공장과 KPI가 같은지 비교합니다.
// node --experimental-default-type=module scripts/compare-process-off.mjs --write /tmp/golden.json
// node --experimental-default-type=module scripts/compare-process-off.mjs --compare /tmp/golden.json

import { simState, initSim, advanceTurn } from '../js/engine/simulation.js';
import { formatFillRate, getNodeBullwhip } from '../js/engine/kpi.js';
import { NODE_IDS } from '../js/config.js';
import { writeFileSync, readFileSync } from 'node:fs';

const TURNS = 80;
const DEFAULT_SEED = 20261206;

function caseList() {
  const scenarios = ['stable', 'step', 'seasonal', 'spike'];
  const official = [];
  scenarios.forEach((scenario) => {
    [0, 0.2].forEach((cv) => {
      official.push({
        tag: 'official',
        scenario,
        cv,
        dist: 'normal',
        seed: DEFAULT_SEED,
        pos: false,
        disruption: false
      });
    });
  });
  const extra = [
    ...scenarios.map((scenario) => ({
      tag: 'extra',
      scenario,
      cv: 0,
      dist: 'poisson',
      seed: DEFAULT_SEED,
      pos: false,
      disruption: false
    })),
    ...scenarios.map((scenario) => ({
      tag: 'extra',
      scenario,
      cv: 0.2,
      dist: 'normal',
      seed: 7,
      pos: false,
      disruption: false
    })),
    { tag: 'extra', scenario: 'stable', cv: 0, dist: 'normal', seed: DEFAULT_SEED, pos: true, disruption: false },
    { tag: 'extra', scenario: 'stable', cv: 0, dist: 'normal', seed: DEFAULT_SEED, pos: false, disruption: true },
    { tag: 'extra', scenario: 'stable', cv: 0, dist: 'normal', seed: DEFAULT_SEED, pos: true, disruption: true }
  ];
  return [...official, ...extra];
}

function caseKey(c) {
  return [c.scenario, c.cv, c.dist, c.seed, c.pos ? 'pos' : 'nopos', c.disruption ? 'disrupt' : 'nodisrupt'].join('|');
}

function runCase(c) {
  simState.scenario = c.scenario;
  simState.seed = c.seed;
  simState.demandCV = c.cv;
  simState.demandDist = c.dist;
  simState.posSharing = c.pos;
  simState.disruption = c.disruption;
  simState.baseDemand = 40;
  simState.mode = 'OBSERVE';
  if (simState.facMetrics) simState.facMetrics.processOpen = false;
  initSim(false);
  if (simState.facMetrics) simState.facMetrics.processOpen = false;

  const turns = [];
  for (let i = 0; i < TURNS; i += 1) {
    advanceTurn();
    const fm = simState.facMetrics;
    const nodes = {};
    NODE_IDS.forEach((id) => {
      const n = simState.nodes[id];
      nodes[id] = [n.oh, n.backlog, n.lastOrder, n.lastShipped, n.costAcc];
    });
    turns.push({
      d: simState.lastDemand,
      cost: simState.totalCost,
      prod: fm.lastProd,
      rm: fm.rmStock,
      wip: fm.wip,
      oee: fm.oee,
      capa: fm.effCapa,
      starve: fm.starvationLast,
      lost: simState.retMetrics.lastLostSales,
      rawQ: simState.rawMetrics.pendingQueue,
      nodes
    });
  }

  const bwe = {};
  NODE_IDS.forEach((id) => {
    bwe[id] = getNodeBullwhip(simState.history, id);
  });
  return {
    key: caseKey(c),
    tag: c.tag,
    fill: formatFillRate(simState.nodes.RETAILER),
    cost: simState.totalCost,
    lostAcc: simState.retMetrics.lostSalesAcc,
    starveAcc: simState.facMetrics.starvationAcc,
    bwe,
    turns
  };
}

function diffRuns(a, b) {
  const diffs = [];
  if (a.turns.length !== b.turns.length) diffs.push(`turn count ${a.turns.length} vs ${b.turns.length}`);
  const n = Math.min(a.turns.length, b.turns.length);
  for (let i = 0; i < n; i += 1) {
    const left = JSON.stringify(a.turns[i]);
    const right = JSON.stringify(b.turns[i]);
    if (left !== right) {
      diffs.push(`turn ${i + 1}`);
      break;
    }
  }
  if (a.fill !== b.fill) diffs.push('fill');
  if (a.cost !== b.cost) diffs.push('cost');
  if (JSON.stringify(a.bwe) !== JSON.stringify(b.bwe)) diffs.push('bwe');
  return diffs;
}

function snapshot() {
  return caseList().map(runCase);
}

const args = process.argv.slice(2);
const writeAt = args.indexOf('--write');
const compareAt = args.indexOf('--compare');

if (writeAt >= 0) {
  const file = args[writeAt + 1];
  const data = snapshot();
  writeFileSync(file, JSON.stringify(data));
  console.log(`wrote ${data.length} cases to ${file}`);
} else if (compareAt >= 0) {
  const file = args[compareAt + 1];
  const golden = JSON.parse(readFileSync(file, 'utf8'));
  const now = snapshot();
  const goldenByKey = new Map(golden.map((row) => [row.key, row]));
  let officialDiff = 0;
  let extraDiff = 0;
  now.forEach((row) => {
    const base = goldenByKey.get(row.key);
    if (!base) {
      console.log(`MISSING ${row.key}`);
      if (row.tag === 'official') officialDiff += 1;
      else extraDiff += 1;
      return;
    }
    const diffs = diffRuns(base, row);
    if (diffs.length) {
      console.log(`DIFF ${row.tag} ${row.key}: ${diffs.join(', ')}`);
      if (row.tag === 'official') officialDiff += 1;
      else extraDiff += 1;
    }
  });
  console.log(`official_diff_cases ${officialDiff}`);
  console.log(`extra_diff_cases ${extraDiff}`);
  console.log(`diff_cases ${officialDiff + extraDiff}`);
  process.exit(officialDiff + extraDiff === 0 ? 0 : 1);
} else {
  console.log('use --write <file> or --compare <file>');
  process.exit(2);
}
