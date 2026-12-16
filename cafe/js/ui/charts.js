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
