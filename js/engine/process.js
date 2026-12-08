// 공정 오픈 모드의 5단계 라인. DOM과 Three.js는 쓰지 않습니다.
// 꺼져 있으면 simulation.js가 이 파일을 생산 계산에 부르지 않습니다.
//
// 한 턴에 여유 능력이 있으면 재공이 같은 턴에 다음 공정으로 흘러갑니다.
// 능력이 부족하거나 고장 나면 그 공정 앞에 재공이 남고, 뒤 공정은 적게 받습니다.
// 검사는 시드 난수로 불량을 버리고, 포장에서 나온 양품만 완제품이 됩니다.
// 난수는 수요 rng가 아니라 공정 전용 스트림입니다.

import { OEE, PROCESS_OPEN, normalizeShiftHours, getFactoryTurnMinutes } from '../config.js';
import { updateFactoryOee } from './kpi.js';

function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function createStageState(template) {
  return {
    id: template.id,
    name: template.name,
    processTime: template.processTime,
    speed: template.speed,
    workers: template.workers,
    failureProb: template.failureProb,
    repairTime: template.repairTime,
    hasDefect: Boolean(template.hasDefect),
    defectRate: template.defectRate || 0,
    wip: 0,
    downRemaining: 0,
    downThisTurn: false,
    downTurns: 0,
    upTurns: 0,
    lastCapa: 0,
    lastProcessed: 0,
    lastGood: 0,
    lastDefects: 0,
    lastUtil: 0
  };
}

export function ensureProcessStages(fm) {
  const templates = PROCESS_OPEN.stages;
  if (!Array.isArray(fm.stages) || fm.stages.length !== templates.length) {
    fm.stages = templates.map(createStageState);
    return;
  }
  templates.forEach((template, index) => {
    const stage = fm.stages[index];
    stage.id = template.id;
    stage.name = template.name;
    stage.hasDefect = Boolean(template.hasDefect);
  });
}

export function normalizeStage(stage) {
  const limits = PROCESS_OPEN.limits;
  stage.processTime = clamp(stage.processTime, limits.processTime.min, limits.processTime.max);
  stage.speed = Math.round(clamp(stage.speed, limits.speed.min, limits.speed.max) * 100) / 100;
  stage.workers = Math.round(clamp(stage.workers, limits.workers.min, limits.workers.max));
  stage.failureProb = Math.round(clamp(stage.failureProb, limits.failureProb.min, limits.failureProb.max) * 1000) / 1000;
  stage.repairTime = Math.round(clamp(stage.repairTime, limits.repairTime.min, limits.repairTime.max));
  stage.defectRate = stage.hasDefect
    ? Math.round(clamp(stage.defectRate, limits.defectRate.min, limits.defectRate.max) * 1000) / 1000
    : 0;
}

// 작업자는 한 단위를 더 빨리 끝내지 않고, 동시에 처리하는 수량을 올립니다.
// 단위 한 개의 터치타임은 가공시간 / (속도 × 일일가동시간(분)) 입니다.
export function stageCapacity(stage, overtime, shiftHours = 8) {
  const time = Math.max(PROCESS_OPEN.limits.processTime.min, Number(stage.processTime) || 1);
  const workers = Math.max(0, Number(stage.workers) || 0);
  const speed = Math.max(0, Number(stage.speed) || 0);
  const ot = overtime ? OEE.overtimeCapaMultiplier : 1;
  const turnMin = normalizeShiftHours(shiftHours) * 60;
  return Math.max(0, Math.floor((workers * speed * turnMin * ot) / time));
}

function stageAvailability(stage) {
  const p = clamp(stage.failureProb, 0, 1);
  const mttr = Math.max(1, Math.round(stage.repairTime));
  if (p <= 0) return 1;
  const up = 1 - p;
  return up / (up + p * mttr);
}

export function bufferWip(fm) {
  if (!fm.stages) return 0;
  return fm.stages.reduce((sum, stage, index) => sum + (index === 0 ? 0 : (stage.wip || 0)), 0);
}

function seedProcessBuffers(fm) {
  const buffers = fm.stages.slice(1);
  if (!buffers.length) return;
  const total = Math.max(0, Math.round(Number(fm.wip) || 0));
  const base = Math.floor(total / buffers.length);
  let rem = total - base * buffers.length;
  buffers.forEach((stage) => {
    stage.wip = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
  });
  if (fm.stages[0]) fm.stages[0].wip = 0;
}

export function resetProcessRuntime(fm) {
  ensureProcessStages(fm);
  fm.processCostAcc = 0;
  fm.lastDefects = 0;
  fm.defectAcc = 0;
  fm.turnGrossCapa = 0;
  fm.stages.forEach((stage) => {
    stage.wip = 0;
    stage.downRemaining = 0;
    stage.downThisTurn = false;
    stage.downTurns = 0;
    stage.upTurns = 0;
    stage.lastCapa = 0;
    stage.lastProcessed = 0;
    stage.lastGood = 0;
    stage.lastDefects = 0;
    stage.lastUtil = 0;
  });
  if (fm.processOpen) {
    seedProcessBuffers(fm);
    refreshOpenProcessMetrics(fm);
  }
}

// 이론 리드타임·양품 능력·OEE. 슬라이더를 움직이는 즉시 다시 계산합니다.
// 가용률은 고장확률과 수리시간, 성능은 속도, 품질은 검사 불량률입니다.
// 로트에 따른 셋업 손실은 가용률 표시에만 빼고, 공정 능력 식에는 넣지 않습니다.
export function refreshOpenProcessMetrics(fm) {
  ensureProcessStages(fm);
  fm.stages.forEach(normalizeStage);
  const shiftHours = normalizeShiftHours(fm.shiftHours);
  const turnMin = getFactoryTurnMinutes(fm);
  const overtime = Boolean(fm.overtime);
  const capas = fm.stages.map((stage) => stageCapacity(stage, overtime, shiftHours));
  const minCapa = Math.min(...capas);
  const inspect = fm.stages.find((stage) => stage.hasDefect);
  const defectRate = inspect ? inspect.defectRate : 0;
  const yieldRate = Math.max(0, 1 - defectRate);
  fm.effCapa = Math.max(0, Math.floor(minCapa * yieldRate));

  const tied = capas.every((capa) => capa === minCapa);
  fm.openBottleneckId = tied ? null : fm.stages[capas.indexOf(minCapa)].id;
  // 아직 수리 중일 때만 파라미터 병목보다 고장을 우선합니다.
  // 이번 턴에 이미 끝난 고장은 직전 결과 배지로 보여 주고, 슬라이더 병목은 바로 바꿉니다.
  const down = fm.stages.find((stage) => stage.downRemaining > 0);
  if (down) fm.openBottleneckId = down.id;

  let touch = 0;
  fm.stages.forEach((stage) => {
    const speed = Math.max(PROCESS_OPEN.limits.speed.min, stage.speed);
    touch += stage.processTime / (turnMin * speed);
  });
  fm.throughputTurns = +touch.toFixed(2);
  const rate = fm.effCapa > 0 ? fm.effCapa : 0;
  fm.wipTurns = rate > 0 ? +((bufferWip(fm) || fm.wip || 0) / rate).toFixed(2) : 0;

  const rawSetupLoss = Math.max(0, Math.round((OEE.lotSizeRef - fm.lotSize) * OEE.setupLossFactor));
  const setupLoss = fm.smedEnabled ? Math.round(rawSetupLoss * OEE.smedSetupRetention) : rawSetupLoss;
  fm.setupLossPct = setupLoss;
  const availability = fm.stages.reduce((sum, stage) => sum + stageAvailability(stage), 0) / fm.stages.length;
  fm.effA = Math.max(0, +((availability * 100) - setupLoss).toFixed(1));
  const performance = fm.stages.reduce((sum, stage) => sum + Math.min(1, stage.speed), 0) / fm.stages.length;
  fm.openPerformance = +(performance * 100).toFixed(1);
  fm.openQuality = +(yieldRate * 100).toFixed(1);
  fm.oee = +((fm.effA / 100) * performance * yieldRate * 100).toFixed(1);
}

export function processCostRates(fm) {
  ensureProcessStages(fm);
  const workers = fm.stages.reduce((sum, stage) => sum + Math.max(0, Math.round(Number(stage.workers) || 0)), 0);
  const shiftMult = normalizeShiftHours(fm.shiftHours) / 8;
  return {
    workers,
    workerCost: Math.round(workers * PROCESS_OPEN.workerCostPerTurn * shiftMult),
    repairCost: PROCESS_OPEN.repairCostPerTurn
  };
}

export function bottleneckLabel(fm) {
  if (!fm.processOpen) return '닫힘';
  if (!fm.openBottleneckId) return '균형';
  const stage = (fm.stages || []).find((item) => item.id === fm.openBottleneckId);
  return stage ? stage.name : '—';
}

function rollBreakdown(stage, rng) {
  if (stage.downRemaining > 0) {
    stage.downRemaining -= 1;
    stage.downThisTurn = true;
    stage.downTurns += 1;
    return;
  }
  const p = clamp(stage.failureProb, 0, 1);
  if (p > 0 && typeof rng === 'function' && rng() < p) {
    const repair = Math.max(1, Math.round(stage.repairTime));
    stage.downRemaining = Math.max(0, repair - 1);
    stage.downThisTurn = true;
    stage.downTurns += 1;
    return;
  }
  stage.downThisTurn = false;
  stage.upTurns += 1;
}

function scrapUnits(qty, rate, rng) {
  if (qty <= 0 || rate <= 0 || typeof rng !== 'function') return 0;
  const p = Math.min(1, rate);
  let defects = 0;
  for (let i = 0; i < qty; i += 1) {
    if (rng() < p) defects += 1;
  }
  return defects;
}

function pickBottleneck(stages, overtime, shiftHours = 8) {
  const capas = stages.map((stage) => (
    stage.downThisTurn || stage.downRemaining > 0 ? 0 : stageCapacity(stage, overtime, shiftHours)
  ));
  const minCapa = Math.min(...capas);
  if (minCapa > 0 && capas.every((capa) => capa === minCapa)) return null;
  return stages[capas.indexOf(minCapa)].id;
}

// fm의 원자재·재공·산출을 갱신하고, 이번 턴의 인건비+수리비를 반환합니다.
// 완제품 가산은 호출하는 쪽이 lastProd만큼 합니다.
export function runOpenFactoryLine(fm, prodReq, rng) {
  ensureProcessStages(fm);
  fm.stages.forEach(normalizeStage);
  fm.stages.forEach((stage) => rollBreakdown(stage, rng));

  const shiftHours = normalizeShiftHours(fm.shiftHours);
  const overtime = Boolean(fm.overtime);
  const capa = fm.stages.map((stage) => (stage.downThisTurn ? 0 : stageCapacity(stage, overtime, shiftHours)));
  const inspect = fm.stages.find((stage) => stage.hasDefect);
  const defectRate = inspect ? inspect.defectRate : 0;
  const yieldRate = Math.max(0, 1 - defectRate);

  // 이미 검사 뒤에 있는 수량은 양품으로, 그 앞은 아직 불량이 날 수량으로 봅니다.
  let goodInLine = 0;
  let grossInLine = 0;
  fm.stages.forEach((stage, index) => {
    if (index === 0) return;
    if (stage.id === 'PACK') goodInLine += stage.wip;
    else grossInLine += stage.wip;
  });
  const goodStillNeeded = Math.max(0, prodReq - goodInLine);
  const grossTarget = yieldRate > 0 ? Math.ceil(goodStillNeeded / yieldRate) : goodStillNeeded;
  const wantedRelease = Math.max(0, grossTarget - grossInLine);
  const inputCapa = capa[0];
  const rmWant = Math.min(wantedRelease, inputCapa);
  const rmOnHand = Math.max(0, fm.rmStock);
  const release = Math.min(rmWant, rmOnHand);
  const starvation = Math.max(0, rmWant - rmOnHand);
  fm.rmStock = rmOnHand - release;

  let incoming = release;
  let defects = 0;
  fm.stages.forEach((stage, index) => {
    const available = index === 0 ? incoming : stage.wip + incoming;
    if (index > 0) stage.wip = 0;
    const processed = Math.min(available, capa[index]);
    const leftover = available - processed;
    if (index === 0) {
      if (leftover > 0) fm.rmStock += leftover;
    } else {
      stage.wip = leftover;
    }
    let good = processed;
    let stageDefects = 0;
    if (stage.hasDefect && processed > 0 && defectRate > 0) {
      stageDefects = scrapUnits(processed, defectRate, rng);
      good = processed - stageDefects;
      defects += stageDefects;
    }
    stage.lastCapa = capa[index];
    stage.lastProcessed = processed;
    stage.lastGood = good;
    stage.lastDefects = stageDefects;
    stage.lastUtil = capa[index] > 0 ? processed / capa[index] : 0;
    incoming = good;
  });

  fm.lastProd = incoming;
  fm.lastDefects = defects;
  fm.defectAcc = (fm.defectAcc || 0) + defects;
  fm.starvationLast = starvation;
  fm.starvationAcc += starvation;
  fm.wip = bufferWip(fm);
  fm.turnGrossCapa = capa.length ? Math.min(...capa) : 0;
  fm.openBottleneckId = pickBottleneck(fm.stages, overtime, shiftHours);
  const rate = fm.effCapa > 0 ? fm.effCapa : 0;
  fm.wipTurns = rate > 0 ? +(fm.wip / rate).toFixed(2) : 0;

  const shiftMult = shiftHours / 8;
  const workerCost = Math.round(fm.stages.reduce(
    (sum, stage) => sum + Math.max(0, stage.workers),
    0
  ) * PROCESS_OPEN.workerCostPerTurn * shiftMult);
  const repairCost = fm.stages.filter((stage) => stage.downThisTurn).length * PROCESS_OPEN.repairCostPerTurn;
  return workerCost + repairCost;
}

export function setProcessOpen(fm, open) {
  ensureProcessStages(fm);
  const next = Boolean(open);
  if (next === Boolean(fm.processOpen)) {
    if (next) refreshOpenProcessMetrics(fm);
    return;
  }
  fm.processOpen = next;
  if (next) {
    if (bufferWip(fm) === 0) seedProcessBuffers(fm);
    refreshOpenProcessMetrics(fm);
    return;
  }
  const queued = bufferWip(fm);
  if (queued > 0) fm.wip = queued;
  fm.stages.forEach((stage) => {
    stage.wip = 0;
    stage.downRemaining = 0;
    stage.downThisTurn = false;
  });
  fm.openBottleneckId = null;
  fm.turnGrossCapa = 0;
  updateFactoryOee(fm);
}

export function emergencyRepairStage(fm, stageId) {
  if (!fm || !fm.processOpen) return 0;
  ensureProcessStages(fm);
  const stage = fm.stages.find((s) => s.id === stageId);
  if (!stage || (!stage.downThisTurn && !(stage.downRemaining > 0))) return 0;
  stage.downRemaining = 0;
  stage.downThisTurn = false;
  refreshOpenProcessMetrics(fm);
  return PROCESS_OPEN.emergencyRepairCost;
}
