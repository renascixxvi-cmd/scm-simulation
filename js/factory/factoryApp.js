// 화장품·생활용품 OEM/ODM 스마트 공장 시뮬레이터 컨트롤러
import {
  FACTORY_PRESETS,
  FACTORY_CRISES,
  normalizeFactoryConfig,
  computeStaticFactoryMetrics,
  simulateFactory,
  compareShifts,
  runFactoryStressTest,
  computeExecutiveFinancialValuation,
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

let currentConfig = normalizeFactoryConfig(FACTORY_PRESETS.skincare_serum);
let customWhatIf = {
  demandPct: 0,
  materialPct: 0,
  oeeDeltaPct: 0,
  defectDeltaPct: 0,
  dsoDeltaDays: 0,
  outageDays: 0
};
let activeCrises = [...FACTORY_CRISES];
let selectedMatrixKey = 'current_baseline::baseline';
let caseFilterMode = 'all';
let caseSortMode = 'profit_desc';

let factoryTwin = null;
let lastSimResult = null;
let lastStressResult = null;
let lastDesignMeta = null;

// 90-Day Live Factory Playback state
let currentDay = 1;
let playTimer = null;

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
        <span class="preset-btn-meta">단가 ${formatKrwWon(p.unitPrice)} · 일 ${p.dailyOrder}EA · ${shiftLabel} · DSO ${p.dsoDays}일</span>
      </button>
    `;
  }).join('');

  wrap.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.preset;
      if (!FACTORY_PRESETS[id]) return;
      currentConfig = normalizeFactoryConfig({ ...FACTORY_PRESETS[id], extraMonthlyOpex: 0, assemblyLines: 2, aoiUpgrade: false, tpmActive: false });
      activeCrises = [...FACTORY_CRISES];
      resetCustomWhatIf(false);
      selectedMatrixKey = 'current_baseline::baseline';
      syncInputsFromConfig();
      refreshEverything();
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
  if ($('inp-docks')) $('inp-docks').value = currentConfig.dockBays;
  if ($('inp-demurrage')) $('inp-demurrage').value = currentConfig.demurragePerUnit;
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
    dockBays: Number($('inp-docks')?.value || 2),
    demurragePerUnit: Number($('inp-demurrage')?.value ?? 800),
    assemblyLines: $('chk-line3')?.checked ? 3 : 2,
    aoiUpgrade: Boolean($('chk-aoi')?.checked)
  });
}

function isCustomWhatIfActive() {
  return (
    customWhatIf.demandPct !== 0 ||
    customWhatIf.materialPct !== 0 ||
    customWhatIf.oeeDeltaPct !== 0 ||
    customWhatIf.defectDeltaPct !== 0 ||
    customWhatIf.dsoDeltaDays !== 0 ||
    customWhatIf.outageDays !== 0
  );
}

function buildActiveScenario() {
  if (!isCustomWhatIfActive()) return FACTORY_CRISES[0];
  const parts = [];
  if (customWhatIf.demandPct !== 0) parts.push(`수주 ${customWhatIf.demandPct > 0 ? '+' : ''}${customWhatIf.demandPct}%`);
  if (customWhatIf.materialPct !== 0) parts.push(`원가 ${customWhatIf.materialPct > 0 ? '+' : ''}${customWhatIf.materialPct}%`);
  if (customWhatIf.oeeDeltaPct !== 0) parts.push(`OEE ${customWhatIf.oeeDeltaPct > 0 ? '+' : ''}${customWhatIf.oeeDeltaPct}%p`);
  if (customWhatIf.defectDeltaPct !== 0) parts.push(`불량 +${customWhatIf.defectDeltaPct}%p`);
  if (customWhatIf.dsoDeltaDays !== 0) parts.push(`DSO ${customWhatIf.dsoDeltaDays > 0 ? '+' : ''}${customWhatIf.dsoDeltaDays}일`);
  if (customWhatIf.outageDays !== 0) parts.push(`중단 ${customWhatIf.outageDays}일`);

  return {
    id: 'custom_whatif',
    name: `[직접 설정] ${parts.join(' · ')}`,
    shortName: '내 직접 설정',
    category: '직접설정',
    demandMult: Math.max(0.2, 1 + customWhatIf.demandPct / 100),
    materialMult: Math.max(0.5, 1 + customWhatIf.materialPct / 100),
    oeeDeltaPct: customWhatIf.oeeDeltaPct,
    defectDeltaPct: customWhatIf.defectDeltaPct,
    dsoDeltaDays: customWhatIf.dsoDeltaDays,
    outageDays: customWhatIf.outageDays
  };
}

function syncWhatIfSlidersFromState() {
  const setSlider = (id, valId, val, fmt, isBad) => {
    if ($(id)) $(id).value = val;
    const el = $(valId);
    if (el) {
      el.textContent = fmt;
      el.className = `whatif-val tabular ${val === 0 ? '' : isBad ? 'neg' : 'pos'}`;
    }
  };
  setSlider('wi-demand', 'val-wi-demand', customWhatIf.demandPct, `${customWhatIf.demandPct > 0 ? '+' : ''}${customWhatIf.demandPct}%`, customWhatIf.demandPct < 0);
  setSlider('wi-material', 'val-wi-material', customWhatIf.materialPct, `${customWhatIf.materialPct > 0 ? '+' : ''}${customWhatIf.materialPct}%`, customWhatIf.materialPct > 0);
  setSlider('wi-oee', 'val-wi-oee', customWhatIf.oeeDeltaPct, `${customWhatIf.oeeDeltaPct > 0 ? '+' : ''}${customWhatIf.oeeDeltaPct}%p`, customWhatIf.oeeDeltaPct < 0);
  setSlider('wi-defect', 'val-wi-defect', customWhatIf.defectDeltaPct, `+${customWhatIf.defectDeltaPct}%p`, customWhatIf.defectDeltaPct > 0);
  setSlider('wi-dso', 'val-wi-dso', customWhatIf.dsoDeltaDays, `${customWhatIf.dsoDeltaDays > 0 ? '+' : ''}${customWhatIf.dsoDeltaDays}일`, customWhatIf.dsoDeltaDays > 0);
  setSlider('wi-outage', 'val-wi-outage', customWhatIf.outageDays, `${customWhatIf.outageDays}일`, customWhatIf.outageDays > 0);

  const pill = $('whatif-summary-pill');
  if (pill) {
    if (!isCustomWhatIfActive()) {
      pill.className = 'pill pill-ok';
      pill.textContent = '정상 기준 (변동 없음)';
    } else {
      const sc = buildActiveScenario();
      pill.className = 'pill pill-warn';
      pill.textContent = sc.name;
    }
  }
}

function resetCustomWhatIf(shouldRefresh = true) {
  customWhatIf = { demandPct: 0, materialPct: 0, oeeDeltaPct: 0, defectDeltaPct: 0, dsoDeltaDays: 0, outageDays: 0 };
  syncWhatIfSlidersFromState();
  if (shouldRefresh) {
    currentDay = 1;
    selectedMatrixKey = 'current_baseline::baseline';
    refreshEverything();
  }
}

function renderCashflowSvg(series, activeDay = null) {
  const wrap = $('chart-cashflow');
  if (!wrap || !series.length) return;
  const W = 540;
  const H = 210;
  const pad = { t: 18, r: 16, b: 28, l: 86 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;

  const vals = [0];
  series.forEach((pt) => vals.push(pt.cash, pt.cumProfit));
  let minV = Math.min(...vals);
  let maxV = Math.max(...vals);
  if (maxV - minV < 1000000) { maxV += 5000000; minV -= 5000000; }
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

  let markerSvg = '';
  if (activeDay && activeDay >= 1 && activeDay <= series.length) {
    const idx = activeDay - 1;
    const mx = xOf(idx);
    const my = yOf(series[idx].cash);
    markerSvg = `
      <line x1="${mx.toFixed(1)}" y1="${pad.t}" x2="${mx.toFixed(1)}" y2="${pad.t + innerH}" stroke="#1d4ed8" stroke-width="1.2" stroke-dasharray="2 2" opacity="0.65" />
      <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="4.5" fill="#1d4ed8" stroke="#ffffff" stroke-width="1.5" />
    `;
  }

  wrap.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="auto" style="display:block;">
      ${gridLines}
      <line x1="${pad.l}" y1="${zeroY.toFixed(1)}" x2="${W - pad.r}" y2="${zeroY.toFixed(1)}" stroke="#ef4444" stroke-width="1.3" stroke-dasharray="5 4" />
      <text x="${W - pad.r}" y="${(zeroY - 4).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="#dc2626">0원 (현금 고갈)</text>
      <path d="${profitPath}" fill="none" stroke="#10b981" stroke-width="2" stroke-dasharray="5 3" />
      <path d="${cashPath}" fill="none" stroke="#2563eb" stroke-width="2.6" />
      ${markerSvg}
      <text x="${pad.l}" y="${H - 8}" font-size="10.5" fill="#64748b">Day 1</text>
      <text x="${pad.l + innerW * 0.5}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="#64748b">Day 45</text>
      <text x="${W - pad.r}" y="${H - 8}" text-anchor="end" font-size="10.5" fill="#64748b">Day 90</text>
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

function renderHistogramSvg(bins, p10, median, p90) {
  const wrap = $('chart-hist');
  if (!wrap || !bins.length) return;
  const W = 460;
  const H = 190;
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

function updatePlaybackFrame(day) {
  currentDay = Math.max(1, Math.min(90, Math.round(day)));
  if ($('sld-day')) $('sld-day').value = currentDay;
  if (!lastSimResult || !lastSimResult.series.length) return;

  const pt = lastSimResult.series[currentDay - 1] || lastSimResult.series[0];
  const previewCrisis = buildActiveScenario();
  const effOee = lastSimResult.effOeePct;
  const effDefect = lastSimResult.effDefectPct;
  const effOrder = Math.round(currentConfig.dailyOrder * (previewCrisis.demandMult ?? 1));
  const effUtil = lastSimResult.dailyGoodCap > 0 ? Math.round((effOrder / lastSimResult.dailyGoodCap) * 100) : 999;
  const isOutageToday = Boolean(pt.isOutage);
  const isWeekendToday = !pt.isWorkday;
  const isCashAlertToday = pt.cash <= 0 || pt.cash < currentConfig.initialCash * 0.25;

  if (factoryTwin) {
    factoryTwin.updateState({
      shiftHours: currentConfig.shiftHours,
      oeePct: effOee,
      defectPct: effDefect,
      fillRatePct: lastSimResult.fillRatePct,
      capacityUtilPct: effUtil,
      dockBays: currentConfig.dockBays,
      dockUtilPct: lastSimResult.dockUtilPct,
      assemblyLines: currentConfig.assemblyLines,
      aoiUpgrade: currentConfig.aoiUpgrade,
      tpmActive: currentConfig.tpmActive,
      crisisId: previewCrisis.id,
      crisisName: previewCrisis.shortName,
      currentDay,
      isOutage: isOutageToday,
      isWeekend: isWeekendToday,
      isCashAlert: isCashAlertToday,
      dailyOrder: effOrder,
      dailyGoodCap: lastSimResult.dailyGoodCap
    });
  }

  const dayTypeLabel = isOutageToday ? '충진 중단!' : isWeekendToday ? '주말 휴무' : '평일 가동';
  if ($('lbl-day-readout')) {
    $('lbl-day-readout').textContent = `Day ${currentDay} (${dayTypeLabel}) · 보유현금 ${formatKrwMan(pt.cash)} · 누적손익 ${formatKrwMan(pt.cumProfit)}`;
    $('lbl-day-readout').style.color = pt.cash <= 0 ? '#dc2626' : isOutageToday ? '#b45309' : '#0f172a';
  }
  if ($('twin-hud-status')) {
    const lineTxt = currentConfig.assemblyLines === 3 ? '충진 3라인(증설)' : '충진 2라인';
    const aoiTxt = currentConfig.aoiUpgrade ? ' · AOI+' : '';
    $('twin-hud-status').textContent = `${previewCrisis.shortName} · Day ${currentDay}(${dayTypeLabel}) · ${currentConfig.shiftHours}h · OEE ${effOee}% · ${lineTxt}${aoiTxt} · 도크 ${currentConfig.dockBays}베이`;
  }
  if ($('twin-hud-dot')) {
    $('twin-hud-dot').className = `twin-hud-dot ${isOutageToday || pt.cash <= 0 || effOee < 60 ? 'danger' : (effUtil > 95 || lastSimResult.dockUtilPct > 100 || isCashAlertToday ? 'warn' : '')}`;
  }
  if ($('twin-hud-cap')) {
    const monProfit = lastSimResult.monthlyOperatingProfit;
    $('twin-hud-cap').textContent = `월 영업이익 ${monProfit >= 0 ? '+' : ''}${formatKrwMan(monProfit)} · 생산 ${lastSimResult.dailyGoodCap} EA / 수주 ${effOrder} EA`;
  }

  renderCashflowSvg(lastSimResult.series, currentDay);
}

function renderLivePnlAndShifts() {
  const previewCrisis = buildActiveScenario();
  const stat = computeStaticFactoryMetrics(currentConfig);
  const sim = simulateFactory(currentConfig, previewCrisis, 90);
  const shifts = compareShifts(currentConfig, 90);
  lastSimResult = sim;

  const badge = $('badge-health');
  if (!sim.survived) {
    badge.className = 'pill pill-danger';
    badge.textContent = `⚠️ [${previewCrisis.shortName}] Day ${sim.bankruptDay} 현금 고갈`;
  } else if (sim.monthlyOperatingProfit <= 0) {
    badge.className = 'pill pill-warn';
    badge.textContent = `⚠️ [${previewCrisis.shortName}] 월 영업적자`;
  } else if (sim.fillRatePct < 95) {
    badge.className = 'pill pill-warn';
    badge.textContent = `⚠️ [${previewCrisis.shortName}] 충진능력 부족 (${sim.fillRatePct}%)`;
  } else {
    badge.className = 'pill pill-ok';
    badge.textContent = `✓ [${previewCrisis.shortName}] 흑자·유동성 안정`;
  }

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
      <div class="kpi-label">일 양품 충진 / 하역 도크</div>
      <div class="kpi-val tabular">${sim.dailyGoodCap.toLocaleString('ko-KR')} EA · ${sim.fillRatePct}%</div>
      <div class="kpi-note">하역능력 ${sim.dailyDockCap.toLocaleString('ko-KR')} EA(${sim.dockUtilPct}%) · 90일 체선료 ${formatKrwMan(sim.totalDockDemurrage)}</div>
    </div>
    <div class="kpi-box">
      <div class="kpi-label">현금전환주기 (DSO - DPO)</div>
      <div class="kpi-val tabular">${stat.cccDays}일</div>
      <div class="kpi-note">브랜드사 ${sim.effDso}일 회수 · 원부자재 ${sim.effDpo}일 지급</div>
    </div>
    <div class="kpi-box ${cashCls}">
      <div class="kpi-label">90일 최저 보유 현금</div>
      <div class="kpi-val tabular">${escapeHtml(formatKrwMan(sim.minCash))}</div>
      <div class="kpi-note">${sim.survived ? `90일 기말 현금 ${formatKrwMan(sim.endingCash)}` : `Day ${sim.bankruptDay}에 보유 현금 0원 돌파`}</div>
    </div>
  `;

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
      refreshEverything();
    });
  });

  updatePlaybackFrame(currentDay);
  renderExecutiveBoard(previewCrisis);
}

function renderExecutiveBoard(previewCrisis) {
  const val = computeExecutiveFinancialValuation(currentConfig, previewCrisis, 90);

  if ($('exec-leak-badge')) {
    $('exec-leak-badge').textContent = `월간 운영 누수 ${formatKrwMan(val.totalMonthlyLeakage)} (연 ${formatKrwMan(val.totalAnnualLeakage)})`;
    $('exec-leak-badge').className = `pill ${val.totalMonthlyLeakage > 15000000 ? 'pill-danger' : val.totalMonthlyLeakage > 5000000 ? 'pill-warn' : 'pill-ok'}`;
  }

  if ($('exec-summary-strip')) {
    $('exec-summary-strip').innerHTML = `
      <div class="exec-hero">
        <div class="exec-hero-label">현재 조건 연간 예상 영업이익</div>
        <div class="exec-hero-val tabular" style="color:${val.baseAnnualProfit >= 0 ? '#047857' : '#b91c1c'};">${val.baseAnnualProfit >= 0 ? '+' : ''}${escapeHtml(formatKrwMan(val.baseAnnualProfit))}</div>
        <div class="exec-hero-sub">월 매출 ${formatKrwMan(val.baseMonthlyRevenue)} · 월 영업이익 ${formatKrwMan(val.baseMonthlyProfit)}</div>
      </div>
      <div class="exec-hero leak">
        <div class="exec-hero-label">매달 새는 운영 손실 합계 (5대 누수)</div>
        <div class="exec-hero-val tabular">-${escapeHtml(formatKrwMan(val.totalMonthlyLeakage))} / 월</div>
        <div class="exec-hero-sub">연간 환산 손실 <strong>-${escapeHtml(formatKrwMan(val.totalAnnualLeakage))}</strong> (개선 잠재력)</div>
      </div>
      <div class="exec-hero wc">
        <div class="exec-hero-label">외상 매출(DSO-DPO)에 묶인 현금</div>
        <div class="exec-hero-val tabular">${escapeHtml(formatKrwMan(val.workingCapitalTiedUp))}</div>
        <div class="exec-hero-sub">연 6% 자금조달 기준 월 금융비용 약 ${formatKrwMan(val.leakages[4].monthlyWon)}</div>
      </div>
    `;
  }

  if ($('tbl-exec-leakages')) {
    $('tbl-exec-leakages').innerHTML = val.leakages.map((l) => `
      <tr>
        <td><strong>${escapeHtml(l.label)}</strong></td>
        <td class="tabular" style="color:var(--text-sub);">${escapeHtml(l.metric)}</td>
        <td class="tabular" style="font-weight:800; color:${l.monthlyWon > 0 ? '#b91c1c' : '#047857'};">${l.monthlyWon > 0 ? '-' : ''}${escapeHtml(formatKrwMan(l.monthlyWon))}</td>
        <td class="tabular" style="font-weight:800; color:${l.annualWon > 0 ? '#b91c1c' : '#047857'};">${l.annualWon > 0 ? '-' : ''}${escapeHtml(formatKrwMan(l.annualWon))}</td>
        <td style="font-size:12px; color:#1d4ed8; font-weight:700;">${escapeHtml(l.actionHint)}</td>
      </tr>
    `).join('');
  }

  if ($('exec-lever-grid')) {
    $('exec-lever-grid').innerHTML = val.leverValues.map((lv) => {
      const sign = lv.monthlyWon >= 0 ? '+' : '';
      const unitTxt = lv.type === 'cash' ? '현금 확보' : '/ 월';
      return `
        <div class="lever-pill-card">
          <div class="lever-pill-title">${escapeHtml(lv.label)}</div>
          <div class="lever-pill-money tabular" style="color:${lv.monthlyWon >= 0 ? '#047857' : '#b91c1c'};">${sign}${escapeHtml(formatKrwMan(lv.monthlyWon))} <span style="font-size:10.5px; font-weight:700;">${unitTxt}</span></div>
          <div class="lever-pill-note">${escapeHtml(lv.note)}</div>
        </div>
      `;
    }).join('');
  }

  if ($('tbl-exec-decisions')) {
    $('tbl-exec-decisions').innerHTML = val.decisionCards.map((d, idx) => {
      const pillCls = d.tone === 'ok' ? 'pill-ok' : d.tone === 'warn' ? 'pill-warn' : 'pill-danger';
      return `
        <tr>
          <td>
            <strong>${escapeHtml(d.title)}</strong>
            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${escapeHtml(d.desc)}</div>
          </td>
          <td class="tabular">${d.monthlyInvest > 0 ? formatKrwMan(d.monthlyInvest) : '0원'}</td>
          <td class="tabular" style="font-weight:800; color:${d.monthlyProfitDelta >= 0 ? '#047857' : '#b91c1c'};">${d.monthlyProfitDelta >= 0 ? '+' : ''}${escapeHtml(formatKrwMan(d.monthlyProfitDelta))}</td>
          <td class="tabular" style="font-weight:800; color:${d.annualProfitDelta >= 0 ? '#047857' : '#b91c1c'};">${d.annualProfitDelta >= 0 ? '+' : ''}${escapeHtml(formatKrwMan(d.annualProfitDelta))}</td>
          <td class="tabular" style="font-weight:700; color:${d.cashDelta >= 0 ? '#047857' : '#b91c1c'};">${d.cashDelta >= 0 ? '+' : ''}${escapeHtml(formatKrwMan(d.cashDelta))}</td>
          <td><span class="pill ${pillCls}">${escapeHtml(d.verdict)}</span></td>
          <td><button type="button" class="btn btn-sm btn-primary btn-apply-exec" data-idx="${idx}">적용</button></td>
        </tr>
      `;
    }).join('');

    $('tbl-exec-decisions').querySelectorAll('.btn-apply-exec').forEach((btn) => {
      btn.addEventListener('click', () => {
        const card = val.decisionCards[Number(btn.dataset.idx)];
        if (!card) return;
        currentConfig = normalizeFactoryConfig({ ...currentConfig, ...card.patch });
        syncInputsFromConfig();
        refreshEverything();
        btn.textContent = '✓ 적용됨';
        setTimeout(() => { btn.textContent = '적용'; }, 1400);
      });
    });
  }
}

function applyExactCaseTo3D(defensePatch, crisisId, key) {
  if (defensePatch && Object.keys(defensePatch).length > 0) {
    currentConfig = normalizeFactoryConfig({ ...currentConfig, ...defensePatch });
    syncInputsFromConfig();
  }
  const cObj = (crisisId === 'custom_whatif')
    ? buildActiveScenario()
    : (activeCrises.find((c) => c.id === crisisId) || FACTORY_CRISES[0]);
  customWhatIf = {
    demandPct: Math.round(((cObj.demandMult ?? 1) - 1) * 100),
    materialPct: Math.round(((cObj.materialMult ?? 1) - 1) * 100),
    oeeDeltaPct: Math.round(cObj.oeeDeltaPct || 0),
    defectDeltaPct: Number((cObj.defectDeltaPct || 0).toFixed(1)),
    dsoDeltaDays: Math.round(cObj.dsoDeltaDays || 0),
    outageDays: Math.round(cObj.outageDays || 0)
  };
  syncWhatIfSlidersFromState();
  selectedMatrixKey = key || '';
  currentDay = cObj && cObj.outageDays > 0 ? 22 : 1;
  renderLivePnlAndShifts();
  if (lastStressResult) renderCasesMatrix(lastStressResult);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderCasesMatrix(res) {
  const wrap = $('cases-matrix-wrap');
  if (!wrap || !res?.matrix) return;

  if ($('cases-count-badge')) {
    $('cases-count-badge').textContent = `총 ${res.totalCases}개 경우의 수 (${res.defenseCount}전략 × ${res.crisisCount}위기)`;
  }

  const crises = res.matrix.crises;
  // Show current baseline + top 7 strategies in the heatmap for crisp readability (all 270 are in the filter table below)
  const topRows = res.matrix.rows.slice(0, 8);

  const headerCols = crises.map((c) => `<th title="${escapeHtml(c.name)}">${escapeHtml(c.shortName || c.name)}</th>`).join('');
  const bodyRows = topRows.map((row) => {
    const cellsHtml = row.cells.map((cell) => {
      const key = `${cell.defenseId}::${cell.crisisId}`;
      const isSel = key === selectedMatrixKey ? 'selected-cell' : '';
      let cls = 'cell-ok';
      let tag = '생존';
      if (!cell.survived) {
        cls = 'cell-dead';
        tag = `파산 D${cell.bankruptDay}`;
      } else if (cell.totalOperatingProfit < 0) {
        cls = 'cell-warn';
        tag = '적자생존';
      } else if (cell.totalOperatingProfit >= 60000000) {
        cls = 'cell-great';
        tag = '고수익';
      }
      const manShort = `${cell.totalOperatingProfit >= 0 ? '+' : ''}${Math.round(cell.totalOperatingProfit / 10000).toLocaleString('ko-KR')}만`;
      return `
        <td>
          <button type="button" class="matrix-cell-btn ${cls} ${isSel}" data-def-id="${escapeHtml(cell.defenseId)}" data-crisis-id="${escapeHtml(cell.crisisId)}" title="${escapeHtml(cell.defenseName)} × ${escapeHtml(cell.crisisName)} | 90일 손익 ${formatKrwMan(cell.totalOperatingProfit)} | 최저현금 ${formatKrwMan(cell.minCash)}">
            <span>${tag}</span>
            <span class="tabular" style="font-size:9.5px; opacity:0.9;">${manShort}</span>
          </button>
        </td>
      `;
    }).join('');

    return `
      <tr>
        <td title="${escapeHtml(row.defense.name)}">${escapeHtml(row.defense.name)} <span class="pill ${row.defense.survivalRatePct >= 90 ? 'pill-ok' : row.defense.survivalRatePct >= 60 ? 'pill-warn' : 'pill-danger'}" style="margin-left:4px;">${row.defense.survivalRatePct}%</span></td>
        ${cellsHtml}
      </tr>
    `;
  }).join('');

  wrap.innerHTML = `
    <table class="matrix-table">
      <thead>
        <tr>
          <th>운영·설비 조합 (행) ╲ 현장 위기 (열)</th>
          ${headerCols}
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
    </table>
  `;

  wrap.querySelectorAll('.matrix-cell-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const defId = btn.dataset.defId;
      const crisisId = btn.dataset.crisisId;
      const row = res.matrix.rows.find((r) => r.defense.id === defId);
      applyExactCaseTo3D(row?.defense?.patch || {}, crisisId, `${defId}::${crisisId}`);
    });
  });

  renderAllCasesTable(res);
}

function renderAllCasesTable(res) {
  const tbody = $('tbl-all-cases');
  if (!tbody || !res?.allRuns) return;

  let list = [...res.allRuns];
  if (caseFilterMode === 'survived') list = list.filter((r) => r.survived);
  else if (caseFilterMode === 'bankrupt') list = list.filter((r) => !r.survived);
  else if (caseFilterMode === 'profitable') list = list.filter((r) => r.survived && r.totalOperatingProfit > 0);

  if (caseSortMode === 'profit_desc') list.sort((a, b) => b.totalOperatingProfit - a.totalOperatingProfit);
  else if (caseSortMode === 'profit_asc') list.sort((a, b) => a.totalOperatingProfit - b.totalOperatingProfit);
  else if (caseSortMode === 'cash_asc') list.sort((a, b) => a.minCash - b.minCash);
  else if (caseSortMode === 'fill_desc') list.sort((a, b) => b.fillRatePct - a.fillRatePct);

  if ($('cases-filter-summary')) {
    $('cases-filter-summary').textContent = `표시 ${Math.min(list.length, 60)}건 / 조건 일치 ${list.length}건 (전체 ${res.allRuns.length}건)`;
  }

  const shown = list.slice(0, 60);
  tbody.innerHTML = shown.map((c) => `
    <tr>
      <td><strong>${escapeHtml(c.defenseName)}</strong></td>
      <td>${escapeHtml(c.crisisShortName)}</td>
      <td>${c.survived ? '<span class="pill pill-ok">생존</span>' : `<span class="pill pill-danger">파산 Day ${c.bankruptDay}</span>`}</td>
      <td class="tabular" style="font-weight:800; color:${c.totalOperatingProfit >= 0 ? '#047857' : '#b91c1c'};">${escapeHtml(formatKrwMan(c.totalOperatingProfit))}</td>
      <td class="tabular" style="color:${c.minCash > 0 ? '#0f172a' : '#b91c1c'};">${escapeHtml(formatKrwMan(c.minCash))}</td>
      <td class="tabular">${c.fillRatePct}%</td>
      <td><button type="button" class="btn btn-sm btn-replay-case" data-def-id="${escapeHtml(c.defenseId)}" data-crisis-id="${escapeHtml(c.crisisId)}">3D로 보기</button></td>
    </tr>
  `).join('');

  tbody.querySelectorAll('.btn-replay-case').forEach((btn) => {
    btn.addEventListener('click', () => {
      const defId = btn.dataset.defId;
      const crisisId = btn.dataset.crisisId;
      const row = res.matrix.rows.find((r) => r.defense.id === defId);
      applyExactCaseTo3D(row?.defense?.patch || {}, crisisId, `${defId}::${crisisId}`);
    });
  });
}

function renderStressResults(res, design) {
  lastStressResult = res;
  lastDesignMeta = design;

  renderCasesMatrix(res);

  const isGem = Boolean(design?.source && design.source.startsWith('gemini-'));
  $('stress-meta-badge').textContent = isGem
    ? `Gemini (${design.source}) + ${res.totalCases}개 경우의 수 검증`
    : `코드 엔진 ${res.totalCases}개 경우의 수 실시간 검증`;

  const verdictEl = $('stress-verdict');
  const rate = res.baselineSurvivalRatePct;
  const cls = rate >= 90 ? 'ok' : rate >= 60 ? 'warn' : 'danger';
  const headline = rate >= 90
    ? `현재 화장품 OEM 조건 생존율 ${rate}% — 위기 내성이 양호합니다.`
    : rate >= 60
      ? `현재 화장품 OEM 조건 생존율 ${rate}% — 복합 위기에서 현금 고갈 위험이 있습니다.`
      : `현재 화장품 OEM 조건 생존율 ${rate}% — 고위험! 최강 방어안 적용 또는 운전자본 확충이 시급합니다.`;

  const aiTags = design?.aiCrisesNames?.length
    ? `<br/><span style="font-size:11.5px; opacity:0.9;">🤖 Gemini 설계 화장품 OEM 맞춤 위기: ${escapeHtml(design.aiCrisesNames.join(' · '))}</span>`
    : '';

  verdictEl.className = `status-banner ${cls}`;
  verdictEl.innerHTML = `<strong>${escapeHtml(headline)}</strong><br/>${escapeHtml(design?.architectNote || '')}${aiTags}`;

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
      <div class="kpi-note">전체 ${res.totalCases}개 경우의 수 평균 생존율 ${res.overallSurvivalRatePct}%</div>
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
      refreshEverything();
      btn.textContent = '✓ 적용됨';
      setTimeout(() => { btn.textContent = '공장에 적용'; }, 1400);
    });
  });

  renderThresholdsAndChecklist(res, computeStaticFactoryMetrics(currentConfig));
}

function renderThresholdsAndChecklist(stressRes, stat) {
  const th = stressRes.thresholds;
  $('threshold-grid').innerHTML = `
    <div class="th-card">
      <div class="th-label">① 손익분기 최소 수주량 (BEP)</div>
      <div class="th-val tabular">월 ${Number.isFinite(th.monthlyBepUnits) ? th.monthlyBepUnits.toLocaleString('ko-KR') : '-'} EA</div>
      <div class="th-sub">영업일 기준 일 ${Number.isFinite(th.dailyBepUnits) ? th.dailyBepUnits.toLocaleString('ko-KR') : '-'} EA 미만이면 매월 적자</div>
    </div>
    <div class="th-card">
      <div class="th-label">② 위기 90% 생존 최소 운전자본</div>
      <div class="th-val tabular">${escapeHtml(formatKrwMan(th.requiredCashFor90Pct))}</div>
      <div class="th-sub">전체 ${stressRes.totalCases}개 경우의 수 검증 기준 (현재 ${formatKrwMan(currentConfig.initialCash)})</div>
    </div>
    <div class="th-card">
      <div class="th-label">③ 원료 급등 시 허용 최대 DSO</div>
      <div class="th-val tabular">${th.maxSafeDso}일 이내</div>
      <div class="th-sub">현재 계약 DSO ${currentConfig.dsoDays}일 (${currentConfig.dsoDays <= th.maxSafeDso ? '안전 범위' : '선금/단축 권고'})</div>
    </div>
  `;

  $('field-checklist').innerHTML = stressRes.checklist.map((txt) => `
    <li>
      <input type="checkbox" />
      <span>${escapeHtml(txt)}</span>
    </li>
  `).join('');
}

function refreshEverything(customDesign = null) {
  renderLivePnlAndShifts();
  const baseCrises = customDesign?.crises || activeCrises;
  const crisesWithCustom = isCustomWhatIfActive()
    ? [buildActiveScenario(), ...baseCrises.filter((c) => c.id !== 'custom_whatif')]
    : baseCrises;
  const design = customDesign || {
    source: 'local',
    config: currentConfig,
    crises: crisesWithCustom,
    aiCrisesNames: [],
    architectNote: '현재 좌측에 입력된 화장품 OEM 실제 데이터와 상단 직접 조절 변수를 기준으로 모든 경우의 수를 실시간 계산했습니다.'
  };
  const stressRes = runFactoryStressTest(currentConfig, { crises: crisesWithCustom, horizonDays: 90 });
  renderStressResults(stressRes, design);
}

function togglePlayback() {
  const btn = $('btn-play-90d');
  if (playTimer) {
    clearInterval(playTimer);
    playTimer = null;
    if (btn) btn.textContent = '▶ 90일 가동 재생';
    return;
  }
  if (currentDay >= 90) currentDay = 1;
  if (btn) btn.textContent = '⏸ 일시정지';
  playTimer = setInterval(() => {
    if (currentDay >= 90) {
      clearInterval(playTimer);
      playTimer = null;
      if (btn) btn.textContent = '▶ 90일 가동 재생';
      return;
    }
    updatePlaybackFrame(currentDay + 1);
  }, 240);
}

function exportCsvReport() {
  const rows = [
    ['[화장품 OEM/ODM 입력 조건]', '값'],
    ['품목(SKU) 프리셋', FACTORY_PRESETS[currentConfig.presetId]?.name || currentConfig.presetId],
    ['납품단가(원)', currentConfig.unitPrice],
    ['원료·용기 원가(원)', currentConfig.materialCost],
    ['일 수주량(EA)', currentConfig.dailyOrder],
    ['월 고정비(원)', currentConfig.monthlyFixedCost],
    ['교대제(시간)', currentConfig.shiftHours],
    ['설비 OEE(%)', currentConfig.oeePct],
    ['불량률(%)', currentConfig.defectPct],
    ['DSO(일)', currentConfig.dsoDays],
    ['DPO(일)', currentConfig.dpoDays],
    ['초기 보유현금(원)', currentConfig.initialCash]
  ];

  if (lastStressResult?.allRuns?.length) {
    rows.push([]);
    rows.push(['운영·설비 전략', '현장 위기 상황', '생존여부', '파산일', '90일 영업이익(원)', '최저 현금(원)', '납기 충족률(%)']);
    lastStressResult.allRuns.forEach((r) => {
      rows.push([
        r.defenseName,
        r.crisisName,
        r.survived ? '생존' : '파산',
        r.bankruptDay || '-',
        r.totalOperatingProfit,
        r.minCash,
        r.fillRatePct
      ]);
    });
  }

  const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cosmetics_oem_all_cases_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function initEvents() {
  const inputIds = [
    'inp-price', 'inp-material', 'inp-order', 'inp-fixed',
    'inp-hourly', 'inp-oee', 'inp-defect', 'inp-labor',
    'inp-penalty', 'inp-docks', 'inp-demurrage',
    'inp-cash', 'inp-dso', 'inp-dpo', 'chk-newline',
    'chk-line3', 'chk-aoi'
  ];
  let debounceTimer = null;
  const onInputChanged = () => {
    readConfigFromInputs();
    renderLivePnlAndShifts();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => refreshEverything(), 120);
  };
  inputIds.forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('input', onInputChanged);
    el.addEventListener('change', onInputChanged);
  });

  document.querySelectorAll('#shift-seg .shift-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentConfig.shiftHours = Number(btn.dataset.shift);
      syncInputsFromConfig();
      refreshEverything();
    });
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

  // Live 90-day Playback controls
  if ($('btn-play-90d')) $('btn-play-90d').addEventListener('click', togglePlayback);
  if ($('btn-step-day')) $('btn-step-day').addEventListener('click', () => updatePlaybackFrame(currentDay >= 90 ? 1 : currentDay + 1));
  if ($('btn-reset-day')) $('btn-reset-day').addEventListener('click', () => updatePlaybackFrame(1));
  if ($('sld-day')) {
    $('sld-day').addEventListener('input', (e) => updatePlaybackFrame(Number(e.target.value)));
  }

  // Custom What-If Scenario Sliders
  const whatIfMap = [
    ['wi-demand', 'demandPct'],
    ['wi-material', 'materialPct'],
    ['wi-oee', 'oeeDeltaPct'],
    ['wi-defect', 'defectDeltaPct'],
    ['wi-dso', 'dsoDeltaDays'],
    ['wi-outage', 'outageDays']
  ];
  let whatIfTimer = null;
  whatIfMap.forEach(([elId, key]) => {
    const el = $(elId);
    if (!el) return;
    el.addEventListener('input', () => {
      customWhatIf[key] = Number(el.value);
      syncWhatIfSlidersFromState();
      if (key === 'outageDays' && customWhatIf.outageDays > 0 && currentDay < 22) {
        currentDay = 22;
      }
      selectedMatrixKey = isCustomWhatIfActive() ? 'current_baseline::custom_whatif' : 'current_baseline::baseline';
      renderLivePnlAndShifts();
      clearTimeout(whatIfTimer);
      whatIfTimer = setTimeout(() => refreshEverything(), 140);
    });
  });

  if ($('btn-reset-whatif')) {
    $('btn-reset-whatif').addEventListener('click', () => resetCustomWhatIf(true));
  }

  // Cases filter & sort
  document.querySelectorAll('[data-case-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      caseFilterMode = btn.dataset.caseFilter || 'all';
      document.querySelectorAll('[data-case-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      if (lastStressResult) renderAllCasesTable(lastStressResult);
    });
  });
  if ($('sel-cases-sort')) {
    $('sel-cases-sort').addEventListener('change', (e) => {
      caseSortMode = e.target.value;
      if (lastStressResult) renderAllCasesTable(lastStressResult);
    });
  }

  // Example brief buttons
  document.querySelectorAll('[data-brief]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ex = FACTORY_BRIEF_EXAMPLES[btn.dataset.brief];
      if (!ex) return;
      $('txt-brief').value = ex.text;
    });
  });

  // Restore & persist Gemini/Vertex API key locally in browser only (never committed to GitHub)
  const KEY_STORAGE = 'scm_factory_gemini_api_key';
  const keyInput = $('inp-gemini-key');
  if (keyInput) {
    try {
      const saved = window.localStorage.getItem(KEY_STORAGE);
      if (saved) {
        keyInput.value = saved;
        if ($('gemini-status')) {
          $('gemini-status').style.color = '#047857';
          $('gemini-status').textContent = saved.startsWith('AQ.')
            ? '✓ 브라우저 로컬 저장됨 (Vertex Express 키)'
            : '✓ 브라우저 로컬 저장됨 (Gemini 키)';
        }
      }
    } catch {
      // ignore storage errors
    }
    keyInput.addEventListener('change', () => {
      try {
        const val = keyInput.value.trim();
        if (val) window.localStorage.setItem(KEY_STORAGE, val);
        else window.localStorage.removeItem(KEY_STORAGE);
      } catch {
        // ignore storage errors
      }
    });
  }

  // Gemini key test
  $('btn-test-key').addEventListener('click', async () => {
    const key = $('inp-gemini-key').value.trim();
    const status = $('gemini-status');
    if (!key) {
      status.style.color = '#b91c1c';
      status.textContent = 'API 키를 입력해 주세요.';
      return;
    }
    try { window.localStorage.setItem(KEY_STORAGE, key); } catch {}
    status.style.color = '#4338ca';
    status.textContent = '연결 테스트 중...';
    try {
      const { model } = await testGeminiApiKey(key);
      status.style.color = '#047857';
      status.textContent = `✓ 연결 성공 (${model}${key.startsWith('AQ.') ? ' · Vertex' : ''})`;
    } catch (err) {
      status.style.color = '#b91c1c';
      status.textContent = `✗ 실패: ${String(err.message || err).slice(0, 56)}`;
    }
  });

  // Run AI Briefing + Stress test
  $('btn-run-stress').addEventListener('click', async () => {
    const btn = $('btn-run-stress');
    const brief = $('txt-brief').value.trim();
    const apiKey = $('inp-gemini-key').value.trim();
    btn.disabled = true;
    btn.textContent = '⏳ AI 설계 및 경우의 수 검증 중...';

    try {
      let design;
      if (brief) {
        design = apiKey
          ? await requestFactoryGeminiDesign(apiKey, brief, currentConfig)
          : parseFactoryBriefing(brief, currentConfig);
        currentConfig = normalizeFactoryConfig(design.config);
        activeCrises = design.crises;
        syncInputsFromConfig();
      } else {
        design = {
          source: 'local',
          config: currentConfig,
          crises: activeCrises,
          aiCrisesNames: [],
          architectNote: '현재 좌측 화장품 OEM 공장 조건을 기준으로 전체 경우의 수를 재검증했습니다.'
        };
      }
      refreshEverything(design);
    } catch (err) {
      const verdict = $('stress-verdict');
      verdict.className = 'status-banner warn';
      verdict.innerHTML = `<strong>⚠️ Gemini 호출 실패 (${escapeHtml(err.message || err)})</strong> — 내장 파산 설계자로 대체 검증을 실행합니다.`;
      const fallback = parseFactoryBriefing(brief, currentConfig);
      activeCrises = fallback.crises;
      refreshEverything(fallback);
    } finally {
      btn.disabled = false;
      btn.textContent = '🚀 AI 브리핑 반영 & 재검증';
    }
  });

  $('btn-export-csv').addEventListener('click', exportCsvReport);
}

// Bootstrap
const host3d = $('factory-3d-host');
if (host3d && window.THREE) {
  factoryTwin = new Factory3DTwin(host3d);
}
syncInputsFromConfig();
syncWhatIfSlidersFromState();
initEvents();
refreshEverything();
