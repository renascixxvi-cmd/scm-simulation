/**
 * Lightweight Canvas 2D Charts — White Minimal Flat Aesthetic
 */

export function drawCashflowChart(canvas, points) {
  if (!canvas || !points || points.length < 2) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 320;
  const h = canvas.clientHeight || 110;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  ctx.clearRect(0, 0, w, h);

  const padL = 8;
  const padR = 8;
  const padT = 14;
  const padB = 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const balances = points.map((p) => p.balance);
  const minVal = Math.min(...balances) * 0.96;
  const maxVal = Math.max(...balances) * 1.03;
  const span = Math.max(1, maxVal - minVal);

  // Subtle horizontal guide lines
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 2; i++) {
    const y = padT + (plotH * i) / 2;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
  }

  // Balance curve
  ctx.beginPath();
  points.forEach((p, i) => {
    const x = padL + (plotW * i) / (points.length - 1);
    const y = padT + plotH - ((p.balance - minVal) / span) * plotH;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#2563eb';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Points & outflow markers
  points.forEach((p, i) => {
    const x = padL + (plotW * i) / (points.length - 1);
    const y = padT + plotH - ((p.balance - minVal) / span) * plotH;
    if (p.outflow > 0) {
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (i === 0 || i === points.length - 1) {
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    if (i === 0 || i === 3 || i === 6 || i === 10) {
      ctx.fillStyle = '#64748b';
      ctx.font = '10px -apple-system, sans-serif';
      ctx.textAlign = i === 0 ? 'left' : i === 10 ? 'right' : 'center';
      ctx.fillText(p.label, x, h - 5);
    }
  });
}

export function drawDvrSparkline(canvas, snapshots, activeIndex) {
  if (!canvas || !snapshots || snapshots.length < 2) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 400;
  const h = canvas.clientHeight || 36;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  ctx.clearRect(0, 0, w, h);

  const occs = snapshots.map((s) => s.totalOccupancy);
  const maxOcc = Math.max(8, ...occs);
  const revs = snapshots.map((s) => s.totalRevenue);
  const minRev = Math.min(...revs);
  const maxRev = Math.max(minRev + 1000, ...revs);

  // Occupancy bars (light slate/blue)
  const barW = Math.max(2, w / snapshots.length - 1);
  snapshots.forEach((s, i) => {
    const x = (i / (snapshots.length - 1)) * (w - barW);
    const bh = (s.totalOccupancy / maxOcc) * (h - 6);
    ctx.fillStyle = i === activeIndex ? '#2563eb' : '#cbd5e1';
    ctx.fillRect(x, h - bh, barW, bh);
  });

  // Revenue trend line (green)
  ctx.beginPath();
  snapshots.forEach((s, i) => {
    const x = (i / (snapshots.length - 1)) * w;
    const y = h - 3 - ((s.totalRevenue - minRev) / (maxRev - minRev)) * (h - 8);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Active playhead indicator
  if (activeIndex >= 0 && activeIndex < snapshots.length) {
    const px = (activeIndex / Math.max(1, snapshots.length - 1)) * w;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }
}

function formatManWon(val) {
  const man = Math.round(val / 10000);
  return `${man.toLocaleString('ko-KR')}만`;
}

/**
 * 12-Month Annual Revenue (Bars) & Operating Profit (Line) Chart
 */
export function drawAnnualBarChart(canvas, annualSeries) {
  if (!canvas || !annualSeries || annualSeries.length === 0) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 500;
  const h = canvas.clientHeight || 200;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const padL = 48;
  const padR = 14;
  const padT = 18;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxRev = Math.max(100000, ...annualSeries.map((m) => m.revenue)) * 1.12;

  // Horizontal grid + Y labels
  ctx.font = '10px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 3; i++) {
    const y = padT + (plotH * i) / 3;
    const val = maxRev * (1 - i / 3);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.fillText(formatManWon(val), padL - 6, y + 3);
  }

  const slotW = plotW / annualSeries.length;
  const barW = Math.max(10, slotW * 0.56);

  // Revenue bars
  annualSeries.forEach((m, i) => {
    const x = padL + i * slotW + (slotW - barW) / 2;
    const bh = (m.revenue / maxRev) * plotH;
    const y = padT + plotH - bh;

    ctx.fillStyle = m.isCurrent ? '#2563eb' : '#cbd5e1';
    ctx.fillRect(x, y, barW, bh);

    ctx.fillStyle = m.isCurrent ? '#0f172a' : '#64748b';
    ctx.font = m.isCurrent ? '700 10.5px -apple-system, sans-serif' : '10px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(m.label, x + barW / 2, h - 8);
  });

  // Operating profit line
  ctx.beginPath();
  annualSeries.forEach((m, i) => {
    const cx = padL + i * slotW + slotW / 2;
    const py = padT + plotH - (Math.max(0, m.profit) / maxRev) * plotH;
    if (i === 0) ctx.moveTo(cx, py);
    else ctx.lineTo(cx, py);
  });
  ctx.strokeStyle = '#16a34a';
  ctx.lineWidth = 2;
  ctx.stroke();

  annualSeries.forEach((m, i) => {
    const cx = padL + i * slotW + slotW / 2;
    const py = padT + plotH - (Math.max(0, m.profit) / maxRev) * plotH;
    ctx.fillStyle = '#16a34a';
    ctx.beginPath();
    ctx.arc(cx, py, 3, 0, Math.PI * 2);
    ctx.fill();
  });
}

/**
 * Current Month Daily Cumulative Actual (Solid) vs Month-End Projection (Dashed) Chart
 */
export function drawMonthlyProjectionChart(canvas, dailySeries) {
  if (!canvas || !dailySeries || dailySeries.length < 2) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 500;
  const h = canvas.clientHeight || 200;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const padL = 52;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxCum = Math.max(100000, ...dailySeries.map((d) => d.cumulativeRevenue)) * 1.1;

  // Grid + Y labels
  ctx.font = '10px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 3; i++) {
    const y = padT + (plotH * i) / 3;
    const val = maxCum * (1 - i / 3);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.fillText(formatManWon(val), padL - 6, y + 3);
  }

  const getXY = (idx) => ({
    x: padL + (plotW * idx) / (dailySeries.length - 1),
    y: padT + plotH - (dailySeries[idx].cumulativeRevenue / maxCum) * plotH,
  });

  const todayIdx = dailySeries.findIndex((d) => d.isToday);

  // Actual cumulative line (1..today)
  ctx.beginPath();
  for (let i = 0; i <= Math.max(0, todayIdx); i++) {
    const { x, y } = getXY(i);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Projected cumulative line (today..EOM)
  if (todayIdx >= 0 && todayIdx < dailySeries.length - 1) {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    for (let i = todayIdx; i < dailySeries.length; i++) {
      const { x, y } = getXY(i);
      if (i === todayIdx) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Today vertical marker
    const todayPt = getXY(todayIdx);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(todayPt.x, padT);
    ctx.lineTo(todayPt.x, padT + plotH);
    ctx.stroke();

    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.arc(todayPt.x, todayPt.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // X labels
  ctx.fillStyle = '#64748b';
  ctx.font = '10px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  [0, 7, 15, 23, dailySeries.length - 1].forEach((idx) => {
    if (!dailySeries[idx]) return;
    const { x } = getXY(idx);
    ctx.fillText(dailySeries[idx].label, x, h - 8);
  });
}

/**
 * What-If Predictive Simulation 3-Line Comparison Chart
 * - Slate dashed : Current Live Baseline trend
 * - Red solid    : Scenario without AI intervention
 * - Blue solid   : Scenario with AI Autonomous Ops active
 */
export function drawSimulationCompareChart(canvas, series) {
  if (!canvas || !series || series.length < 2) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 560;
  const h = canvas.clientHeight || 200;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const padL = 54;
  const padR = 16;
  const padT = 18;
  const padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const allVals = series.flatMap((p) => [p.baseline, p.noAi, p.withAi]);
  const minVal = Math.min(0, ...allVals);
  const maxVal = Math.max(10000, ...allVals) * 1.1;
  const span = Math.max(1, maxVal - minVal);

  // Horizontal grid
  ctx.font = '10px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 3; i++) {
    const y = padT + (plotH * i) / 3;
    const val = maxVal - (span * i) / 3;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.fillText(formatManWon(val), padL - 6, y + 3);
  }

  const plotLine = (key, color, dashed = false, width = 2) => {
    ctx.save();
    if (dashed) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    series.forEach((p, i) => {
      const x = padL + (plotW * i) / (series.length - 1);
      const y = padT + plotH - ((p[key] - minVal) / span) * plotH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  };

  plotLine('baseline', '#64748b', true, 1.8);
  plotLine('noAi', '#dc2626', false, 2.0);
  plotLine('withAi', '#2563eb', false, 2.4);

  // X labels
  ctx.fillStyle = '#64748b';
  ctx.font = '10px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  series.forEach((p, i) => {
    if (i === 0 || i === series.length - 1 || i % Math.ceil(series.length / 5) === 0) {
      const x = padL + (plotW * i) / (series.length - 1);
      ctx.fillText(p.label, x, h - 8);
    }
  });
}

/**
 * Compact 30-Min Predictive Telemetry Mini Trend Sparkline
 */
export function drawMiniTrendSparkline(canvas, values, threshold = null, lineColor = '#2563eb') {
  if (!canvas || !values || values.length < 2) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 280;
  const h = canvas.clientHeight || 34;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const pad = 4;
  const all = threshold !== null ? [...values, threshold] : values;
  const minV = Math.min(...all) * 0.96;
  const maxV = Math.max(...all) * 1.04;
  const span = Math.max(0.5, maxV - minV);

  if (threshold !== null) {
    const ty = pad + (h - pad * 2) * (1 - (threshold - minV) / span);
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, ty);
    ctx.lineTo(w, ty);
    ctx.stroke();
    ctx.restore();
  }

  ctx.beginPath();
  values.forEach((v, i) => {
    const x = pad + ((w - pad * 2) * i) / (values.length - 1);
    const y = pad + (h - pad * 2) * (1 - (v - minV) / span);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Latest value dot
  const lastX = w - pad;
  const lastY = pad + (h - pad * 2) * (1 - (values[values.length - 1] - minV) / span);
  ctx.fillStyle = lineColor;
  ctx.beginPath();
  ctx.arc(lastX, lastY, 2.8, 0, Math.PI * 2);
  ctx.fill();
}
