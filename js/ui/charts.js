// 캔버스 꺾은선. 보이는 탭의 시계열만 그립니다.

import { simState } from '../engine/simulation.js';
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
