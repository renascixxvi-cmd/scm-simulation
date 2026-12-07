// 소비자 수요. CV 0·정규이면 sin 흔들림만 있는 기존 식입니다.
// CV>0 정규, 또는 포아송이면 시드 난수를 시나리오 평균 위에 얹습니다.
// 수요 난수는 이 파일에서만 소비합니다. 다른 엔진이 이 rng를 부르면 수열이 밀립니다.
// 공정 고장·불량은 deriveProcessSeed로 갈라진 다른 스트림을 씁니다.

import { DEMAND, DEMAND_RANDOM } from '../config.js';
import { randn, poisson } from './rng.js';

export function normalizeSeed(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEMAND_RANDOM.seed;
  return Math.trunc(n) >>> 0;
}

export function normalizeDemandCv(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const clamped = Math.min(DEMAND_RANDOM.cvMax, n);
  // 슬라이더 간격은 0.05지만, 비교용으로 0.16처럼 그 사이 값도 그대로 둡니다.
  return Math.round(clamped * 100) / 100;
}

// 시나리오 평균 경로. 기존 식에서 sin(turn*1.7)*3 흔들림만 뺀 값입니다.
export function getScenarioMean(turn, scenario, baseDemand) {
  if (scenario === 'step') {
    return turn >= DEMAND.stepStartTurn ? baseDemand + DEMAND.stepJump : baseDemand;
  }
  if (scenario === 'seasonal') {
    return Math.max(
      DEMAND.seasonalFloor,
      Math.round(baseDemand + Math.sin(turn * DEMAND.seasonalFreq) * DEMAND.seasonalAmp)
    );
  }
  if (scenario === 'spike') {
    const mod = turn % DEMAND.spikePeriod;
    const isPeak = (mod === DEMAND.spikePeakModA || mod === DEMAND.spikePeakModB);
    return isPeak ? baseDemand + DEMAND.spikeJump : baseDemand;
  }
  return baseDemand;
}

function deterministicDemand(turn, scenario, baseDemand) {
  const noise = Math.round((Math.sin(turn * DEMAND.noiseFreq) * DEMAND.noiseAmp));
  if (scenario === 'step') {
    return (turn >= DEMAND.stepStartTurn ? baseDemand + DEMAND.stepJump : baseDemand) + noise;
  }
  if (scenario === 'seasonal') {
    return Math.max(
      DEMAND.seasonalFloor,
      Math.round(baseDemand + Math.sin(turn * DEMAND.seasonalFreq) * DEMAND.seasonalAmp + noise)
    );
  }
  if (scenario === 'spike') {
    const mod = turn % DEMAND.spikePeriod;
    const isPeak = (mod === DEMAND.spikePeakModA || mod === DEMAND.spikePeakModB);
    return (isPeak ? baseDemand + DEMAND.spikeJump : baseDemand) + noise;
  }
  return Math.max(DEMAND.stableFloor, baseDemand + noise);
}

export function getCustomerDemand(turn, scenario, baseDemand, demandCV = 0, demandDist = 'normal', rng = null) {
  const cv = normalizeDemandCv(demandCV);
  // 포아송의 이론 CV는 1/√μ 이라 슬라이더 값을 생성에 쓰지 않습니다.
  // 그래서 CV가 0이어도 분포가 포아송이면 난수를 뽑습니다.
  // 기본값(정규, CV 0)만 기존 결정론 수요와 한 점까지 같습니다.
  if (demandDist !== 'poisson' && cv === 0) {
    return deterministicDemand(turn, scenario, baseDemand);
  }
  if (typeof rng !== 'function') {
    throw new Error('수요 난수가 초기화되지 않았습니다.');
  }
  const mu = getScenarioMean(turn, scenario, baseDemand);
  if (demandDist === 'poisson') {
    return poisson(rng, mu);
  }
  return Math.max(0, Math.round(mu * (1 + randn(rng) * cv)));
}

// 초기화 이후 전체 턴. 평균 = sum/n, 분산 = sumSq/n − mean².
export function summarizeDemandStats(stats) {
  const n = stats && stats.n ? stats.n : 0;
  if (n < 1) return { n: 0, mean: null, std: null, cv: null };
  const mean = stats.sum / n;
  const variance = Math.max(0, stats.sumSq / n - mean * mean);
  const std = Math.sqrt(variance);
  const cv = n >= 2 && mean > 0 ? std / mean : null;
  return { n, mean, std, cv };
}
