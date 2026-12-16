/**
 * Procedural PBR Canvas Texture Generator (Zero External Image/Model Dependencies)
 * Generates crisp, high-resolution textures for flooring, wood grain, acoustic wall slats,
 * Korean unmanned cafe menu boards, kiosk UIs, coffee machine telemetry screens, and decals.
 */

const THREE = window.THREE;

function createCanvasTex(width, height, drawFn, repeatX = 1, repeatY = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = 8;
  return tex;
}

/**
 * Store 1: Modern Light Terrazzo Tile (Office Takeout)
 */
export function createTerrazzoTexture(repX = 4, repY = 4) {
  return createCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#f1f3f5';
    ctx.fillRect(0, 0, w, h);

    // Tile grout grid (2x2 tiles per texture)
    ctx.strokeStyle = '#dde2e8';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    // Subtle terrazzo aggregate flecks
    const colors = ['#cbd5e1', '#94a3b8', '#d6c7b2', '#e2e8f0', '#64748b'];
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = colors[i % colors.length];
      ctx.globalAlpha = 0.25 + (i % 5) * 0.08;
      const x = (i * 97) % w;
      const y = (i * 151) % h;
      const rx = 2 + (i % 5);
      const ry = 1.5 + (i % 4);
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, (i % 6) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, repX, repY);
}

/**
 * Store 2: Warm Oak Wood Plank Floor (University Study Cafe)
 */
export function createOakFloorTexture(repX = 5, repY = 4) {
  return createCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#dfd0bc';
    ctx.fillRect(0, 0, w, h);

    const planks = 6;
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      const shade = ['#e3d5c3', '#dccbb5', '#e7dac8', '#d8c5ae'][i % 4];
      ctx.fillStyle = shade;
      ctx.fillRect(0, y, w, ph - 1.5);

      // Subtle wood grain lines
      ctx.strokeStyle = 'rgba(120, 90, 60, 0.10)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 8; g++) {
        ctx.beginPath();
        ctx.moveTo(0, y + (g + 0.5) * (ph / 8));
        ctx.bezierCurveTo(
          w * 0.33, y + (g + 0.2) * (ph / 8),
          w * 0.66, y + (g + 0.8) * (ph / 8),
          w, y + (g + 0.5) * (ph / 8)
        );
        ctx.stroke();
      }

      // Plank joint seam
      ctx.fillStyle = 'rgba(100, 78, 55, 0.22)';
      ctx.fillRect(0, y + ph - 1.5, w, 1.5);
      const jointX = ((i * 183) % (w - 80)) + 40;
      ctx.fillRect(jointX, y, 1.5, ph);
    }
  }, repX, repY);
}

/**
 * Store 3: Warm Matte Stone Tile (Apartment Mixed Store)
 */
export function createStoneTileTexture(repX = 3, repY = 6) {
  return createCanvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#ecebe6';
    ctx.fillRect(0, 0, w, h);

    // Subtle matte stone mottling
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(148,140,128,0.08)';
      const x = (i * 131) % w;
      const y = (i * 89) % h;
      ctx.beginPath();
      ctx.arc(x, y, 12 + (i % 24), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#d5d3cc';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
  }, repX, repY);
}

/**
 * Warm Walnut / Oak Tabletop Wood Texture
 */
export function createTableWoodTexture() {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c8a986';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(92, 62, 34, 0.16)';
    ctx.lineWidth = 1.5;
    for (let y = 4; y < h; y += 7) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.35, y + 3, w * 0.7, y - 3, w, y);
      ctx.stroke();
    }
  });
}

/**
 * Acoustic Wood Slat Accent Wall Texture
 */
export function createWoodSlatTexture(repX = 3, repY = 1) {
  return createCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2d2a26'; // Dark acoustic felt backing
    ctx.fillRect(0, 0, w, h);
    const slats = 8;
    const sw = w / slats;
    for (let i = 0; i < slats; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#c9ab88' : '#bfa07c';
      ctx.fillRect(i * sw + 4, 0, sw - 8, h);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(i * sw + 4, 0, 2, h);
    }
  }, repX, repY);
}

/**
 * Korean Unmanned Cafe Illuminated Menu Board Texture
 */
export function createMenuBoardTexture(storeCode, storeName) {
  return createCanvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 22px -apple-system, sans-serif';
    ctx.fillText(`24H UNMANNED COFFEE · ${storeCode}`, 24, 38);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 13px -apple-system, sans-serif';
    ctx.fillText(storeName, 24, 58);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, 72);
    ctx.lineTo(w - 24, 72);
    ctx.stroke();

    const items = [
      ['아이스 아메리카노', '2,000'],
      ['핫 아메리카노', '1,800'],
      ['아이스 카페라떼', '2,800'],
      ['바닐라 라떼', '3,200'],
      ['초코 · 에이드류', '3,000'],
    ];

    ctx.font = '500 17px -apple-system, sans-serif';
    items.forEach(([name, price], i) => {
      const y = 104 + i * 28;
      ctx.fillStyle = '#e2e8f0';
      ctx.textAlign = 'left';
      ctx.fillText(name, 26, y);
      ctx.fillStyle = '#38bdf8';
      ctx.textAlign = 'right';
      ctx.fillText(`${price}원`, w - 26, y);
    });
    ctx.textAlign = 'left';
  });
}

/**
 * Kiosk Touchscreen UI Texture
 */
export function createKioskScreenTexture() {
  return createCanvasTex(256, 420, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    // Header
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, 54);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 18px -apple-system, sans-serif';
    ctx.fillText('ORDER HERE', 18, 33);

    // Menu cards grid (2x3)
    const cards = [
      ['ICE 아메', '#2563eb', '2,000'],
      ['HOT 아메', '#b45309', '1,800'],
      ['카페라떼', '#78350f', '2,800'],
      ['바닐라라떼', '#d97706', '3,200'],
      ['초코라떼', '#451a03', '3,000'],
      ['레몬에이드', '#16a34a', '3,000'],
    ];
    cards.forEach(([label, color, price], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 14 + col * 118;
      const y = 68 + row * 94;
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.fillRect(x, y, 108, 84);
      ctx.strokeRect(x, y, 108, 84);

      ctx.fillStyle = color;
      ctx.fillRect(x + 36, y + 10, 36, 36);

      ctx.fillStyle = '#0f172a';
      ctx.font = '600 12px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + 54, y + 62);
      ctx.fillStyle = '#64748b';
      ctx.font = '500 11px -apple-system, sans-serif';
      ctx.fillText(price, x + 54, y + 77);
    });

    // Bottom payment bar
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(14, h - 58, w - 28, 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 15px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('카드 · 간편결제', w / 2, h - 32);
    ctx.textAlign = 'left';
  });
}

/**
 * Smart Trash Bin Front Separation Decal Texture
 */
export function createTrashFrontTexture() {
  return createCanvasTex(256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 22px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RECYCLE', w / 2, 54);

    ctx.fillStyle = '#2563eb';
    ctx.fillRect(28, 84, 90, 48);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 16px -apple-system, sans-serif';
    ctx.fillText('얼음·음료', 73, 114);

    ctx.fillStyle = '#475569';
    ctx.fillRect(138, 84, 90, 48);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('컵·일반', 183, 114);

    ctx.fillStyle = '#64748b';
    ctx.font = '500 14px -apple-system, sans-serif';
    ctx.fillText('IoT LOADCELL', w / 2, 265);
    ctx.textAlign = 'left';
  });
}

/**
 * Exterior Storefront Brand Fascia Sign
 */
export function createStorefrontSignTexture(code, name) {
  return createCanvasTex(512, 96, (ctx, w, h) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 28px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`STORE OS · ${code} ${name}`, w / 2, h / 2 - 8);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 14px -apple-system, sans-serif';
    ctx.fillText('24H UNMANNED DIGITAL TWIN CAFE', w / 2, h / 2 + 22);
  });
}

/**
 * Dynamic Coffee Machine LCD Telemetry Canvas (updated live)
 */
export function createMachineScreenCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  return { canvas, ctx, tex };
}

export function drawMachineScreen(scr, machine) {
  const { canvas, ctx, tex } = scr;
  const isFault = machine.status === 'fault';
  const isWarn = machine.status === 'warning';
  const isBusy = machine.status === 'rinsing' || machine.status === 'rebooting';

  ctx.fillStyle = isFault ? '#7f1d1d' : isWarn ? '#78350f' : isBusy ? '#1e3a8a' : '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = isFault ? '#fca5a5' : isWarn ? '#fde68a' : '#38bdf8';
  ctx.font = '700 18px -apple-system, sans-serif';
  ctx.fillText(machine.status.toUpperCase(), 14, 28);

  ctx.fillStyle = '#ffffff';
  ctx.font = '600 16px -apple-system, sans-serif';
  ctx.fillText(`${machine.boilerTempC.toFixed(1)} °C`, 14, 62);
  ctx.fillText(`${machine.brewPressureBar.toFixed(1)} bar`, 14, 90);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 14px -apple-system, sans-serif';
  ctx.fillText(`Shot ${machine.shotTimeSec.toFixed(1)}s`, 14, 120);

  tex.needsUpdate = true;
}
