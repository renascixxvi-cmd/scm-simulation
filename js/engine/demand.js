// 소비자 수요 시나리오. 새 시나리오를 넣을 때는 이 함수와 화면의 시나리오 선택지를 같이 바꿉니다.
// 이름: stable(기본), step, seasonal, spike. 난수는 없고 sin으로만 흔들립니다.

import { DEMAND } from '../config.js';

export function getCustomerDemand(turn, scenario, baseDemand) {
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
