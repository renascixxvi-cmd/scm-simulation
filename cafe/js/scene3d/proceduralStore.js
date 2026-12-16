/**
 * High-Detail Procedural 3D Store Digital Twin Builder
 * Zero external 3D assets — 100% procedural architectural geometry + Canvas PBR textures.
 */

import {
  createTerrazzoTexture,
  createOakFloorTexture,
  createStoneTileTexture,
  createTableWoodTexture,
  createWoodSlatTexture,
  createMenuBoardTexture,
  createKioskScreenTexture,
  createTrashFrontTexture,
  createStorefrontSignTexture,
  createMachineScreenCanvas,
  drawMachineScreen,
} from './textures.js';

const THREE = window.THREE;

// Shared cached textures for performance
let sharedTableWoodTex = null;
let sharedWoodSlatTex = null;
let sharedKioskTex = null;
let sharedTrashTex = null;

function getSharedTextures() {
  if (!sharedTableWoodTex) {
    sharedTableWoodTex = createTableWoodTexture();
    sharedWoodSlatTex = createWoodSlatTexture(4, 1);
    sharedKioskTex = createKioskScreenTexture();
    sharedTrashTex = createTrashFrontTexture();
  }
  return {
    tableWood: sharedTableWoodTex,
    woodSlat: sharedWoodSlatTex,
    kiosk: sharedKioskTex,
    trash: sharedTrashTex,
  };
}

function makeGaugeSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 280;
  canvas.height = 104;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.9, 0.72, 1);
  sprite.visible = false;
  return { sprite, canvas, ctx, tex };
}

export function drawGaugeCanvas(gaugeObj, title, pct, statusColor, subtitle = '') {
  const { canvas, ctx, tex } = gaugeObj;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Subtle drop shadow + crisp glass card
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.strokeStyle = statusColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 22px -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(title, 20, 34);

  ctx.fillStyle = statusColor;
  ctx.font = '700 22px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(subtitle || `${Math.round(pct)}%`, canvas.width - 20, 34);

  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.roundRect(20, 56, canvas.width - 40, 22, 6);
  ctx.fill();

  const clamped = Math.max(0, Math.min(100, pct));
  ctx.fillStyle = statusColor;
  ctx.beginPath();
  ctx.roundRect(20, 56, Math.max(8, ((canvas.width - 40) * clamped) / 100), 22, 6);
  ctx.fill();

  tex.needsUpdate = true;
}

/**
 * Floating Store-Level Live Telemetry HUD Billboard above each store
 */
function makeStoreHudSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 520;
  canvas.height = 136;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.6, 1.2, 1);
  return { sprite, canvas, ctx, tex };
}

export function drawStoreHudBillboard(hud, store, healthColor, healthLabel) {
  const { canvas, ctx, tex } = hud;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Clean white card with status-colored border
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.strokeStyle = healthColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(6, 6, w - 12, h - 12, 14);
  ctx.fill();
  ctx.stroke();

  // Line 1: Status dot + Store Name (left) | Health Status (right)
  ctx.fillStyle = healthColor;
  ctx.beginPath();
  ctx.arc(30, 34, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 22px -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${store.code} ${store.name}`, 48, 42);

  ctx.fillStyle = healthColor;
  ctx.font = '700 18px -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(healthLabel, w - 22, 41);

  // Divider line
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(20, 56);
  ctx.lineTo(w - 20, 56);
  ctx.stroke();

  // Line 2: Live Revenue & Profit (left) | Occupancy & Unpaid Count (right)
  const revMan = (store.finance.grossRevenue / 10000).toFixed(1);
  const profSign = store.finance.operatingProfit >= 0 ? '+' : '-';
  const profMan = (Math.abs(store.finance.operatingProfit) / 10000).toFixed(1);
  const occ = store.customers.length;
  const unpaid = store.spatial.unpaidLongStayCount;

  ctx.fillStyle = '#0f172a';
  ctx.font = '600 19px -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`매출 ${revMan}만 (${profSign}${profMan}만)`, 22, 84);

  ctx.fillStyle = unpaid > 0 ? '#dc2626' : '#334155';
  ctx.textAlign = 'right';
  ctx.fillText(unpaid > 0 ? `재실 ${occ}명 · 미결제 ${unpaid}` : `재실 ${occ}명`, w - 22, 84);

  // Line 3: Climate & Power Telemetry (dedicated clean row, zero overlap)
  ctx.fillStyle = store.env.co2Ppm >= 1050 ? '#dc2626' : '#64748b';
  ctx.font = '600 17px -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `실내 ${store.env.tempC.toFixed(1)}°C  ·  CO₂ ${Math.round(store.env.co2Ppm)}ppm  ·  전력 ${store.power.currentKw.toFixed(1)}kW`,
    22,
    114
  );

  tex.needsUpdate = true;
}

/**
 * Floating 3D AI Action Toast Sprite (appears briefly when AI autonomously acts in a store)
 */
function makeAiToastSprite() {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, opacity: 0 });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.2, 0.64, 1);
  sprite.visible = false;
  return { sprite, canvas, ctx, tex, lastText: '' };
}

export function drawAiToast(toast, text) {
  if (toast.lastText === text) return;
  toast.lastText = text;
  const { canvas, ctx, tex } = toast;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#60a5fa';
  ctx.font = '700 18px -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('AI AUTO', 20, 42);

  ctx.fillStyle = '#ffffff';
  ctx.font = '600 18px -apple-system, sans-serif';
  const clipped = text.length > 26 ? `${text.slice(0, 26)}...` : text;
  ctx.fillText(clipped, 108, 42);

  tex.needsUpdate = true;
}

/**
 * Create a smooth 2D canvas heatmap plane for Thermal/CO2 or Motion Density
 */
function createDynamicHeatmapOverlay(width, depth, yPos) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.16, depth - 0.16), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = yPos;
  mesh.visible = false;
  return { mesh, canvas, ctx, tex };
}

export function drawThermalHeatmap(overlay, storeConfig, env, hvac, customers) {
  const { canvas, ctx, tex } = overlay;
  const w = canvas.width;
  const h = canvas.height;
  const { width, depth } = storeConfig.dimensions;

  const heatNorm = Math.max(0, Math.min(1, (env.tempC - 20.5) / 10));
  const co2Norm = Math.max(0, Math.min(1, (env.co2Ppm - 450) / 1000));
  const baseStress = Math.max(heatNorm, co2Norm);

  // Base ambient fill
  const baseColor = baseStress > 0.65
    ? 'rgba(220, 38, 38, 0.28)'
    : baseStress > 0.35
      ? 'rgba(217, 119, 6, 0.24)'
      : 'rgba(37, 99, 235, 0.20)';
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  const toPx = (mx, mz) => ({
    x: ((mx + width / 2) / width) * w,
    y: ((mz + depth / 2) / depth) * h,
  });

  // Cool/Warm plume directly beneath HVAC
  if (hvac.mode !== 'off') {
    const hp = toPx(storeConfig.layout.hvac.x, storeConfig.layout.hvac.z);
    const grad = ctx.createRadialGradient(hp.x, hp.y, 4, hp.x, hp.y, 46);
    if (hvac.mode === 'heat') {
      grad.addColorStop(0, 'rgba(245, 158, 11, 0.65)');
      grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    } else {
      grad.addColorStop(0, 'rgba(37, 99, 235, 0.65)');
      grad.addColorStop(1, 'rgba(37, 99, 235, 0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // Heat/CO2 blooms around customers
  customers.forEach((c) => {
    const cp = toPx(c.x, c.z);
    const grad = ctx.createRadialGradient(cp.x, cp.y, 2, cp.x, cp.y, 24);
    grad.addColorStop(0, baseStress > 0.45 ? 'rgba(220, 38, 38, 0.52)' : 'rgba(217, 119, 6, 0.42)');
    grad.addColorStop(1, 'rgba(217, 119, 6, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  });

  // Machine thermal signature
  storeConfig.layout.machines.forEach((m) => {
    const mp = toPx(m.x, m.z);
    const grad = ctx.createRadialGradient(mp.x, mp.y, 2, mp.x, mp.y, 20);
    grad.addColorStop(0, 'rgba(234, 88, 12, 0.48)');
    grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  });

  // 24h Vending Machine rear compressor thermal signature
  if (storeConfig.layout.vending) {
    const vp = toPx(storeConfig.layout.vending.x, storeConfig.layout.vending.z);
    const grad = ctx.createRadialGradient(vp.x, vp.y, 2, vp.x, vp.y, 22);
    grad.addColorStop(0, 'rgba(234, 88, 12, 0.52)');
    grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  tex.needsUpdate = true;
}

export function drawMotionHeatmap(overlay, motionGrid, cols, rows) {
  const { canvas, ctx, tex } = overlay;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  let maxVal = 1;
  for (let i = 0; i < motionGrid.length; i++) {
    if (motionGrid[i] > maxVal) maxVal = motionGrid[i];
  }

  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const norm = motionGrid[r * cols + c] / maxVal;
      if (norm < 0.06) continue;
      const cx = (c + 0.5) * cellW;
      const cy = (r + 0.5) * cellH;
      const radius = Math.max(cellW, cellH) * 1.15;
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, radius);
      if (norm > 0.68) {
        grad.addColorStop(0, `rgba(220, 38, 38, ${0.35 + norm * 0.45})`);
        grad.addColorStop(1, 'rgba(220, 38, 38, 0)');
      } else if (norm > 0.35) {
        grad.addColorStop(0, `rgba(217, 119, 6, ${0.28 + norm * 0.4})`);
        grad.addColorStop(1, 'rgba(217, 119, 6, 0)');
      } else {
        grad.addColorStop(0, `rgba(37, 99, 235, ${0.22 + norm * 0.35})`);
        grad.addColorStop(1, 'rgba(37, 99, 235, 0)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  }
  tex.needsUpdate = true;
}

/**
 * Helper: Build procedural indoor potted plant for authentic cafe feel
 */
function createPottedPlant(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);

  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.17, 0.38, 14),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 })
  );
  pot.position.y = 0.19;
  pot.castShadow = true;
  g.add(pot);

  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.19, 0.04, 12),
    new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.95 })
  );
  soil.position.y = 0.37;
  g.add(soil);

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.8 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6f44, roughness: 0.55 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.72, 8), stemMat);
  trunk.position.y = 0.72;
  g.add(trunk);

  const leafCoords = [
    [0, 1.15, 0, 0.24],
    [0.16, 0.98, 0.12, 0.19],
    [-0.17, 0.95, 0.08, 0.18],
    [0.06, 0.88, -0.17, 0.17],
    [-0.12, 1.06, -0.14, 0.18],
  ];
  leafCoords.forEach(([lx, ly, lz, r]) => {
    const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), leafMat);
    leaf.position.set(lx, ly, lz);
    leaf.scale.set(1.1, 0.72, 1.0);
    leaf.castShadow = true;
    g.add(leaf);
  });

  return g;
}

export function buildProceduralStore(storeConfig) {
  const group = new THREE.Group();
  group.position.set(storeConfig.overviewOffset.x, 0, storeConfig.overviewOffset.z);

  const { width, depth, height } = storeConfig.dimensions;
  const layout = storeConfig.layout;
  const shared = getSharedTextures();
  const clickables = [];

  const tagClickable = (mesh, kind, id, label) => {
    mesh.userData = { storeId: storeConfig.id, kind, id, label };
    clickables.push(mesh);
    return mesh;
  };

  // --- 1. Architectural Slab, Exterior Sidewalk & Distinct Store Flooring ---
  const slabMesh = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.5, 0.18, depth + 0.5),
    new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.85 })
  );
  slabMesh.position.y = -0.09;
  slabMesh.receiveShadow = true;
  group.add(slabMesh);

  // Exterior concrete sidewalk apron in front of glass storefront (+Z)
  const sidewalk = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.5, 0.12, 1.35),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.92 })
  );
  sidewalk.position.set(0, -0.12, depth / 2 + 0.92);
  sidewalk.receiveShadow = true;
  group.add(sidewalk);

  const floorTex = storeConfig.id === 'store-1'
    ? createTerrazzoTexture(Math.round(width / 1.5), Math.round(depth / 1.5))
    : storeConfig.id === 'store-2'
      ? createOakFloorTexture(Math.round(width / 1.8), Math.round(depth / 1.8))
      : createStoneTileTexture(Math.round(width / 1.6), Math.round(depth / 1.6));

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: storeConfig.id === 'store-2' ? 0.65 : 0.48,
    metalness: 0.04,
  });
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = 0.004;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Entrance floor mat inside door
  const welcomeMat = new THREE.Mesh(
    new THREE.BoxGeometry(layout.door.width * 0.95, 0.015, 0.72),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.95 })
  );
  welcomeMat.position.set(layout.door.x, 0.01, depth / 2 - 0.52);
  welcomeMat.receiveShadow = true;
  group.add(welcomeMat);

  // --- 2. Architectural Cutaway Walls, Baseboards, Wood-Slat Accent & Storefront ---
  const wallH = height * 0.78;
  const wallT = 0.16;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xfafaf9, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.25 });
  const aluFrameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.55 });

  // Back wall (-Z) + baseboard + top coping
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(width, wallH, wallT), wallMat);
  backWall.position.set(0, wallH / 2, -depth / 2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  group.add(backWall);

  const backBaseboard = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, wallT + 0.03), trimMat);
  backBaseboard.position.set(0, 0.06, -depth / 2);
  group.add(backBaseboard);

  // Left wall (-X) + wood-slat accent panel behind service counter
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, depth), wallMat);
  leftWall.position.set(-width / 2, wallH / 2, 0);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  group.add(leftWall);

  const slatPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, wallH * 0.85, layout.counter.d + 0.6),
    new THREE.MeshStandardMaterial({ map: shared.woodSlat, roughness: 0.65 })
  );
  slatPanel.position.set(-width / 2 + wallT / 2 + 0.025, wallH * 0.45, layout.counter.z);
  group.add(slatPanel);

  // Illuminated Korean Menu Board mounted above counter on Left Wall
  const menuTex = createMenuBoardTexture(storeConfig.code, storeConfig.name);
  const menuBoard = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.88, 1.85),
    new THREE.MeshStandardMaterial({
      map: menuTex,
      emissive: 0xffffff,
      emissiveMap: menuTex,
      emissiveIntensity: 0.28,
      roughness: 0.3,
    })
  );
  menuBoard.position.set(-width / 2 + wallT / 2 + 0.07, wallH * 0.72, layout.counter.z);
  group.add(menuBoard);

  // Right wall (+X): Glass panoramic window for Store 2, low architectural half-wall for others
  if (storeConfig.id === 'store-2') {
    const lowSill = new THREE.Mesh(new THREE.BoxGeometry(wallT, 0.45, depth), wallMat);
    lowSill.position.set(width / 2, 0.225, 0);
    group.add(lowSill);
    const sideGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, wallH * 0.62, depth - 0.2),
      new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.22, roughness: 0.08, metalness: 0.1 })
    );
    sideGlass.position.set(width / 2, 0.45 + (wallH * 0.62) / 2, 0);
    group.add(sideGlass);
    // Window mullions
    for (let z = -depth / 2 + 1.5; z < depth / 2; z += 1.9) {
      const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, wallH * 0.64, 0.06), aluFrameMat);
      mullion.position.set(width / 2, 0.45 + (wallH * 0.62) / 2, z);
      group.add(mullion);
    }
  } else {
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH * 0.52, depth), wallMat);
    rightWall.position.set(width / 2, (wallH * 0.52) / 2, 0);
    rightWall.receiveShadow = true;
    group.add(rightWall);
  }

  // Front Glass Storefront (+Z) with aluminum mullions & automatic sliding door
  const glassH = wallH * 0.78;
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.26,
    roughness: 0.08,
    metalness: 0.12,
  });
  const doorLeftEdge = layout.door.x - layout.door.width / 2;
  const doorRightEdge = layout.door.x + layout.door.width / 2;
  const leftFrontW = doorLeftEdge - (-width / 2);
  const rightFrontW = (width / 2) - doorRightEdge;

  if (leftFrontW > 0.1) {
    const fgL = new THREE.Mesh(new THREE.BoxGeometry(leftFrontW, glassH, 0.06), glassMat);
    fgL.position.set(-width / 2 + leftFrontW / 2, glassH / 2, depth / 2);
    group.add(fgL);
  }
  if (rightFrontW > 0.1) {
    const fgR = new THREE.Mesh(new THREE.BoxGeometry(rightFrontW, glassH, 0.06), glassMat);
    fgR.position.set(doorRightEdge + rightFrontW / 2, glassH / 2, depth / 2);
    group.add(fgR);
  }

  // Front aluminum transom header beam & corner posts
  const frontHeader = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 0.18, 0.14), aluFrameMat);
  frontHeader.position.set(0, glassH + 0.09, depth / 2);
  group.add(frontHeader);

  [-width / 2, doorLeftEdge, doorRightEdge, width / 2].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, glassH + 0.12, 0.10), aluFrameMat);
    post.position.set(px, (glassH + 0.12) / 2, depth / 2);
    group.add(post);
  });

  // Illuminated Storefront Fascia Sign on top of back wall (clearly readable in isometric & overview)
  const signTex = createStorefrontSignTexture(storeConfig.code, storeConfig.name);
  const fasciaSign = new THREE.Mesh(
    new THREE.BoxGeometry(Math.min(width - 0.3, 4.6), 0.62, 0.12),
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.22,
      roughness: 0.35,
    })
  );
  fasciaSign.position.set(0, wallH + 0.34, -depth / 2);
  group.add(fasciaSign);

  // Floating Live Store Telemetry HUD Billboard directly above fascia sign
  const storeHud = makeStoreHudSprite();
  storeHud.sprite.position.set(0, wallH + 1.38, -depth / 2);
  group.add(storeHud.sprite);

  // Floating 3D AI Action Toast (rises when AI Level 1 acts in this store)
  const aiToast = makeAiToastSprite();
  aiToast.sprite.position.set(0, wallH + 2.25, 0);
  group.add(aiToast.sprite);

  // Automatic Sliding Glass Door + Handle + Status LED Bar
  const doorGroup = new THREE.Group();
  doorGroup.position.set(layout.door.x, 0, depth / 2);
  const doorGlass = new THREE.Mesh(
    new THREE.BoxGeometry(layout.door.width * 0.94, glassH - 0.04, 0.06),
    new THREE.MeshPhysicalMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.38, roughness: 0.1 })
  );
  doorGlass.position.y = (glassH - 0.04) / 2;
  tagClickable(doorGlass, 'door', `door-${storeConfig.id}`, `${storeConfig.code} 자동 출입문`);
  doorGroup.add(doorGlass);

  const doorHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.55, 8), aluFrameMat);
  doorHandle.position.set(-layout.door.width * 0.36, 1.0, 0.06);
  doorGroup.add(doorHandle);
  group.add(doorGroup);

  const doorStatusLed = new THREE.Mesh(
    new THREE.BoxGeometry(layout.door.width * 0.7, 0.045, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x16a34a })
  );
  doorStatusLed.position.set(layout.door.x, glassH + 0.02, depth / 2 + 0.06);
  group.add(doorStatusLed);

  // --- 3. Architectural Ceiling Beams, Track Spotlights & Edge Vision/LiDAR Sensor Dome ---
  const ceilingY = wallH + 0.06;
  const beamPositions = [-depth * 0.22, depth * 0.18];
  const lampBulbs = [];

  beamPositions.forEach((bz) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(width - 0.4, 0.05, 0.06), aluFrameMat);
    rail.position.set(0, ceilingY, bz);
    group.add(rail);

    const lampCount = storeConfig.id === 'store-2' ? 4 : 3;
    for (let i = 0; i < lampCount; i++) {
      const lx = -width * 0.35 + (i / Math.max(1, lampCount - 1)) * (width * 0.7);
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.14, 10), aluFrameMat);
      housing.position.set(lx, ceilingY - 0.09, bz);
      group.add(housing);

      const bulb = new THREE.Mesh(
        new THREE.CircleGeometry(0.055, 10),
        new THREE.MeshBasicMaterial({ color: 0xfff7ed })
      );
      bulb.rotation.x = Math.PI / 2;
      bulb.position.set(lx, ceilingY - 0.162, bz);
      group.add(bulb);
      lampBulbs.push(bulb);
    }
  });

  // Ceiling Edge Vision/LiDAR Sensor Dome (iconic Digital Twin hardware!)
  const sensorGroup = new THREE.Group();
  sensorGroup.position.set(0, ceilingY - 0.05, 0.25);
  const sensorBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.06, 16), aluFrameMat);
  sensorGroup.add(sensorBase);
  const sensorLens = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 14, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.8 })
  );
  sensorLens.position.y = -0.02;
  sensorGroup.add(sensorLens);
  const sensorRing = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.19, 24),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
  );
  sensorRing.rotation.x = Math.PI / 2;
  sensorRing.position.y = -0.032;
  sensorGroup.add(sensorRing);
  group.add(sensorGroup);

  // --- 4. Service Counter + Condiment Self-Bar ---
  const counterBody = new THREE.Mesh(
    new THREE.BoxGeometry(layout.counter.w, 0.88, layout.counter.d),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55 })
  );
  counterBody.position.set(layout.counter.x, 0.44, layout.counter.z);
  counterBody.castShadow = true;
  counterBody.receiveShadow = true;
  group.add(counterBody);

  // Recessed counter toe-kick
  const toeKick = new THREE.Mesh(
    new THREE.BoxGeometry(layout.counter.w + 0.02, 0.10, layout.counter.d + 0.02),
    trimMat
  );
  toeKick.position.set(layout.counter.x, 0.05, layout.counter.z);
  group.add(toeKick);

  // Quartz marble-white countertop
  const counterTop = new THREE.Mesh(
    new THREE.BoxGeometry(layout.counter.w + 0.08, 0.06, layout.counter.d + 0.08),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.05 })
  );
  counterTop.position.set(layout.counter.x, 0.91, layout.counter.z);
  counterTop.receiveShadow = true;
  group.add(counterTop);

  // Condiment Self-Bar (Syrup bottles + straw/lid caddy) at front end of counter
  const condZ = layout.counter.z + layout.counter.d / 2 - 0.35;
  const condX = layout.counter.x + 0.25;
  const caddy = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.14, 0.32),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
  );
  caddy.position.set(condX, 1.01, condZ);
  group.add(caddy);

  const syrupColors = [0xd97706, 0x92400e, 0x78350f];
  syrupColors.forEach((col, idx) => {
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.04, 0.22, 10),
      new THREE.MeshPhysicalMaterial({ color: col, transparent: true, opacity: 0.82, roughness: 0.15 })
    );
    bottle.position.set(condX - 0.32, 1.05, condZ - 0.12 + idx * 0.12);
    group.add(bottle);
  });

  // --- 5. Commercial Unmanned Espresso Machines (Multi-part + Dynamic Bean Hoppers & LCD) ---
  const machineRefs = {};
  const brushedSteelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.72 });
  const matteDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.28 });

  layout.machines.forEach((m) => {
    const mGroup = new THREE.Group();
    mGroup.position.set(m.x, 0.94, m.z);

    // Main chassis
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.74, 0.56), matteDarkMat.clone());
    body.position.y = 0.37;
    body.castShadow = true;
    tagClickable(body, 'machine', m.id, `${storeConfig.code} ${m.label}`);
    mGroup.add(body);

    // Brushed steel front fascia & drip tray
    const dripTray = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.52), brushedSteelMat);
    dripTray.position.set(0.36, 0.03, 0);
    mGroup.add(dripTray);

    const brewBay = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.26, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
    );
    brewBay.position.set(0.28, 0.21, 0);
    mGroup.add(brewBay);

    // Dual chrome espresso spouts
    [-0.04, 0.04].forEach((sz) => {
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.08, 8), brushedSteelMat);
      spout.position.set(0.33, 0.30, sz);
      mGroup.add(spout);
    });

    // Dual transparent coffee bean hoppers on top (bean level scales dynamically!)
    const hopperShellMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
    });
    const beanMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.85 });
    const beanMeshes = [];

    [-0.14, 0.14].forEach((hz) => {
      const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.075, 0.28, 12), hopperShellMat);
      hopper.position.set(-0.04, 0.88, hz);
      mGroup.add(hopper);

      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.025, 12), matteDarkMat);
      lid.position.set(-0.04, 1.03, hz);
      mGroup.add(lid);

      const beans = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.068, 0.22, 12), beanMat);
      beans.position.set(-0.04, 0.85, hz);
      mGroup.add(beans);
      beanMeshes.push(beans);
    });

    // Live Dynamic Telemetry LCD Screen
    const lcd = createMachineScreenCanvas();
    const screenMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, 0.21),
      new THREE.MeshBasicMaterial({ map: lcd.tex })
    );
    screenMesh.position.set(0.314, 0.54, 0);
    screenMesh.rotation.y = Math.PI / 2;
    mGroup.add(screenMesh);

    // Top status LED bar
    const statusLed = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.05, 0.52),
      new THREE.MeshBasicMaterial({ color: 0x16a34a })
    );
    statusLed.position.set(0.30, 0.72, 0);
    mGroup.add(statusLed);

    // Brewing espresso stream (visible only while busy)
    const brewStream = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.18, 6),
      new THREE.MeshBasicMaterial({ color: 0x92400e })
    );
    brewStream.position.set(0.33, 0.17, 0);
    brewStream.visible = false;
    mGroup.add(brewStream);

    // Subtle animated countertop brew activity halo
    const brewRing = new THREE.Mesh(
      new THREE.RingGeometry(0.36, 0.42, 24),
      new THREE.MeshBasicMaterial({ color: 0x2563eb, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
    );
    brewRing.rotation.x = -Math.PI / 2;
    brewRing.position.set(0.05, 0.015, 0);
    brewRing.visible = false;
    mGroup.add(brewRing);

    // Floating 3D Gauge + Callout Leader Line
    const gauge = makeGaugeSprite();
    gauge.sprite.position.set(0, 1.56, 0);
    mGroup.add(gauge.sprite);

    const leaderLine = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.006, 0.36, 6),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
    );
    leaderLine.position.set(0, 1.18, 0);
    leaderLine.visible = false;
    mGroup.add(leaderLine);

    group.add(mGroup);
    machineRefs[m.id] = { group: mGroup, body, statusLed, lcd, beanMeshes, brewStream, brewRing, gauge, leaderLine };
  });

  // --- 6. Commercial Ice & Cup Dispenser ---
  const iceGroup = new THREE.Group();
  iceGroup.position.set(layout.iceMaker.x, 0.94, layout.iceMaker.z);

  const iceBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.72, 0.54), brushedSteelMat);
  iceBody.position.y = 0.36;
  iceBody.castShadow = true;
  tagClickable(iceBody, 'iceMaker', layout.iceMaker.id, `${storeConfig.code} 제빙기`);
  iceGroup.add(iceBody);

  const iceBay = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.28, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
  );
  iceBay.position.set(0.24, 0.24, 0);
  iceGroup.add(iceBay);

  const iceLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.06, 0.46),
    new THREE.MeshBasicMaterial({ color: 0x2563eb })
  );
  iceLed.position.set(0.27, 0.67, 0);
  iceGroup.add(iceLed);

  const iceGauge = makeGaugeSprite();
  iceGauge.sprite.position.set(0, 1.42, 0);
  iceGroup.add(iceGauge.sprite);
  group.add(iceGroup);

  // --- 7. Unmanned Kiosk Stand (Angled Display + Card Terminal + NFC LED) ---
  const kioskGroup = new THREE.Group();
  kioskGroup.position.set(layout.kiosk.x, 0, layout.kiosk.z);

  const kioskBase = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.48), aluFrameMat);
  kioskBase.position.y = 0.03;
  kioskGroup.add(kioskBase);

  const kioskStand = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.48, 0.44), matteDarkMat);
  kioskStand.position.y = 0.76;
  kioskStand.castShadow = true;
  tagClickable(kioskStand, 'kiosk', `kiosk-${storeConfig.id}`, `${storeConfig.code} 무인 키오스크`);
  kioskGroup.add(kioskStand);

  const kioskScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.36, 0.60),
    new THREE.MeshBasicMaterial({ map: shared.kiosk })
  );
  kioskScreen.position.set(0.184, 1.12, 0);
  kioskScreen.rotation.y = Math.PI / 2;
  kioskGroup.add(kioskScreen);

  // Card reader module + green NFC ready LED
  const cardReader = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.14), brushedSteelMat);
  cardReader.position.set(0.22, 0.72, 0.08);
  kioskGroup.add(cardReader);

  const nfcLed = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.08), new THREE.MeshBasicMaterial({ color: 0x16a34a }));
  nfcLed.position.set(0.285, 0.76, 0.08);
  kioskGroup.add(nfcLed);
  group.add(kioskGroup);

  // Kiosk Queue Congestion Floor Zone (color shifts: slate -> amber -> pulsing red at 4+ waiting)
  const queueZoneMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const queueZoneMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.05), queueZoneMat);
  queueZoneMesh.rotation.x = -Math.PI / 2;
  queueZoneMesh.position.set(layout.queueAnchor.x + 0.35, 0.018, layout.queueAnchor.z);
  group.add(queueZoneMesh);

  // --- 8. Smart IoT Trash & Ice-Dump Station ---
  const trashGroup = new THREE.Group();
  trashGroup.position.set(layout.trash.x, 0, layout.trash.z);

  const trashBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.90, 0.56),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 })
  );
  trashBody.position.y = 0.45;
  trashBody.castShadow = true;
  tagClickable(trashBody, 'trash', layout.trash.id, `${storeConfig.code} 스마트 쓰레기통`);
  trashGroup.add(trashBody);

  const trashFront = new THREE.Mesh(
    new THREE.PlaneGeometry(0.50, 0.66),
    new THREE.MeshBasicMaterial({ map: shared.trash })
  );
  trashFront.position.set(-0.312, 0.44, 0);
  trashFront.rotation.y = -Math.PI / 2;
  trashGroup.add(trashFront);

  // Stainless cup-drop ring on top
  const dropHole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 0.03, 16),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
  );
  dropHole.position.set(0, 0.905, 0.11);
  trashGroup.add(dropHole);

  const iceDrain = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.16), brushedSteelMat);
  iceDrain.position.set(0, 0.905, -0.14);
  trashGroup.add(iceDrain);

  const trashRing = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.055, 0.58),
    new THREE.MeshBasicMaterial({ color: 0x16a34a })
  );
  trashRing.position.y = 0.89;
  trashGroup.add(trashRing);

  // Physical 3D Vertical Fill-Level Indicator Bar on Smart Trash Bin (always visible even in Default view)
  const trashFillTrack = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.68, 0.08),
    new THREE.MeshBasicMaterial({ color: 0xcbd5e1 })
  );
  trashFillTrack.position.set(-0.31, 0.44, 0.24);
  trashGroup.add(trashFillTrack);

  const trashFillBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.66, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x16a34a })
  );
  trashFillBar.position.set(-0.315, 0.44, 0.24);
  trashGroup.add(trashFillBar);

  const trashGauge = makeGaugeSprite();
  trashGauge.sprite.position.set(0, 1.52, 0);
  trashGroup.add(trashGauge.sprite);
  group.add(trashGroup);

  // --- 8B. Refrigerated Multi-Vending Machine (6 Live Slots + Glass Front + Pickup Chute + Terminal) ---
  const vmCfg = layout.vending;
  const vmGroup = new THREE.Group();
  vmGroup.position.set(vmCfg.x, 0, vmCfg.z);
  vmGroup.rotation.y = vmCfg.rotY || 0;

  // Main insulated cabinet
  const vmBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.98, 1.86, 0.70),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.25 })
  );
  vmBody.position.y = 0.93;
  vmBody.castShadow = true;
  vmBody.receiveShadow = true;
  tagClickable(vmBody, 'vending', vmCfg.id, `${storeConfig.code} 멀티 자판기`);
  vmGroup.add(vmBody);

  // Illuminated chilled interior showcase backing
  const vmInterior = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 1.02, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe0f2fe, emissiveIntensity: 0.35, roughness: 0.4 })
  );
  vmInterior.position.set(-0.10, 1.18, 0.30);
  vmGroup.add(vmInterior);

  // 2 Shelves x 3 Columns = 6 Live Product Slots (each with 3 visual item blocks)
  const vmSlotMeshes = [];
  const shelfYs = [1.38, 0.94];
  const colXs = [-0.30, -0.10, 0.10];

  shelfYs.forEach((sy) => {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.025, 0.22), brushedSteelMat);
    shelf.position.set(-0.10, sy - 0.11, 0.28);
    vmGroup.add(shelf);

    colXs.forEach((cx) => {
      const items = [];
      for (let k = 0; k < 3; k++) {
        const itemMesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.13, 0.17, 0.08),
          new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.35 })
        );
        itemMesh.position.set(cx, sy - 0.01, 0.33 - k * 0.055);
        vmGroup.add(itemMesh);
        items.push(itemMesh);
      }
      vmSlotMeshes.push(items);
    });
  });

  // Tempered front glass pane
  const vmGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 1.04),
    new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.24, roughness: 0.08 })
  );
  vmGlass.position.set(-0.10, 1.18, 0.356);
  tagClickable(vmGlass, 'vending', vmCfg.id, `${storeConfig.code} 멀티 자판기`);
  vmGroup.add(vmGlass);

  // Bottom pickup dispense chute + dispense flash LED
  const vmChute = new THREE.Mesh(
    new THREE.BoxGeometry(0.66, 0.26, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
  );
  vmChute.position.set(-0.10, 0.36, 0.33);
  vmGroup.add(vmChute);

  const vmDispenseLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.035, 0.04),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  vmDispenseLed.position.set(-0.10, 0.50, 0.355);
  vmDispenseLed.visible = false;
  vmGroup.add(vmDispenseLed);

  // Right-side payment terminal + status LED
  const vmTerminal = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.32, 0.06), brushedSteelMat);
  vmTerminal.position.set(0.35, 1.08, 0.355);
  vmGroup.add(vmTerminal);

  const vmPayLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.04, 0.02),
    new THREE.MeshBasicMaterial({ color: 0x16a34a })
  );
  vmPayLed.position.set(0.35, 1.21, 0.388);
  vmGroup.add(vmPayLed);

  // Top Status LED Bar (Green / Amber / Red)
  const vmStatusLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.94, 0.055, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x16a34a })
  );
  vmStatusLed.position.set(0, 1.82, 0.34);
  vmGroup.add(vmStatusLed);

  // Floating 3D Billboard Gauge + Leader Line
  const vmGauge = makeGaugeSprite();
  vmGauge.sprite.position.set(0, 2.52, 0);
  vmGroup.add(vmGauge.sprite);

  const vmLeader = new THREE.Mesh(
    new THREE.CylinderGeometry(0.006, 0.006, 0.38, 6),
    new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
  );
  vmLeader.position.set(0, 2.06, 0);
  vmLeader.visible = false;
  vmGroup.add(vmLeader);

  group.add(vmGroup);

  // --- 9. 4-Way Ceiling Cassette HVAC + Curved Airflow Particles ---
  const hvacGroup = new THREE.Group();
  hvacGroup.position.set(layout.hvac.x, ceilingY + 0.04, layout.hvac.z);

  const hvacHousing = new THREE.Mesh(
    new THREE.BoxGeometry(1.12, 0.14, 1.12),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
  );
  tagClickable(hvacHousing, 'hvac', layout.hvac.id, `${storeConfig.code} 천장형 냉난방기`);
  hvacGroup.add(hvacHousing);

  const hvacIntake = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.16, 0.62),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 })
  );
  hvacGroup.add(hvacIntake);

  const hvacVents = new THREE.Mesh(
    new THREE.BoxGeometry(0.92, 0.155, 0.92),
    new THREE.MeshBasicMaterial({ color: 0x2563eb, wireframe: true })
  );
  hvacGroup.add(hvacVents);

  // 4-way directional airflow particle stream
  const particleCount = 64;
  const pPositions = new Float32Array(particleCount * 3);
  const pSeeds = [];
  for (let i = 0; i < particleCount; i++) {
    const dirIdx = i % 4;
    const baseAngle = dirIdx * (Math.PI / 2) + (Math.random() - 0.5) * 0.45;
    pSeeds.push({ angle: baseAngle, phase: Math.random() });
    pPositions[i * 3] = Math.cos(baseAngle) * 0.4;
    pPositions[i * 3 + 1] = -0.1;
    pPositions[i * 3 + 2] = Math.sin(baseAngle) * 0.4;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  const pMat = new THREE.PointsMaterial({ color: 0x3b82f6, size: 0.13, transparent: true, opacity: 0.72 });
  const airflowPoints = new THREE.Points(pGeo, pMat);
  hvacGroup.add(airflowPoints);
  group.add(hvacGroup);

  // --- 10. TTS Speaker Acoustic Wave Ring ---
  const ttsRing = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.46, 36),
    new THREE.MeshBasicMaterial({ color: 0x2563eb, side: THREE.DoubleSide, transparent: true, opacity: 0 })
  );
  ttsRing.rotation.x = -Math.PI / 2;
  ttsRing.position.set(0, 0.06, 0);
  group.add(ttsRing);

  // --- 11. Detailed Café Tables, Study Props & Ergonomic Chairs ---
  const woodMat = new THREE.MeshStandardMaterial({ map: shared.tableWood, roughness: 0.48 });
  const chairCushionMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72 });

  layout.tables.forEach((t, idx) => {
    const h = t.type === 'bar' ? 0.96 : 0.73;
    const top = new THREE.Mesh(new THREE.BoxGeometry(t.w, 0.055, t.d), woodMat);
    top.position.set(t.x, h, t.z);
    top.castShadow = true;
    top.receiveShadow = true;
    group.add(top);

    // Cast-iron pedestal base + column(s)
    const legOffsets = t.type === 'bar' || t.type === 'group' ? [-t.d * 0.34, t.d * 0.34] : [0];
    legOffsets.forEach((oz) => {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, h, 10), aluFrameMat);
      col.position.set(t.x, h / 2, t.z + (t.type === 'group' ? 0 : oz));
      if (t.type === 'group') col.position.x = t.x + oz * 0.8;
      group.add(col);

      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.03, 14), aluFrameMat);
      foot.position.set(col.position.x, 0.015, col.position.z);
      group.add(foot);
    });

    // Authentic Store 2 study props: sleek laptops on study tables & power strip on window bar
    if (storeConfig.id === 'store-2' && t.type === 'small' && idx % 2 === 1) {
      const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.015, 0.22), brushedSteelMat);
      laptopBase.position.set(t.x, h + 0.035, t.z);
      group.add(laptopBase);
      const laptopScreen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.21, 0.012), matteDarkMat);
      laptopScreen.position.set(t.x, h + 0.135, t.z - 0.10);
      laptopScreen.rotation.x = -0.22;
      group.add(laptopScreen);
    }
    if (t.type === 'bar') {
      const powerStrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, t.d * 0.72), aluFrameMat);
      powerStrip.position.set(t.x + t.w * 0.35, h + 0.04, t.z);
      group.add(powerStrip);
    }
  });

  // Ergonomic Café Chairs / High Barstools + Per-Seat Floor Occupancy Status Rings
  const seatRings = {};
  layout.seats.forEach((s) => {
    const isBar = storeConfig.layout.tables.some(
      (t) => t.type === 'bar' && Math.hypot(t.x - s.x, t.z - s.z) < 2.8 && Math.abs(t.x - s.x) < 0.85
    );
    const seatH = isBar ? 0.66 : 0.45;
    const chairGroup = new THREE.Group();
    chairGroup.position.set(s.x, 0, s.z);
    chairGroup.rotation.y = Math.atan2(s.faceX - s.x, s.faceZ - s.z);

    // Cushion seat
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.20, 0.055, 14), chairCushionMat);
    seat.position.y = seatH;
    seat.castShadow = true;
    chairGroup.add(seat);

    // 4 tapered legs
    const legSpread = 0.15;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.012, seatH, 6), aluFrameMat);
      leg.position.set(sx * legSpread, seatH / 2, sz * legSpread);
      chairGroup.add(leg);
    });

    if (isBar) {
      // Footrest ring for barstool
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.01, 6, 16), aluFrameMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.24;
      chairGroup.add(ring);
    } else {
      // Curved wooden backrest (facing away from table)
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.035), woodMat);
      back.position.set(0, seatH + 0.24, -0.18);
      back.castShadow = true;
      chairGroup.add(back);

      [-0.14, 0.14].forEach((bx) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 6), aluFrameMat);
        post.position.set(bx, seatH + 0.14, -0.18);
        chairGroup.add(post);
      });
    }

    group.add(chairGroup);

    // Subtle per-seat floor occupancy ring (grey=free, green=paid seated, red=unpaid long-stay)
    const seatRingMat = new THREE.MeshBasicMaterial({
      color: 0xcbd5e1,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const seatRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.29, 20), seatRingMat);
    seatRing.rotation.x = -Math.PI / 2;
    seatRing.position.set(s.x, 0.015, s.z);
    group.add(seatRing);
    seatRings[s.id] = seatRingMat;
  });

  // Potted indoor plants in corners
  group.add(createPottedPlant(width / 2 - 0.55, -depth / 2 + 0.55));
  if (storeConfig.id === 'store-2') {
    group.add(createPottedPlant(-width / 2 + 0.55, depth / 2 - 0.65));
  }

  // --- 12. Smooth Canvas Heatmap Overlays (Thermal/CO2 & Motion Density) ---
  const thermalOverlay = createDynamicHeatmapOverlay(width, depth, 0.025);
  group.add(thermalOverlay.mesh);

  const motionOverlay = createDynamicHeatmapOverlay(width, depth, 0.03);
  group.add(motionOverlay.mesh);

  // --- 13. Warm Architectural Interior Point Light ---
  const storeLight = new THREE.PointLight(0xfff4e0, 0.45, Math.max(width, depth) * 1.65);
  storeLight.position.set(0, ceilingY - 0.2, 0);
  group.add(storeLight);

  return {
    storeId: storeConfig.id,
    group,
    clickables,
    refs: {
      doorGroup,
      doorBaseX: layout.door.x,
      doorWidth: layout.door.width,
      doorStatusLed,
      machineRefs,
      iceLed,
      iceGauge,
      trashRing,
      trashFillBar,
      trashGauge,
      storeHud,
      aiToast,
      queueZoneMat,
      seatRings,
      vmBody,
      vmSlotMeshes,
      vmDispenseLed,
      vmStatusLed,
      vmGauge,
      vmLeader,
      hvacVents,
      airflowPoints,
      pSeeds,
      ttsRing,
      thermalOverlay,
      motionOverlay,
      storeLight,
      floorMat,
      lampBulbs,
      sensorRing,
      drawMachineScreen,
    },
  };
}
