import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FACTORY_PRESETS,
  FACTORY_CRISES,
  computeStaticFactoryMetrics,
  simulateFactory,
  compareShifts,
  runFactoryStressTest,
  computeExecutiveFinancialValuation,
  formatKrwMan
} from '../js/factory/factoryEngine.js';

import {
  parseFactoryBriefing,
  requestFactoryGeminiDesign,
  FACTORY_BRIEF_EXAMPLES
} from '../js/factory/factoryAI.js';

test('Cosmetics OEM static metrics and 90-day P&L/cash simulation are consistent', () => {
  const cfg = FACTORY_PRESETS.skincare_serum;
  const stat = computeStaticFactoryMetrics(cfg);
  assert.ok(stat.dailyGoodCap > 0);
  assert.ok(stat.monthlyBepUnits > 0);
  assert.equal(stat.cccDays, cfg.dsoDays - cfg.dpoDays);

  const sim = simulateFactory(cfg, FACTORY_CRISES[0], 90);
  assert.equal(sim.horizonDays, 90);
  assert.equal(sim.series.length, 90);
  assert.equal(sim.survived, true);
  assert.ok(sim.monthlyRevenue > 0);
  assert.ok(sim.monthlyOperatingProfit > 0);
});

test('DSO delay shock can trigger profitable bankruptcy when initial cash is tight', () => {
  const tightCfg = {
    ...FACTORY_PRESETS.skincare_serum,
    initialCash: 15000000, // 1,500만원으로 타이트하게 설정
    dsoDays: 40
  };
  const dsoShock = FACTORY_CRISES.find((c) => c.id === 'dso_delay');
  const sim = simulateFactory(tightCfg, dsoShock, 90);
  assert.ok(sim.totalOperatingProfit > 0, '영업이익은 흑자이지만');
  assert.equal(sim.survived, false, '결제 지연으로 현금 고갈(흑자도산)이 발생해야 함');
  assert.ok(sim.bankruptDay >= 1 && sim.bankruptDay <= 90);
});

test('compareShifts returns 8h/16h/24h with increasing daily capacity', () => {
  const rows = compareShifts(FACTORY_PRESETS.skincare_serum, 90);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => r.shiftHours), [8, 16, 24]);
  assert.ok(rows[1].dailyGoodCap > rows[0].dailyGoodCap);
  assert.ok(rows[2].dailyGoodCap > rows[1].dailyGoodCap);
});

test('runFactoryStressTest outputs full 270-case matrix, adversarial rounds, and decision cliff', () => {
  const res = runFactoryStressTest(FACTORY_PRESETS.skincare_serum, { horizonDays: 90 });
  assert.ok(res.totalCases >= 200);
  assert.equal(res.crisisBreakdown.length, FACTORY_CRISES.length);
  assert.equal(res.topDefenses.length, 5);
  assert.ok(res.matrix.rows.length >= 20);
  assert.equal(res.matrix.crises.length, FACTORY_CRISES.length);
  assert.equal(res.matrix.rows[0].defense.id, 'current_baseline');
  assert.ok(res.thresholds.monthlyBepUnits > 0);
  assert.ok(res.thresholds.requiredCashFor90Pct >= FACTORY_PRESETS.skincare_serum.initialCash);
  assert.ok(res.checklist.length >= 4);
  assert.ok(res.p10Profit <= res.medianProfit && res.medianProfit <= res.p90Profit);
  assert.equal(res.adversarialRounds.length, 3);
  assert.ok(res.decisionCliff.orderSweep.length >= 8);
  assert.ok(res.decisionCliff.dsoSweep.length >= 5);
});

test('parseFactoryBriefing extracts Cosmetics OEM Korean KRW amounts and shift/DSO', () => {
  const parsed = parseFactoryBriefing(FACTORY_BRIEF_EXAMPLES.skincare_serum.text);
  assert.equal(parsed.presetId, 'skincare_serum');
  assert.equal(parsed.config.unitPrice, 12500);
  assert.equal(parsed.config.materialCost, 5200);
  assert.equal(parsed.config.dailyOrder, 480);
  assert.equal(parsed.config.monthlyFixedCost, 26000000);
  assert.equal(parsed.config.initialCash, 80000000);
  assert.equal(parsed.config.shiftHours, 8);
  assert.equal(parsed.config.dsoDays, 30);
});

test('requestFactoryGeminiDesign handles thought parts and merges Cosmetics OEM custom crises', async () => {
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{
        content: {
          parts: [
            { thought: true, text: 'thinking about cosmetics OEM risks...' },
            {
              text: JSON.stringify({
                architectNote: '화장품 OEM은 해외 펌프 용기 지연과 CIP 세척 로스가 핵심입니다.',
                extraCrises: [
                  { name: '해외 펌프 통관 7일 지연', category: '납기', materialMult: 1.08, demandMult: 1.0, oeeDeltaPct: -4, defectDeltaPct: 0, dsoDeltaDays: 10, outageDays: 7 }
                ]
              })
            }
          ]
        }
      }]
    })
  });

  const design = await requestFactoryGeminiDesign('fake-key', FACTORY_BRIEF_EXAMPLES.skincare_serum.text, FACTORY_PRESETS.skincare_serum, mockFetch);
  assert.equal(design.source, 'gemini-2.5-flash');
  assert.deepEqual(design.aiCrisesNames, ['해외 펌프 통관 7일 지연']);
  assert.ok(design.crises.some((c) => c.name === '해외 펌프 통관 7일 지연'));
});

test('formatKrwMan formats won, man-won, and eok-won cleanly', () => {
  assert.equal(formatKrwMan(110000000), '1억 1,000만원');
  assert.equal(formatKrwMan(-34000000), '-3,400만원');
  assert.equal(formatKrwMan(8500), '8,500원');
});

test('dock bay overflow charges demurrage and expanding dockBays removes it', () => {
  const tightDock = simulateFactory({ ...FACTORY_PRESETS.skincare_serum, dockBays: 1, demurragePerUnit: 800 }, FACTORY_CRISES[0], 90);
  const wideDock = simulateFactory({ ...FACTORY_PRESETS.skincare_serum, dockBays: 3, demurragePerUnit: 800 }, FACTORY_CRISES[0], 90);
  assert.ok(tightDock.totalDockDemurrage > 0, '1개 도크 초과 시 체선료 발생');
  assert.equal(wideDock.totalDockDemurrage, 0, '3개 도크 증설 시 체선료 0원');
  assert.ok(wideDock.dailyDockCap > tightDock.dailyDockCap);
});

test('AQ. Vertex AI Express API keys automatically route to aiplatform.googleapis.com endpoint', async () => {
  let calledUrl = '';
  const mockFetch = async (url) => {
    calledUrl = url;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"architectNote":"ok","extraCrises":[]}' }] } }]
      })
    };
  };
  await requestFactoryGeminiDesign('AQ.mock_express_key', FACTORY_BRIEF_EXAMPLES.skincare_serum.text, FACTORY_PRESETS.skincare_serum, mockFetch);
  assert.ok(calledUrl.startsWith('https://aiplatform.googleapis.com/v1/publishers/google/models/'));
});

test('computeExecutiveFinancialValuation translates all operational losses and levers into KRW', () => {
  const val = computeExecutiveFinancialValuation(FACTORY_PRESETS.skincare_serum, FACTORY_CRISES[0], 90);
  assert.equal(val.leakages.length, 5);
  assert.equal(val.leverValues.length, 5);
  assert.equal(val.decisionCards.length, 5);
  assert.ok(val.totalMonthlyLeakage >= 0);
  assert.equal(val.totalAnnualLeakage, val.totalMonthlyLeakage * 12);
  assert.ok(val.workingCapitalTiedUp > 0);
  const priceCard = val.decisionCards.find((d) => d.id === 'dec_price_up');
  assert.ok(priceCard && priceCard.monthlyProfitDelta > 0);
});
