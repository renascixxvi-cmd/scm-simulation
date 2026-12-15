// 중소 제조공장 손익·생존 리허설 앱 컨트롤러
import {
  FACTORY_PRESETS,
  FACTORY_CRISES,
  normalizeFactoryConfig,
  computeStaticFactoryMetrics,
  simulateFactory,
  compareShifts,
  runFactoryStressTest,
  formatKrwMan,
  formatKrwWon
} from './factoryEngine.js';

import {
  FACTORY_BRIEF_EXAMPLES,
  parseFactoryBriefing,
  requestFactoryGeminiDesign,
  testGeminiApiKey
} from './factoryAI.js';

import { Factory3DTwin } from './factory3d.js';

let currentConfig = normalizeFactoryConfig(FACTORY_PRESETS.auto_cnc);
let activePreviewCrisisId = 'baseline';
let factoryTwin = null;
let lastStressResult = null;
let lastDesignMeta = null;

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderPresets() {
  const wrap = $('preset-list');
  if (!wrap) return;
  wrap.innerHTML = Object.values(FACTORY_PRESETS).map((p) => {
    const active = currentConfig.presetId === p.id ? 'active' : '';
    const shiftLabel = p.shiftHours === 8 ? '1교대' : p.shiftHours === 16 ? '2교대' : '3교대';
    return `
      <button type="button" class="preset-btn ${active}" data-preset="${p.id}">
        <span class="preset-btn-name">${escapeHtml(p.name)}</span>
        <span class="preset-btn-meta">단가 ${formatKrwWon(p.unitPrice)} · ${shiftLabel} · DSO ${p.dsoDays}일</span>
      </button>
    `;
  }).join('');

  wrap.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.preset;
      if (!FACTORY_PRESETS[id]) return;
      currentConfig = normalizeFactoryConfig({ ...FACTORY_PRESETS[id], extraMonthlyOpex: 0 });
      syncInputsFromConfig();
      renderAllLive();
    });
  });
}

function syncInputsFromConfig() {
  $('inp-price').value = currentConfig.unitPrice;
  $('inp-material').value = currentConfig.materialCost;
  $('inp-order').value = currentConfig.dailyOrder;
  $('inp-fixed').value = Math.round(currentConfig.monthlyFixedCost / 10000);
  $('inp-hourly').value = currentConfig.hourlyRate;
  $('inp-oee').value = currentConfig.oeePct;
  $('inp-defect').value = currentConfig.defectPct;
  $('inp-labor').value = Math.round(currentConfig.laborPerShiftDay / 10000);
  $('inp-penalty').value = currentConfig.latePenaltyPerUnit;
  $('inp-cash').value = Math.round(currentConfig.initialCash / 10000);
  $('inp-dso').value = currentConfig.dsoDays;
  $('inp-dpo').value = currentConfig.dpoDays;
  $('chk-newline').checked = Boolean(currentConfig.newLineMode);
  if ($('chk-line3')) $('chk-line3').checked = currentConfig.assemblyLines === 3;
  if ($('chk-aoi')) $('chk-aoi').checked = Boolean(currentConfig.aoiUpgrade);

  document.querySelectorAll('#shift-seg .shift-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.shift) === currentConfig.shiftHours);
  });
  renderPresets();
}

function readConfigFromInputs() {
  currentConfig = normalizeFactoryConfig({
    ...currentConfig,
    unitPrice: Number($('inp-price').value),
    materialCost: Number($('inp-material').value),
    dailyOrder: Number($('inp-order').value),
    monthlyFixedCost: Number($('inp-fixed').value) * 10000,
    hourlyRate: Number($('inp-hourly').value),
    oeePct: Number($('inp-oee').value),
    defectPct: Number($('inp-defect').value),
    laborPerShiftDay: Number($('inp-labor').value) * 10000,
    latePenaltyPerUnit: Number($('inp-penalty').value),
    initialCash: Number($('inp-cash').value) * 10000,
    dsoDays: Number($('inp-dso').value),
    dpoDays: Number($('inp-dpo').value),
    newLineMode: $('chk-newline').checked,
    assemblyLines: $('chk-line3')?.checked ? 3 : 2,
    aoiUpgrade: Boolean($('chk-aoi')?.checked)
  });
}

function renderCashflowSvg(series) {
  const wrap = $('chart-cashflow');
  if (!wrap || !series.length) return;
  const W = 540;
  const H = 210;
  const pad = { t: 18, r: 16, b: 28, l: 86 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;

  const vals = [0];
  series.forEach((pt) => {
    vals.push(pt.cash, pt.cumProfit);
  });
  let minV = Math.min(...vals);
  let maxV = Math.max(...vals);
  if (maxV - minV < 1000000) {
    maxV += 5000000;
    minV -= 5000000;
  }
  const span = maxV - minV;

  const xOf = (i) => pad.l + (i / Math.max(1, series.length - 1)) * innerW;
  const yOf = (v) => pad.t + ((maxV - v) / span) * innerH;

  const cashPath = series.map((pt, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(pt.cash).toFixed(1)}`).join(' ');
  const profitPath = series.map((pt, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(pt.cumProfit).toFixed(1)}`).join(' ');
  const zeroY = yOf(0);

  const ticks = [maxV, maxV - span * 0.5, minV];
  const gridLines = ticks.map((v) => {
    const y = yOf(v);
    return `
      <line x1="${pad.l}" y1="${y.toFixed(1)}" x2="${W - pad.r}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3 3" />
      <text x="${pad.l - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#64748b">${escapeHtml(formatKrwMan(v))}</text>
    `;
  }).join('');

  wrap.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="auto" style="display:block;">
      ${gridLines}
      <line x1="${pad.l}" y1="${zeroY.toFixed(1)}" x2="${W - pad.r}" y2="${zeroY.toFixed(1)}" stroke="#ef4444" stroke-width="1.3" stroke-dasharray="5 4" />
      <text x="${W - pad.r}" y="${(zeroY - 4).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="#dc2626">0원 (현금 고갈)</text>
      <path d="${profitPath}" fill="none" stroke="#10b981" stroke-width="2" stroke-dasharray="5 3" />
      <path d="${cashPath}" fill="none" stroke="#2563eb" stroke-width="2.6" />
      <text x="${pad.l}" y="${H - 8}" font-size="10.5" fill="#64748b">Day 1</text>
      <text x="${pad.l + innerW * 0.5}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#64748b">Day 45</text>
      <text x="${W - pad.r}" y="${H - 8}" text-anchor="end" font-size="10.5" fill="#64748b">Day 90</text>
    </svg>
  `;
}

function renderHistogramSvg(bins, p10, median, p90) {
  const wrap = $('chart-hist');
  if (!wrap || !bins.length) return;
  const W = 460;
  const H = 200;
  const pad = { t: 18, r: 14, b: 36, l: 28 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const maxC = Math.max(1, ...bins.map((b) => b.count));
  const bw = innerW / bins.length;

  const bars = bins.map((b, i) => {
    const h = (b.count / maxC) * innerH;
    const x = pad.l + i * bw + 3;
    const y = pad.t + innerH - h;
    const mid = (b.from + b.to) / 2;
    const fill = mid < 0 ? '#ef4444' : '#3b82f6';
    return `
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(4, bw - 6).toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${fill}" opacity="0.86">
        <title>${formatKrwMan(b.from)} ~ ${formatKrwMan(b.to)}: ${b.count}건</title>
      </rect>
      <text x="${(x + (bw - 6) / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#475569">${b.count > 0 ? b.count : ''}</text>
    `;
  }).join('');

  wrap.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="auto" style="display:block;">
      ${bars}
      <line x1="${pad.l}" y1="${pad.t + innerH}" x2="${W - pad.r}" y2="${pad.t + innerH}" stroke="#cbd5e1" />
      <text x="${pad.l}" y="${H - 18}" font-size="10" fill="#b91c1c" font-weight="700">P10: ${escapeHtml(formatKrwMan(p10))}</text>
      <text x="${W / 2}" y="${H - 18}" text-anchor="middle" font-size="10" fill="#0f172a" font-weight="800">중앙값: ${escapeHtml(formatKrwMan(median))}</text>
      <text x="${W - pad.r}" y="${H - 18}" text-anchor="end" font-size="10" fill="#047857" font-weight="700">P90: ${escapeHtml(formatKrwMan(p90))}</text>
      <text x="${W / 2}" y="${H - 4}" text-anchor="middle" font-size="9.5" fill="#64748b">빨간 막대: 90일 적자 구간 · 파란 막대: 흑자 구간</text>
    </svg>
  `;
}

function renderDecisionCliffSvg(cliff) {
  const wrap = $('chart-cliff');
  if (!wrap || !cliff || !cliff.orderSweep?.length) return;
  const pts = cliff.orderSweep;
  const W = 460;
  const H = 165;
  const pad = { t: 16, r: 16, b: 30, l: 74 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;

  const vals = [0];
  pts.forEach((p) => vals.push(p.normalMinCash, p.stressMinCash));
  let minV = Math.min(...vals);
  let maxV = Math.max(...vals);
  if (maxV - minV < 1000000) { maxV += 5000000; minV -= 5000000; }
  const span = maxV - minV;

  const xOf = (i) => pad.l + (i / Math.max(1, pts.length - 1)) * innerW;
  const yOf = (v) => pad.t + ((maxV - v) / span) * innerH;
  const zeroY = yOf(0);

  const normPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.normalMinCash).toFixed(1)}`).join(' ');
  const stressPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.stressMinCash).toFixed(1)}`).join(' ');

  wrap.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="auto" style="display:block;">
      <rect x="${pad.l}" y="${zeroY.toFixed(1)}" width="${innerW}" height="${Math.max(0, pad.t + innerH - zeroY).toFixed(1)}" fill="#fef2f2" opacity="0.7" />
      <line x1="${pad.l}" y1="${zeroY.toFixed(1)}" x2="${W - pad.r}" y2="${zeroY.toFixed(1)}" stroke="#dc2626" stroke-width="1.3" stroke-dasharray="4 3" />
      <text x="${pad.l - 6}" y="${(yOf(maxV) + 4).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#64748b">${escapeHtml(formatKrwMan(maxV))}</text>
      <text x="${pad.l - 6}" y="${(zeroY + 3).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="800" fill="#dc2626">0원 절벽</text>
      <text x="${pad.l - 6}" y="${(yOf(minV) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#64748b">${escapeHtml(formatKrwMan(minV))}</text>
      <path d="${normPath}" fill="none" stroke="#2563eb" stroke-width="2.2" />
      <path d="${stressPath}" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="5 3" />
      <text x="${pad.l}" y="${H - 10}" font-size="9.5" fill="#475569">${pts[0].dailyOrder}EA/일</text>
      <text x="${pad.l + innerW / 2}" y="${H - 10}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f172a">파란선: 정상 최저현금 · 주황점선: 복합위기 최저현금</text>
      <text x="${W - pad.r}" y="${H - 10}" text-anchor="end" font-size="9.5" fill="#475569">${pts[pts.length - 1].dailyOrder}EA/일</text>
    </svg>
  `;
}

function renderAllLive() {
  const previewCrisis = FACTORY_CRISES.find((c) => c.id === activePreviewCrisisId) || FACTORY_CRISES[0];
  const stat = computeStaticFactoryMetrics(currentConfig);
  const sim = simulateFactory(currentConfig, previewCrisis, 90);
  const shifts = compareShifts(currentConfig, 90);

  // Sync 3D Factory Digital Twin & HUD
  const effOee = Math.max(25, Math.min(98, Math.round(currentConfig.oeePct + (previewCrisis.oeeDeltaPct || 0))));
  const effDefect = Math.max(0.2, Number((currentConfig.defectPct + (previewCrisis.defectDeltaPct || 0)).toFixed(1)));
  const effOrder = Math.round(currentConfig.dailyOrder * (previewCrisis.demandMult ?? 1));
  const effUtil = sim.dailyGoodCap > 0 ? Math.round((effOrder / sim.dailyGoodCap) * 100) : 999;
  const isOutage = (previewCrisis.outageDays || 0) > 0;
  const isCashAlert = !sim.survived || sim.minCash < currentConfig.initialCash * 0.25;

  if (factoryTwin) {
    factoryTwin.updateState({
      shiftHours: currentConfig.shiftHours,
      oeePct: effOee,
      defectPct: effDefect,
      fillRatePct: sim.fillRatePct,
      capacityUtilPct: effUtil,
      assemblyLines: currentConfig.assemblyLines,
      aoiUpgrade: currentConfig.aoiUpgrade,
      tpmActive: currentConfig.tpmActive,
      crisisId: previewCrisis.id,
      crisisName: previewCrisis.shortName,
      isOutage,
      isCashAlert,
      dailyOrder: effOrder,
      dailyGoodCap: sim.dailyGoodCap
    });
  }
  if ($('twin-hud-status')) {
    const lineTxt = currentConfig.assemblyLines === 3 ? '2F 3라인(증설)' : '2F 2라인';
    const aoiTxt = currentConfig.aoiUpgrade ? ' · 3F AOI+' : '';
    $('twin-hud-status').textContent = `${previewCrisis.shortName} · ${currentConfig.shiftHours}h · OEE ${effOee}% · ${lineTxt}${aoiTxt}`;
  }
  if ($('twin-hud-dot')) {
    $('twin-hud-dot').className = `twin-hud-dot ${isOutage || effOee < 60 ? 'danger' : (effUtil > 95 || isCashAlert ? 'warn' : '')}`;
  }
  if ($('twin-hud-cap')) {
    $('twin-hud-cap').textContent = `일 능력 ${sim.dailyGoodCap} EA / 수주 ${effOrder} EA (충족 ${sim.fillRatePct}%)`;
  }

  // Health badge
  const badge = $('badge-health');
  if (!sim.survived) {
    badge.className = 'pill pill-danger';
    badge.textContent = `⚠️ Day ${sim.bankruptDay} 현금 고갈 위험`;
  } else if (sim.monthlyOperatingProfit <= 0) {
    badge.className = 'pill pill-warn';
    badge.textContent = '⚠️ 월 영업적자 구조';
  } else if (sim.fillRatePct < 95) {
    badge.className = 'pill pill-warn';
    badge.textContent = `⚠️ 생산능력 부족 (충족률 ${sim.fillRatePct}%)`;
  } else {
    badge.className = 'pill pill-ok';
    badge.textContent = '✓ 정상 흑자·유동성 안정';
  }

  // KPI 6 cards
  const profitCls = sim.monthlyOperatingProfit > 0 ? 'ok' : 'danger';
  const cashCls = !sim.survived ? 'danger' : sim.minCash < currentConfig.initialCash * 0.35 ? 'warn' : 'ok';
  const capCls = sim.fillRatePct >= 98 ? 'ok' : sim.fillRatePct >= 85 ? 'warn' : 'danger';

  $('kpi-grid').innerHTML = `
    <div class="kpi-box">
      <div class="kpi-label">월 예상 매출 (영업일 22일)</div>
      <div class="kpi-val tabular">${escapeHtml(formatKrwMan(sim.monthlyRevenue))}</div>
      <div class="kpi-note">납품단가 ${formatKrwWon(currentConfig.unitPrice)} · 공헌이익 ${formatKrwWon(stat.unitContribution)}/EA</div>
    </div>
    <div class="kpi-box ${profitCls}">
      <div class="kpi-label">월 예상 영업이익 (이익률)</div>
      <div class="kpi-val tabular">${escapeHtml(formatKrwMan(sim.monthlyOperatingProfit))}</div>
      <div class="kpi-note">영업이익률 ${sim.operatingMarginPct}% · 월 현장인건비 ${formatKrwMan(stat.monthlyLabor)}</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">월 손익분기 판매량 (BEP)</div>
      <div class="kpi-val tabular">${Number.isFinite(stat.monthlyBepUnits) ? `${stat.monthlyBepUnits.toLocaleString('ko-KR')} EA` : '산출 불가'}</div>
      <div class="kpi-note">일 최소 ${Number.isFinite(stat.dailyBepUnits) ? stat.dailyBepUnits.toLocaleString('ko-KR') : '-'} EA (현재 수주 ${currentConfig.dailyOrder} EA/일)</div>
    </div>
    <div class="kpi-box ${capCls}">
      <div class="kpi-label">일 양품 능력 / 수주 충족률</div>
      <div class="kpi-val tabular">${stat.dailyGoodCap.toLocaleString('ko-KR')} EA · ${sim.fillRatePct}%</div>
      <div class="kpi-note">설비 부하율 ${stat.capacityUtilPct}% · 90일 납기지연비 ${formatKrwMan(sim.totalLatePenalty)}</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">현금전환주기 (DSO - DPO)</div>
      <div class="kpi-val tabular">${stat.cccDays}일</div>
      <div class="kpi-note">매출채권 ${currentConfig.dsoDays}일 회수 · 자재 ${currentConfig.dpoDays}일 지급</div>
    </div>
    <div class="kpi-box ${cashCls}">
      <div class="kpi-label">90일 최저 보유 현금</div>
      <div class="kpi-val tabular">${escapeHtml(formatKrwMan(sim.minCash))}</div>
      <div class="kpi-note">${sim.survived ? `90일 기말 현금 ${formatKrwMan(sim.endingCash)}` : `Day ${sim.bankruptDay}에 보유 현금 0원 돌파`}</div>
    </div>
  `;

  renderCashflowSvg(sim.series);

  // Shift comparison table
  $('tbl-shifts').innerHTML = shifts.map((s) => `
    <tr class="${s.isCurrent ? 'active-row' : ''}">
      <td>${escapeHtml(s.label)}</td>
      <td class="tabular">${s.dailyGoodCap.toLocaleString('ko-KR')} EA</td>
      <td class="tabular">${s.fillRatePct}%</td>
      <td class="tabular" style="color:${s.monthlyOperatingProfit >= 0 ? '#047857' : '#b91c1c'}; font-weight:800;">${escapeHtml(formatKrwMan(s.monthlyOperatingProfit))}</td>
      <td>
        ${s.isCurrent
          ? '<span class="pill pill-blue">현재</span>'
          : `<button type="button" class="btn btn-sm btn-switch-shift" data-shift="${s.shiftHours}">적용</button>`}
      </td>
    </tr>
  `).join('');

  $('tbl-shifts').querySelectorAll('.btn-switch-shift').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentConfig.shiftHours = Number(btn.dataset.shift);
      syncInputsFromConfig();
      renderAllLive();
    });
  });

  // Update baseline thresholds & checklist even before running stress test
  if (!lastStressResult) {
    renderThresholdsAndChecklist(null, stat);
  }
}

function renderThresholdsAndChecklist(stressRes, stat) {
  const th = stressRes ? stressRes.thresholds : {
    monthlyBepUnits: stat.monthlyBepUnits,
    dailyBepUnits: stat.dailyBepUnits,
    requiredCashFor90Pct: Math.round(currentConfig.initialCash * 1.15),
    maxSafeDso: currentConfig.dsoDays
  };

  $('threshold-grid').innerHTML = `
    <div class="th-card">
      <div class="th-label">① 손익분기 최소 수주량 (BEP)</div>
      <div class="th-val tabular">월 ${Number.isFinite(th.monthlyBepUnits) ? th.monthlyBepUnits.toLocaleString('ko-KR') : '-'} EA</div>
      <div class="th-sub">영업일 기준 일 ${Number.isFinite(th.dailyBepUnits) ? th.dailyBepUnits.toLocaleString('ko-KR') : '-'} EA 미만이면 매월 적자</div>
    </div>
    <div class="th-card">
      <div class="th-label">② 위기 90% 생존 최소 운전자본</div>
      <div class="th-val tabular">${escapeHtml(formatKrwMan(th.requiredCashFor90Pct))}</div>
      <div class="th-sub">${stressRes ? '10종+ 위기 전수 검증 기준 (현재 ' + formatKrwMan(currentConfig.initialCash) + ')' : '리허설 실행 시 정밀 임계치 산출'}</div>
    </div>
    <div class="th-card">
      <div class="th-label">③ 원가 급등 시 허용 최대 DSO</div>
      <div class="th-val tabular">${th.maxSafeDso}일 이내</div>
      <div class="th-sub">현재 계약 DSO ${currentConfig.dsoDays}일 (${currentConfig.dsoDays <= th.maxSafeDso ? '안전 범위' : '단축 권고'})</div>
    </div>
  `;

  const items = stressRes ? stressRes.checklist : [
    `월 최소 ${Number.isFinite(stat.monthlyBepUnits) ? stat.monthlyBepUnits.toLocaleString('ko-KR') : '-'}개 (일 ${Number.isFinite(stat.dailyBepUnits) ? stat.dailyBepUnits.toLocaleString('ko-KR') : '-'}개) 수주 물량이 계약서에 확정되어 있는가?`,
    `현재 교대제(${currentConfig.shiftHours}시간) 기준 일 양품 능력(${stat.dailyGoodCap}개)이 성수기 수주를 감당할 수 있는가?`,
    '상단 [🚀 리허설 전수 검증 실행]을 돌려 흑자도산 임계 운전자본과 최강 방어 전략을 확인했는가?'
  ];

  $('field-checklist').innerHTML = items.map((txt) => `
    <li>
      <input type="checkbox" />
      <span>${escapeHtml(txt)}</span>
    </li>
  `).join('');
}

function renderStressResults(res, design) {
  lastStressResult = res;
  lastDesignMeta = design;

  const isGem = Boolean(design?.source && design.source.startsWith('gemini-'));
  $('stress-meta-badge').textContent = isGem
    ? `Gemini (${design.source}) + 코드 ${res.totalCases}건 검증`
    : `코드 엔진 ${res.totalCases}건 전수 검증 완료`;

  const verdictEl = $('stress-verdict');
  const rate = res.baselineSurvivalRatePct;
  const cls = rate >= 90 ? 'ok' : rate >= 60 ? 'warn' : 'danger';
  const headline = rate >= 90
    ? `현재 공장 조건 생존율 ${rate}% — 위기 내성이 양호합니다.`
    : rate >= 60
      ? `현재 공장 조건 생존율 ${rate}% — 복합 위기에서 현금 고갈 위험이 있습니다.`
      : `현재 공장 조건 생존율 ${rate}% — 고위험! 아래 최강 방어안 적용 또는 운전자본 확충이 시급합니다.`;

  const aiTags = design?.aiCrisesNames?.length
    ? `<br/><span style="font-size:11.5px; opacity:0.9;">🤖 Gemini 설계 맞춤 위기: ${escapeHtml(design.aiCrisesNames.join(' · '))}</span>`
    : '';

  verdictEl.className = `status-banner ${cls}`;
  verdictEl.innerHTML = `<strong>${escapeHtml(headline)}</strong><br/>${escapeHtml(design?.architectNote || '')}${aiTags}`;

  $('stress-results-wrap').classList.remove('hidden');

  // 3-Round Adversarial Battle Log (만 개의 가게 스타일)
  if ($('battle-rounds') && Array.isArray(res.adversarialRounds)) {
    $('battle-rounds').innerHTML = res.adversarialRounds.map((r) => `
      <div class="round-card ${escapeHtml(r.tone || 'indigo')}">
        <div class="round-badge">${escapeHtml(r.badge)}</div>
        <div class="round-title">${escapeHtml(r.title)}</div>
        <div class="round-detail">${escapeHtml(r.detail)}</div>
        <div class="round-metric">
          <span>${escapeHtml(r.metricLabel)}</span>
          <span class="tabular">${escapeHtml(r.metricValue)}</span>
        </div>
      </div>
    `).join('');
  }

  $('stress-kpis').innerHTML = `
    <div class="kpi-box ${cls}">
      <div class="kpi-label">현재 공장 위기 생존율</div>
      <div class="kpi-val tabular">${res.baselineSurvivalRatePct}%</div>
      <div class="kpi-note">전체 ${res.totalCases}건 평균 생존율 ${res.overallSurvivalRatePct}%</div>
    </div>
    <div class="kpi-box ${res.p10Profit >= 0 ? 'ok' : 'danger'}">
      <div class="kpi-label">최악 10% (P10) 90일 영업이익</div>
      <div class="kpi-val tabular">${escapeHtml(formatKrwMan(res.p10Profit))}</div>
      <div class="kpi-note">중앙값 ${formatKrwMan(res.medianProfit)} · 상위 10% ${formatKrwMan(res.p90Profit)}</div>
    </div>
    <div class="kpi-box ${res.baselineWorstCash > 0 ? 'ok' : 'danger'}">
      <div class="kpi-label">현재 조건 최악 최저 현금</div>
      <div class="kpi-val tabular">${escapeHtml(formatKrwMan(res.baselineWorstCash))}</div>
      <div class="kpi-note">90% 생존 권고 운전자본: ${formatKrwMan(res.thresholds.requiredCashFor90Pct)}</div>
    </div>
  `;

  // Crisis bars
  $('crisis-bars').innerHTML = res.crisisBreakdown.map((c) => {
    const color = c.survivalRatePct >= 85 ? '#10b981' : c.survivalRatePct >= 50 ? '#f59e0b' : '#ef4444';
    return `
      <div class="crisis-row" title="${escapeHtml(c.name)} (평균 손익 ${formatKrwMan(c.avgProfit)})">
        <span class="crisis-name">${escapeHtml(c.shortName)}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${c.survivalRatePct}%; background:${color};"></div></div>
        <span class="crisis-pct tabular" style="color:${color};">${c.survivalRatePct}%</span>
      </div>
    `;
  }).join('');

  renderDecisionCliffSvg(res.decisionCliff);
  renderHistogramSvg(res.histogram, res.p10Profit, res.medianProfit, res.p90Profit);

  // Top 5 defenses
  $('tbl-defenses').innerHTML = res.topDefenses.map((d, idx) => `
    <tr class="${idx === 0 ? 'active-row' : ''}">
      <td><span class="pill ${idx === 0 ? 'pill-ok' : 'pill-blue'}">#${idx + 1}</span></td>
      <td><strong>${escapeHtml(d.name)}</strong></td>
      <td class="tabular" style="font-weight:800; color:${d.survivalRatePct >= 90 ? '#047857' : d.survivalRatePct >= 60 ? '#b45309' : '#b91c1c'};">${d.survivalRatePct}%</td>
      <td class="tabular">${escapeHtml(formatKrwMan(d.p10Profit))}</td>
      <td class="tabular">${escapeHtml(formatKrwMan(d.avgProfit))}</td>
      <td class="tabular">${escapeHtml(formatKrwMan(d.worstMinCash))}</td>
      <td><button type="button" class="btn btn-sm btn-primary btn-apply-def" data-idx="${idx}">공장에 적용</button></td>
    </tr>
  `).join('');

  $('tbl-defenses').querySelectorAll('.btn-apply-def').forEach((btn) => {
    btn.addEventListener('click', () => {
      const def = res.topDefenses[Number(btn.dataset.idx)];
      if (!def) return;
      currentConfig = normalizeFactoryConfig({ ...currentConfig, ...def.patch });
      syncInputsFromConfig();
      renderAllLive();
      btn.textContent = '✓ 적용됨';
      setTimeout(() => { btn.textContent = '공장에 적용'; }, 1500);
    });
  });

  renderThresholdsAndChecklist(res, computeStaticFactoryMetrics(currentConfig));
}

function exportCsvReport() {
  const stat = computeStaticFactoryMetrics(currentConfig);
  const sim = simulateFactory(currentConfig, FACTORY_CRISES[0], 90);
  const rows = [
    ['항목', '값'],
    ['공장 프리셋', FACTORY_PRESETS[currentConfig.presetId]?.name || currentConfig.presetId],
    ['납품단가(원)', currentConfig.unitPrice],
    ['원재료비(원)', currentConfig.materialCost],
    ['일 수주량(EA)', currentConfig.dailyOrder],
    ['월 고정비(원)', currentConfig.monthlyFixedCost],
    ['교대제(시간)', currentConfig.shiftHours],
    ['설비 OEE(%)', currentConfig.oeePct],
    ['불량률(%)', currentConfig.defectPct],
    ['DSO(일)', currentConfig.dsoDays],
    ['DPO(일)', currentConfig.dpoDays],
    ['초기 보유현금(원)', currentConfig.initialCash],
    ['월 예상 매출(원)', sim.monthlyRevenue],
    ['월 예상 영업이익(원)', sim.monthlyOperatingProfit],
    ['월 BEP 판매량(EA)', stat.monthlyBepUnits],
    ['일 양품 능력(EA)', stat.dailyGoodCap],
    ['90일 최저 현금(원)', sim.minCash]
  ];

  if (lastStressResult) {
    rows.push([]);
    rows.push(['[스트레스 테스트 TOP 5 방어 전략]', '위기 생존율(%)', 'P10 90일 손익(원)', '평균 90일 손익(원)', '최저 현금(원)']);
    lastStressResult.topDefenses.forEach((d) => {
      rows.push([d.name, d.survivalRatePct, d.p10Profit, d.avgProfit, d.worstMinCash]);
    });
  }

  const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `factory_survival_report_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function initEvents() {
  const inputIds = [
    'inp-price', 'inp-material', 'inp-order', 'inp-fixed',
    'inp-hourly', 'inp-oee', 'inp-defect', 'inp-labor',
    'inp-penalty', 'inp-cash', 'inp-dso', 'inp-dpo', 'chk-newline',
    'chk-line3', 'chk-aoi'
  ];
  inputIds.forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('input', () => {
      readConfigFromInputs();
      renderAllLive();
    });
    el.addEventListener('change', () => {
      readConfigFromInputs();
      renderAllLive();
    });
  });

  document.querySelectorAll('#shift-seg .shift-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentConfig.shiftHours = Number(btn.dataset.shift);
      syncInputsFromConfig();
      renderAllLive();
    });
  });

  // Example brief buttons
  document.querySelectorAll('[data-brief]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ex = FACTORY_BRIEF_EXAMPLES[btn.dataset.brief];
      if (!ex) return;
      $('txt-brief').value = ex.text;
    });
  });

  // Gemini key test
  $('btn-test-key').addEventListener('click', async () => {
    const key = $('inp-gemini-key').value.trim();
    const status = $('gemini-status');
    if (!key) {
      status.style.color = '#b91c1c';
      status.textContent = 'API 키를 입력해 주세요.';
      return;
    }
    status.style.color = '#4338ca';
    status.textContent = '연결 테스트 중...';
    try {
      const { model } = await testGeminiApiKey(key);
      status.style.color = '#047857';
      status.textContent = `✓ 연결 성공 (${model})`;
    } catch (err) {
      status.style.color = '#b91c1c';
      status.textContent = `✗ 실패: ${String(err.message || err).slice(0, 48)}`;
    }
  });

  // Run full stress test
  $('btn-run-stress').addEventListener('click', async () => {
    const btn = $('btn-run-stress');
    const brief = $('txt-brief').value.trim();
    const apiKey = $('inp-gemini-key').value.trim();
    btn.disabled = true;
    btn.textContent = '⏳ 전수 검증 중...';

    try {
      let design;
      if (brief) {
        design = apiKey
          ? await requestFactoryGeminiDesign(apiKey, brief, currentConfig)
          : parseFactoryBriefing(brief, currentConfig);
        currentConfig = normalizeFactoryConfig(design.config);
        syncInputsFromConfig();
        renderAllLive();
      } else {
        design = {
          source: 'local',
          config: currentConfig,
          crises: FACTORY_CRISES,
          aiCrisesNames: [],
          architectNote: '현재 좌측에 입력된 우리 공장 조건을 기준으로 10종 공장 위기 × 18종 방어 전략을 전수 검증했습니다.'
        };
      }

      const result = runFactoryStressTest(currentConfig, { crises: design.crises, horizonDays: 90 });
      renderStressResults(result, design);
    } catch (err) {
      const verdict = $('stress-verdict');
      verdict.className = 'status-banner warn';
      verdict.innerHTML = `<strong>⚠️ Gemini 호출 실패 (${escapeHtml(err.message || err)})</strong> — 내장 파산 설계자로 대체 검증을 실행합니다.`;
      const fallback = parseFactoryBriefing(brief, currentConfig);
      const result = runFactoryStressTest(currentConfig, { crises: fallback.crises, horizonDays: 90 });
      renderStressResults(result, fallback);
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 리허설 전수 검증 실행';
    }
  });

  // 3D Camera floor presets & cutaway toggle
  document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-cam]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (factoryTwin) factoryTwin.setViewMode(btn.dataset.cam);
    });
  });

  if ($('btn-cutaway')) {
    $('btn-cutaway').addEventListener('click', () => {
      const btn = $('btn-cutaway');
      const next = !btn.classList.contains('active');
      btn.classList.toggle('active', next);
      btn.textContent = next ? '외벽 절개 ON' : '외벽 절개 OFF';
      if (factoryTwin) factoryTwin.setCutaway(next);
    });
  }

  // Live 3D Crisis Preview buttons
  document.querySelectorAll('[data-preview-crisis]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activePreviewCrisisId = btn.dataset.previewCrisis || 'baseline';
      document.querySelectorAll('[data-preview-crisis]').forEach((b) => {
        b.classList.toggle('active-crisis', b === btn);
      });
      renderAllLive();
    });
  });

  $('btn-export-csv').addEventListener('click', exportCsvReport);
}

// Bootstrap
const host3d = $('factory-3d-host');
if (host3d && window.THREE) {
  factoryTwin = new Factory3DTwin(host3d);
}
syncInputsFromConfig();
initEvents();
renderAllLive();
