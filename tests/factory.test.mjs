import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FACTORY_PRESETS,
  FACTORY_CRISES,
  computeStaticFactoryMetrics,
  simulateFactory,
  compareShifts,
  runFactoryStressTest,
  formatKrwMan
} from '../js/factory/factoryEngine.js';

import {
  parseFactoryBriefing,
  requestFactoryGeminiDesign,
  FACTORY_BRIEF_EXAMPLES
} from '../js/factory/factoryAI.js';

test('SME factory static metrics and 90-day P&L/cash simulation are consistent', () => {
  const cfg = FACTORY_PRESETS.auto_cnc;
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
    ...FACTORY_PRESETS.auto_cnc,
    initialCash: 20000000, // 2,000만원으로 타이트하게 설정
    dsoDays: 45
  };
  const dsoShock = FACTORY_CRISES.find((c) => c.id === 'dso_delay');
  const sim = simulateFactory(tightCfg, dsoShock, 90);
  assert.ok(sim.totalOperatingProfit > 0, '영업이익은 흑자이지만');
  assert.equal(sim.survived, false, '결제 지연으로 현금 고갈(흑자도산)이 발생해야 함');
  assert.ok(sim.bankruptDay >= 1 && sim.bankruptDay <= 90);
});

test('compareShifts returns 8h/16h/24h with increasing daily capacity', () => {
  const rows = compareShifts(FACTORY_PRESETS.cosmetics_oem, 90);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => r.shiftHours), [8, 16, 24]);
  assert.ok(rows[1].dailyGoodCap > rows[0].dailyGoodCap);
  assert.ok(rows[2].dailyGoodCap > rows[1].dailyGoodCap);
});

test('runFactoryStressTest executes full crisis x defense matrix and outputs thresholds', () => {
  const res = runFactoryStressTest(FACTORY_PRESETS.auto_cnc, { horizonDays: 90 });
  assert.ok(res.totalCases >= 100);
  assert.equal(res.crisisBreakdown.length, FACTORY_CRISES.length);
  assert.equal(res.topDefenses.length, 5);
  assert.ok(res.thresholds.monthlyBepUnits > 0);
  assert.ok(res.thresholds.requiredCashFor90Pct >= FACTORY_PRESETS.auto_cnc.initialCash);
  assert.ok(res.checklist.length >= 4);
  assert.ok(res.p10Profit <= res.medianProfit && res.medianProfit <= res.p90Profit);
  assert.equal(res.adversarialRounds.length, 3);
  assert.ok(res.decisionCliff.orderSweep.length >= 8);
  assert.ok(res.decisionCliff.dsoSweep.length >= 5);
});

test('parseFactoryBriefing extracts Korean KRW amounts (원/만원/억원) and shift/DSO', () => {
  const parsed = parseFactoryBriefing(FACTORY_BRIEF_EXAMPLES.auto_cnc.text);
  assert.equal(parsed.presetId, 'auto_cnc');
  assert.equal(parsed.config.unitPrice, 48000);
  assert.equal(parsed.config.materialCost, 19500);
  assert.equal(parsed.config.dailyOrder, 120);
  assert.equal(parsed.config.monthlyFixedCost, 28000000);
  assert.equal(parsed.config.initialCash, 90000000);
  assert.equal(parsed.config.shiftHours, 16);
  assert.equal(parsed.config.dsoDays, 45);
});

test('requestFactoryGeminiDesign handles thought parts and merges custom factory crises', async () => {
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{
        content: {
          parts: [
            { thought: true, text: 'thinking about factory bankruptcy...' },
            {
              text: JSON.stringify({
                architectNote: '자동차 2차 벤더는 DSO 지연과 설비 다운타임이 치명적입니다.',
                extraCrises: [
                  { name: '완성차 파업 납품중단', category: '납기', materialMult: 1.05, demandMult: 0.7, oeeDeltaPct: 0, defectDeltaPct: 0, dsoDeltaDays: 20, outageDays: 5 }
                ]
              })
            }
          ]
        }
      }]
    })
  });

  const design = await requestFactoryGeminiDesign('fake-key', FACTORY_BRIEF_EXAMPLES.auto_cnc.text, FACTORY_PRESETS.auto_cnc, mockFetch);
  assert.equal(design.source, 'gemini-2.5-flash');
  assert.deepEqual(design.aiCrisesNames, ['완성차 파업 납품중단']);
  assert.ok(design.crises.some((c) => c.name === '완성차 파업 납품중단'));
});

test('formatKrwMan formats won, man-won, and eok-won cleanly', () => {
  assert.equal(formatKrwMan(110000000), '1억 1,000만원');
  assert.equal(formatKrwMan(-34000000), '-3,400만원');
  assert.equal(formatKrwMan(8500), '8,500원');
});
