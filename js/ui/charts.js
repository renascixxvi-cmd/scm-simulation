// 캔버스 꺾은선. 보이는 탭의 시계열만 그립니다.

import { simState } from '../engine/simulation.js';
import { computeTaktAndBalance, computeSixBigLosses, deriveFactoryKingman } from '../engine/diagnostics.js';
import { getEl } from './dom.js';

export function drawLineChart(canvasId, seriesList, labels) {
  const canvas = getEl(canvasId);
  if (!canvas || canvas.offsetParent === null) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || 420;
  const h = canvas.clientHeight || 220;
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const pad = { l: 42, r: 16, t: 24, b: 24 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  let maxVal = 20;
  for (let sIdx = 0; sIdx < seriesList.length; sIdx++) {
    const data = seriesList[sIdx].data;
    for (let i = 0; i < data.length; i++) {
      if (data[i] > maxVal) maxVal = data[i];
    }
  }
  maxVal = Math.ceil(maxVal / 20) * 20;

  ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1;
  ctx.fillStyle = '#64748b'; ctx.font = '10px sans-serif'; ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + ph - (i / 4) * ph;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.fillText(Math.round((maxVal * i) / 4), pad.l - 6, y + 3);
  }

  let lx = pad.l;
  ctx.textAlign = 'left'; ctx.font = '11px sans-serif';
  for (let sIdx = 0; sIdx < seriesList.length; sIdx++) {
    const s = seriesList[sIdx];
    ctx.fillStyle = s.color;
    ctx.fillRect(lx, 7, 10, 3);
    ctx.fillStyle = '#334155';
    ctx.fillText(s.label, lx + 14, 12);
    lx += ctx.measureText(s.label).width + 26;
  }

  const n = labels.length;
  if (n < 2) {
    ctx.fillStyle = '#94a3b8'; ctx.textAlign = 'center';
    ctx.fillText('시뮬레이션을 진행하면 추이 그래프가 표시됩니다.', w * 0.5, h * 0.55);
    return;
  }

  for (let sIdx = 0; sIdx < seriesList.length; sIdx++) {
    const s = seriesList[sIdx];
    ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 2;
    ctx.beginPath();
    const data = s.data;
    for (let idx = 0; idx < data.length; idx++) {
      const x = pad.l + (idx / (n - 1)) * pw;
      const y = pad.t + ph - (Math.max(0, data[idx]) / maxVal) * ph;
      if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

// =========================================================================
// 공정 진단 전용 캔버스 차트 (Takt vs CT, 6대 로스 파레토, Kingman 대기곡선)
// =========================================================================

function prepareCanvas(canvasId, defaultW = 360, defaultH = 200) {
  const canvas = getEl(canvasId);
  if (!canvas || canvas.offsetParent === null) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth || defaultW;
  const h = canvas.clientHeight || defaultH;
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

export function drawTaktBarChart(canvasId, info) {
  const prep = prepareCanvas(canvasId);
  if (!prep || !info || !info.stages.length) return;
  const { ctx, w, h } = prep;
  const pad = { l: 38, r: 14, t: 24, b: 30 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  const maxY = Math.max(info.taktMin * 1.25, info.maxCt * 1.2, 1.0);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#64748b';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = (maxY * i) / 4;
    const y = pad.t + ph - (i / 4) * ph;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.fillText(val.toFixed(1), pad.l - 5, y + 3);
  }

  const count = info.stages.length;
  const step = pw / count;
  const barW = Math.min(38, step * 0.56);

  info.stages.forEach((st, idx) => {
    const cx = pad.l + step * idx + step * 0.5;
    const bh = (Math.min(st.effCtMin, maxY) / maxY) * ph;
    const y = pad.t + ph - bh;
    ctx.fillStyle = st.isDown
      ? '#991b1b'
      : st.overTakt
        ? '#ef4444'
        : st.isBottleneck
          ? '#f59e0b'
          : '#2563eb';
    ctx.fillRect(cx - barW * 0.5, y, barW, bh);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${st.effCtMin}분`, cx, Math.max(pad.t + 10, y - 4));

    ctx.fillStyle = '#475569';
    ctx.font = '10px sans-serif';
    const shortName = st.name.replace(/^\d+\s*/, '');
    ctx.fillText(shortName, cx, h - 10);
  });

  // Takt Time horizontal dashed line
  const taktY = pad.t + ph - (Math.min(info.taktMin, maxY) / maxY) * ph;
  ctx.save();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(pad.l, taktY);
  ctx.lineTo(w - pad.r, taktY);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Takt ${info.taktMin}분 (${info.shiftHours || 8}h · 수요 ${info.demand} EA)`, w - pad.r, Math.max(13, taktY - 5));
}

export function drawLossParetoChart(canvasId, info) {
  const prep = prepareCanvas(canvasId);
  if (!prep || !info || !info.items.length) return;
  const { ctx, w, h } = prep;
  const pad = { l: 38, r: 14, t: 24, b: 30 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  const maxMin = Math.max(10, ...info.items.map((it) => it.minutes)) * 1.2;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#64748b';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = (maxMin * i) / 4;
    const y = pad.t + ph - (i / 4) * ph;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.fillText(`${Math.round(val)}분`, pad.l - 5, y + 3);
  }

  const count = info.items.length;
  const step = pw / count;
  const barW = Math.min(42, step * 0.55);

  info.items.forEach((it, idx) => {
    const cx = pad.l + step * idx + step * 0.5;
    const bh = (it.minutes / maxMin) * ph;
    const y = pad.t + ph - bh;
    ctx.fillStyle = it.color;
    ctx.fillRect(cx - barW * 0.5, y, barW, bh);

    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${it.minutes.toFixed(1)}분 (${it.pct}%)`, cx, Math.max(pad.t + 10, y - 4));

    ctx.fillStyle = '#475569';
    ctx.font = '10px sans-serif';
    const shortLbl = it.label.replace(/\s*\([^)]*\)/, '');
    ctx.fillText(shortLbl, cx, h - 10);
  });

  ctx.fillStyle = '#334155';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`유효가동 ${info.productiveMin}분 / 총손실 ${info.totalLossMin}분 (${info.plannedMin}분 · ${info.shiftHours || 8}h 기준)`, pad.l, 13);
}

export function drawKingmanCurveChart(canvasId, info) {
  const prep = prepareCanvas(canvasId);
  if (!prep || !info || !info.current) return;
  const { ctx, w, h } = prep;
  const pad = { l: 42, r: 16, t: 24, b: 28 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  const curve = info.current.curve;
  const maxWq = Math.max(20, ...curve.map((pt) => pt.wq), info.current.wqMin) * 1.12;
  const minU = 50;
  const maxU = 97;
  const xForU = (uPct) => pad.l + ((Math.max(minU, Math.min(maxU, uPct)) - minU) / (maxU - minU)) * pw;
  const yForWq = (wq) => pad.t + ph - (Math.min(wq, maxWq) / maxWq) * ph;

  // Grid lines
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#64748b';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = (maxWq * i) / 4;
    const y = pad.t + ph - (i / 4) * ph;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.fillText(`${Math.round(val)}분`, pad.l - 5, y + 3);
  }
  ctx.textAlign = 'center';
  [50, 65, 80, 90, 95].forEach((uTick) => {
    const x = xForU(uTick);
    ctx.fillText(`${uTick}%`, x, h - 10);
  });

  // Danger zone (u >= 85%)
  const dangerX = xForU(85);
  ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
  ctx.fillRect(dangerX, pad.t, w - pad.r - dangerX, ph);

  // Curve
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  curve.forEach((pt, idx) => {
    const x = xForU(pt.uPct);
    const y = yForWq(pt.wq);
    if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Current operating point
  const curX = xForU(info.current.uPct);
  const curY = yForWq(info.current.wqMin);
  ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
  ctx.beginPath(); ctx.arc(curX, curY, 9, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath(); ctx.arc(curX, curY, 4.5, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`현재 u=${info.current.uPct}% → Wq≈${info.current.wqMin}분 (${info.bottleneckName})`, pad.l, 13);
}

export function drawCashFlowChart(canvasId, cashData, invData, labels) {
  const prep = prepareCanvas(canvasId, 420, 220);
  if (!prep) return;
  const { ctx, w, h } = prep;
  const pad = { l: 52, r: 16, t: 24, b: 24 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  // Legend
  ctx.textAlign = 'left';
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#10b981'; ctx.fillRect(pad.l, 7, 10, 3);
  ctx.fillStyle = '#334155'; ctx.fillText('보유 현금', pad.l + 14, 12);
  ctx.fillStyle = '#f59e0b'; ctx.fillRect(pad.l + 82, 7, 10, 3);
  ctx.fillStyle = '#334155'; ctx.fillText('재고 묶인 자금', pad.l + 96, 12);
  ctx.fillStyle = '#dc2626'; ctx.fillRect(pad.l + 190, 7, 10, 2);
  ctx.fillStyle = '#dc2626'; ctx.fillText('$0 파산선', pad.l + 204, 12);

  const n = labels.length;
  if (n < 2) {
    ctx.fillStyle = '#94a3b8'; ctx.textAlign = 'center';
    ctx.fillText('시뮬레이션을 진행하면 현금흐름 곡선이 표시됩니다.', w * 0.5, h * 0.55);
    return;
  }

  let minVal = 0;
  let maxVal = 1000;
  for (let i = 0; i < n; i += 1) {
    const c = cashData[i] || 0;
    const inv = invData[i] || 0;
    if (c < minVal) minVal = c;
    if (c > maxVal) maxVal = c;
    if (inv > maxVal) maxVal = inv;
  }
  const padSpan = Math.max(500, (maxVal - minVal) * 0.12);
  maxVal = Math.ceil((maxVal + padSpan) / 500) * 500;
  minVal = minVal < 0 ? Math.floor((minVal - padSpan) / 500) * 500 : 0;
  const span = Math.max(1, maxVal - minVal);
  const yOf = (v) => pad.t + ph - ((v - minVal) / span) * ph;

  // Grid
  ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1;
  ctx.fillStyle = '#64748b'; ctx.font = '10px sans-serif'; ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i += 1) {
    const val = minVal + (span * i) / 4;
    const y = yOf(val);
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.fillText(`$${Math.round(val).toLocaleString()}`, pad.l - 5, y + 3);
  }

  // Zero (Bankruptcy) line + red tint below 0
  const zeroY = yOf(0);
  if (minVal < 0) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
    ctx.fillRect(pad.l, zeroY, pw, pad.t + ph - zeroY);
  }
  ctx.save();
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 4]);
  ctx.beginPath(); ctx.moveTo(pad.l, zeroY); ctx.lineTo(w - pad.r, zeroY); ctx.stroke();
  ctx.restore();

  const drawSeries = (arr, color, width) => {
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < n; i += 1) {
      const x = pad.l + (i / (n - 1)) * pw;
      const y = yOf(arr[i] || 0);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };
  drawSeries(invData, '#f59e0b', 1.8);
  drawSeries(cashData, '#10b981', 2.4);
}

export function drawStressHistChart(canvasId, bins, summary) {
  const prep = prepareCanvas(canvasId, 440, 220);
  if (!prep || !bins || !bins.length) return;
  const { ctx, w, h } = prep;
  const pad = { l: 38, r: 14, t: 24, b: 30 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  const maxCnt = Math.max(1, ...bins.map((b) => b.count)) * 1.18;
  ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1;
  ctx.fillStyle = '#64748b'; ctx.font = '10px sans-serif'; ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i += 1) {
    const val = (maxCnt * i) / 4;
    const y = pad.t + ph - (i / 4) * ph;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.fillText(Math.round(val), pad.l - 5, y + 3);
  }

  const step = pw / bins.length;
  const barW = Math.max(10, step * 0.72);
  bins.forEach((b, idx) => {
    const cx = pad.l + step * idx + step * 0.5;
    const bh = (b.count / maxCnt) * ph;
    const y = pad.t + ph - bh;
    ctx.fillStyle = b.mid < 0 ? '#ef4444' : '#10b981';
    ctx.fillRect(cx - barW * 0.5, y, barW, bh);
    if (b.count > 0) {
      ctx.fillStyle = '#1e293b'; ctx.font = 'bold 9.5px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(b.count), cx, Math.max(pad.t + 9, y - 3));
    }
    if (idx % 2 === 0 || idx === bins.length - 1) {
      ctx.fillStyle = '#64748b'; ctx.font = '9.5px sans-serif'; ctx.textAlign = 'center';
      const kLbl = `${Math.round(b.mid / 1000)}k`;
      ctx.fillText(kLbl, cx, h - 10);
    }
  });

  if (summary) {
    ctx.fillStyle = '#334155'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`P10: $${summary.profitP10.toLocaleString()}  |  P50: $${summary.profitP50.toLocaleString()}  |  P90: $${summary.profitP90.toLocaleString()}`, pad.l, 13);
  }
}

export function drawStressCrisisChart(canvasId, crisisSummary) {
  const prep = prepareCanvas(canvasId, 440, 220);
  if (!prep || !crisisSummary || !crisisSummary.length) return;
  const { ctx, w, h } = prep;
  const items = crisisSummary.slice(0, 8);
  const pad = { l: 126, r: 42, t: 18, b: 14 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const rowH = ph / items.length;
  const barH = Math.min(16, rowH * 0.62);

  items.forEach((it, idx) => {
    const cy = pad.t + rowH * idx + rowH * 0.5;
    ctx.fillStyle = '#334155'; ctx.font = '10.5px sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(it.name, pad.l - 8, cy + 3.5);

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(pad.l, cy - barH * 0.5, pw, barH);

    const bw = (Math.max(0, Math.min(100, it.survivalPct)) / 100) * pw;
    ctx.fillStyle = it.survivalPct >= 85 ? '#10b981' : (it.survivalPct >= 60 ? '#f59e0b' : '#ef4444');
    ctx.fillRect(pad.l, cy - barH * 0.5, bw, barH);

    ctx.fillStyle = '#0f172a'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${it.survivalPct}%`, pad.l + pw + 6, cy + 3.5);
  });
}

// =========================================================================

export function redrawVisibleCharts() {
  if (simState.mainTab !== 'CT') return;
  const H = simState.history;
  const sub = simState.ctSubTab;
  if (sub === 'OVERVIEW') {
    drawLineChart('chart-ov-bwe', [
      { label: '소비자 수요', data: H.demand, color: '#0f172a', width: 2.2 },
      { label: '소매 발주', data: H.orders.RETAILER, color: '#10b981' },
      { label: '도매 발주', data: H.orders.WHOLESALER, color: '#f59e0b' },
      { label: '물류 발주', data: H.orders.DISTRIBUTOR, color: '#0ea5e9' },
      { label: '공장 발주', data: H.orders.FACTORY, color: '#2563eb' },
      { label: '1차공급자', data: H.orders.SUPPLIER, color: '#7c3aed' }
    ], H.turns);
  } else if (sub === 'FINANCE') {
    drawLineChart('chart-fin-pnl', [
      { label: '누적 매출', data: H.finRev || [], color: '#2563eb', width: 2.2 },
      { label: '누적 총비용', data: H.finCost || [], color: '#ef4444', width: 1.8 },
      { label: '누적 영업이익', data: H.finOpProfit || [], color: '#10b981', width: 2.4 }
    ], H.turns);
    drawCashFlowChart('chart-fin-cash', H.finCash || [], H.finInvVal || [], H.turns);
  } else if (sub === 'RAW_TERMINAL') {
    drawLineChart('chart-raw-flow', [
      { label: '공급자 발주요청', data: H.rawReq, color: '#7c3aed' },
      { label: '터미널 실제출고', data: H.rawShip, color: '#10b981' }
    ], H.turns);
    drawLineChart('chart-raw-queue', [
      { label: '대기 적체(Queue)', data: H.rawQueue, color: '#ef4444' },
      { label: '운송중(RAW_IN)', data: H.rawOO, color: '#2563eb' }
    ], H.turns);
  } else if (sub === 'SUPPLIER') {
    drawLineChart('chart-sup-flow', [
      { label: '공장 수주', data: H.orders.FACTORY, color: '#2563eb' },
      { label: '공급자 출고', data: H.ship.SUPPLIER, color: '#10b981' },
      { label: '보충 발주', data: H.orders.SUPPLIER, color: '#7c3aed' }
    ], H.turns);
    drawLineChart('chart-sup-inv', [
      { label: '공급자 OH', data: H.oh.SUPPLIER, color: '#0f172a' },
      { label: '미납 BO', data: H.bo.SUPPLIER, color: '#ef4444' },
      { label: '공장 RM', data: H.facRm, color: '#f59e0b' }
    ], H.turns);
  } else if (sub === 'FACTORY') {
    drawLineChart('chart-fac-prod', [
      { label: '물류 수주', data: H.orders.DISTRIBUTOR, color: '#0ea5e9' },
      { label: '실제 생산', data: H.facProd, color: '#2563eb' },
      { label: '유효 Capa', data: H.facCapa, color: '#10b981' }
    ], H.turns);
    drawLineChart('chart-fac-inv', [
      { label: '완제품 FG', data: H.oh.FACTORY, color: '#2563eb' },
      { label: '원자재 RM', data: H.facRm, color: '#f59e0b' },
      { label: '공정 WIP', data: H.facWip, color: '#7c3aed' }
    ], H.turns);
    drawTaktBarChart('chart-fac-takt', computeTaktAndBalance(simState));
    drawLossParetoChart('chart-fac-loss', computeSixBigLosses(simState));
    drawKingmanCurveChart('chart-fac-kingman', deriveFactoryKingman(simState));
  } else if (sub === 'DISTRIBUTOR') {
    drawLineChart('chart-dc-flow', [
      { label: '도매 수주', data: H.orders.WHOLESALER, color: '#f59e0b' },
      { label: '총 출고', data: H.ship.DISTRIBUTOR, color: '#0ea5e9' },
      { label: '크로스도킹', data: H.dcCross, color: '#10b981' }
    ], H.turns);
    drawLineChart('chart-dc-inv', [
      { label: '보관 OH', data: H.oh.DISTRIBUTOR, color: '#0ea5e9' },
      { label: '미납 BO', data: H.bo.DISTRIBUTOR, color: '#ef4444' },
      { label: '입고예정 OO', data: H.oo.DISTRIBUTOR, color: '#64748b' }
    ], H.turns);
  } else if (sub === 'WHOLESALER') {
    drawLineChart('chart-wh-flow', [
      { label: '소매 수주', data: H.orders.RETAILER, color: '#10b981' },
      { label: '일괄 발주', data: H.orders.WHOLESALER, color: '#f59e0b' },
      { label: '도매 출고', data: H.ship.WHOLESALER, color: '#2563eb' }
    ], H.turns);
    drawLineChart('chart-wh-inv', [
      { label: '도매 OH', data: H.oh.WHOLESALER, color: '#f59e0b' },
      { label: '미납 BO', data: H.bo.WHOLESALER, color: '#ef4444' },
      { label: '입고예정 OO', data: H.oo.WHOLESALER, color: '#64748b' }
    ], H.turns);
  } else if (sub === 'RETAILER') {
    drawLineChart('chart-ret-flow', [
      { label: '소비자 수요', data: H.demand, color: '#0f172a' },
      { label: '실제 판매', data: H.ship.RETAILER, color: '#10b981' },
      { label: '도매 발주', data: H.orders.RETAILER, color: '#2563eb' },
      { label: '이탈손실', data: H.retLost, color: '#ef4444' }
    ], H.turns);
    drawLineChart('chart-ret-inv', [
      { label: '매장 OH', data: H.oh.RETAILER, color: '#10b981' },
      { label: '이월 BO', data: H.bo.RETAILER, color: '#ef4444' },
      { label: '입고예정 OO', data: H.oo.RETAILER, color: '#64748b' }
    ], H.turns);
  }
}
