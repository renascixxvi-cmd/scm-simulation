// 쿠팡(대구·안성 FC) / 아마존 풀필먼트 센터 사례 기반 D2C 전용 3D 내부 모듈
// 01 랜덤 스토우(Random Stow) → 02 AGV Kiva 파드(Goods-to-Person) → 03 오토배거(Auto-Bagger)
// → 04 소팅봇(Sorting Bot) 4개 권역 캠프 분류 → 05 로켓 캠프 롤테이너(Roll-tainer) 출하 도크

const THREE = globalThis.THREE;

export function makeD2cFcFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 704;
  const ctx = c.getContext('2d');

  // High-tech indigo-tinted concrete floor
  ctx.fillStyle = '#eef2ff';
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle tile grid
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.14)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= c.width; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke();
  }
  for (let y = 0; y <= c.height; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke();
  }

  // Top dark FC banner
  ctx.fillStyle = '#1e1b4b';
  ctx.fillRect(34, 14, 956, 30);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('D2C FULFILLMENT CENTER (FC) · AGV KIVA POD + AUTO-BAGGER + SORTING BOT', 50, 34);

  // 01 Random Stow Inbound (top-left)
  ctx.fillStyle = 'rgba(59, 130, 246, 0.12)';
  ctx.fillRect(40, 56, 290, 134);
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 56, 290, 134);
  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('01 RANDOM STOW · INBOUND', 52, 80);

  // 02 AGV Kiva Pod QR Grid (bottom-left)
  ctx.fillStyle = 'rgba(249, 115, 22, 0.08)';
  ctx.fillRect(40, 206, 360, 452);
  ctx.strokeStyle = '#f97316';
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 206, 360, 452);
  ctx.fillStyle = '#c2410c';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('02 AGV KIVA POD ZONE (QR GRID)', 52, 232);
  // Draw QR navigation dots on floor
  ctx.fillStyle = 'rgba(249, 115, 22, 0.35)';
  for (let gx = 72; gx <= 368; gx += 48) {
    for (let gy = 264; gy <= 624; gy += 48) {
      ctx.fillRect(gx - 4, gy - 4, 8, 8);
    }
  }

  // 03 Auto-Bagger & Waybill (top-center)
  ctx.fillStyle = 'rgba(99, 102, 241, 0.12)';
  ctx.fillRect(346, 56, 260, 134);
  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = 3;
  ctx.strokeRect(346, 56, 260, 134);
  ctx.fillStyle = '#4338ca';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('03 AUTO-BAGGER · PACK', 358, 80);

  // Goods-to-Person Pick Station (center)
  ctx.fillStyle = 'rgba(14, 165, 233, 0.10)';
  ctx.fillRect(416, 206, 175, 452);
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.strokeRect(416, 206, 175, 452);
  ctx.setLineDash([]);
  ctx.fillStyle = '#0369a1';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('GOODS-TO-PERSON', 432, 232);

  // 04 Sorting Bot Arena (right-center)
  ctx.fillStyle = 'rgba(6, 182, 212, 0.13)';
  ctx.fillRect(610, 56, 205, 602);
  ctx.strokeStyle = '#06b6d4';
  ctx.lineWidth = 3;
  ctx.strokeRect(610, 56, 205, 602);
  ctx.fillStyle = '#0e7490';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('04 SORTING BOT ARENA', 622, 80);

  // 05 Rocket Camp Roll-tainer Dock (far-right)
  ctx.fillStyle = 'rgba(16, 185, 129, 0.13)';
  ctx.fillRect(828, 56, 158, 602);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 3;
  ctx.strokeRect(828, 56, 158, 602);
  ctx.fillStyle = '#047857';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('05 CAMP DOCK', 842, 80);

  const camps = ['SEOUL', 'GYEONGGI', 'PROVINCE', 'DAWN'];
  camps.forEach((label, idx) => {
    const cy = 126 + idx * 134;
    ctx.fillStyle = 'rgba(16, 185, 129, 0.20)';
    ctx.fillRect(838, cy, 138, 108);
    ctx.fillStyle = '#065f46';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`CAMP · ${label}`, 846, cy + 20);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function createKivaPod(withAgvBase) {
  const g = new THREE.Group();
  if (withAgvBase) {
    // Flat orange Coupang/Amazon Kiva AGV under the pod
    const agv = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.14, 0.46),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 })
    );
    agv.position.y = 0.08;
    const led = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.04, 0.10),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    led.position.set(0, 0.10, 0.20);
    g.add(agv, led);
  }

  // Yellow/Indigo 3-shelf mobile storage pod
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.5 });
  const baseY = withAgvBase ? 0.16 : 0.02;

  [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([px, pz]) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.92, 0.04), frameMat);
    p.position.set(px, baseY + 0.46, pz);
    g.add(p);
  });

  const skuColors = [0x38bdf8, 0xf43f5e, 0x10b981, 0x818cf8];
  [0.12, 0.44, 0.76].forEach((sy, idx) => {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.04, 0.40), shelfMat);
    shelf.position.y = baseY + sy;
    const sku = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.20, 0.26),
      new THREE.MeshStandardMaterial({ color: skuColors[(idx + (withAgvBase ? 1 : 0)) % 4], roughness: 0.5 })
    );
    sku.position.y = baseY + sy + 0.12;
    g.add(shelf, sku);
  });

  return g;
}

export function buildD2cFulfillmentGroup(parentGroup, addEdges, createWorkerMesh) {
  const g = new THREE.Group();
  g.visible = false;
  parentGroup.add(g);

  const anim = {
    inboundTotes: [],
    kivaBots: [],
    baggerStamp: null,
    baggerParcels: [],
    sortingBots: [],
    slaBeacon: null
  };

  const beltMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
  const toteMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
  const rocketBagMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35 });

  // =========================================================================
  // 01 RANDOM STOW INBOUND (top-left)
  // =========================================================================
  const inBelt = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 0.52), beltMat);
  inBelt.position.set(-2.0, 0.48, -1.48);
  addEdges(inBelt, 0.28);
  const stowArch = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.72, 0.72),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.35 })
  );
  stowArch.position.set(-1.75, 0.84, -1.48);
  const stowWorker = createWorkerMesh(0x3b82f6);
  stowWorker.position.set(-2.35, 0.24, -1.04);
  stowWorker.rotation.y = Math.PI;
  g.add(inBelt, stowArch, stowWorker);

  const toteGeo = new THREE.BoxGeometry(0.30, 0.18, 0.26);
  for (let i = 0; i < 3; i += 1) {
    const t = new THREE.Mesh(toteGeo, toteMat);
    t.position.set(-2.7 + i * 0.55, 0.65, -1.48);
    g.add(t);
    anim.inboundTotes.push({ mesh: t, phase: i / 3 });
  }

  // =========================================================================
  // 02 AGV KIVA POD ZONE + GOODS-TO-PERSON PICKING STATION (left-center)
  // =========================================================================
  // 4 stationary Kiva Pods on the QR grid
  [[-2.55, -0.25], [-1.75, -0.25], [-2.55, 0.85], [-1.75, 0.85]].forEach(([px, pz]) => {
    const pod = createKivaPod(false);
    pod.position.set(px, 0.24, pz);
    g.add(pod);
  });

  // 3 live AGV Kiva Bots carrying pods to the Goods-to-Person Picking Station
  [-0.55, 0.35, 1.25].forEach((laneZ, idx) => {
    const bot = createKivaPod(true);
    bot.position.set(-1.05, 0.24, laneZ);
    g.add(bot);
    anim.kivaBots.push({ mesh: bot, laneZ, phase: idx / 3 });
  });

  // Goods-to-Person Picking Station with Pick-to-Light screen & worker
  const pickDesk = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 0.72, 1.85),
    new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.45 })
  );
  pickDesk.position.set(0.15, 0.60, 0.35);
  addEdges(pickDesk, 0.3);
  const pickScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.36, 0.85),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  pickScreen.position.set(0.15, 1.18, 0.35);
  const picker = createWorkerMesh(0x0ea5e9);
  picker.position.set(0.55, 0.24, 0.35);
  picker.rotation.y = -Math.PI / 2;
  g.add(pickDesk, pickScreen, picker);

  // =========================================================================
  // 03 AUTO-BAGGER & WAYBILL PRINTER (top-center)
  // =========================================================================
  const baggerBelt = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 0.50), beltMat);
  baggerBelt.position.set(-0.08, 0.48, -1.48);
  const baggerTunnel = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.78, 0.76),
    new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.35 })
  );
  baggerTunnel.position.set(-0.08, 0.86, -1.48);
  addEdges(baggerTunnel, 0.35);
  const stamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.28, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.4 })
  );
  stamp.position.set(0.45, 0.96, -1.48);
  g.add(baggerBelt, baggerTunnel, stamp);
  anim.baggerStamp = stamp;

  const parcelGeo = new THREE.BoxGeometry(0.28, 0.16, 0.24);
  for (let i = 0; i < 4; i += 1) {
    const p = new THREE.Mesh(parcelGeo, rocketBagMat);
    p.position.set(-0.85 + (i / 4) * 1.6, 0.65, -1.48);
    g.add(p);
    anim.baggerParcels.push({ mesh: p, phase: i / 4 });
  }

  // =========================================================================
  // 04 SORTING BOT ARENA (Coupang Daegu FC Signature — right-center)
  // =========================================================================
  const arenaDeck = new THREE.Mesh(
    new THREE.BoxGeometry(1.12, 0.28, 3.85),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
  );
  arenaDeck.position.set(1.32, 0.38, 0.05);
  addEdges(arenaDeck, 0.32);
  g.add(arenaDeck);

  // 4 Camp Drop Chutes along right edge of Sorting Bot Arena
  const campColors = [0x3b82f6, 0x06b6d4, 0xf59e0b, 0x10b981];
  const chuteZs = [-1.25, -0.38, 0.48, 1.35];
  chuteZs.forEach((cz, idx) => {
    const chute = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.12, 0.48),
      new THREE.MeshStandardMaterial({ color: campColors[idx], roughness: 0.4 })
    );
    chute.position.set(2.02, 0.48, cz);
    chute.rotation.z = -0.22;
    g.add(chute);
  });

  // 3 Tilt-Tray Sorting Bots gliding on deck & tilting trays into camp chutes
  for (let i = 0; i < 3; i += 1) {
    const bot = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.14, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.35 })
    );
    const trayPivot = new THREE.Group();
    trayPivot.position.y = 0.12;
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.34), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    const pkg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.22), rocketBagMat);
    pkg.position.y = 0.09;
    trayPivot.add(tray, pkg);
    bot.add(base, trayPivot);
    bot.position.set(1.32, 0.59, -1.4 + i * 1.4);
    g.add(bot);
    anim.sortingBots.push({ mesh: bot, trayPivot, pkg, phase: i / 3 });
  }

  // =========================================================================
  // 05 ROCKET CAMP ROLL-TAINER DOCK (far-right)
  // =========================================================================
  const cageMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.4, wireframe: true });
  chuteZs.forEach((cz, idx) => {
    const cage = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.78, 0.58), cageMat);
    cage.position.set(2.62, 0.64, cz);
    const fill = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.52, 0.46),
      new THREE.MeshStandardMaterial({ color: campColors[idx], roughness: 0.5 })
    );
    fill.position.set(2.62, 0.52, cz);
    g.add(cage, fill);
  });

  const slaMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.9 });
  const slaOrb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), slaMat);
  slaOrb.position.set(2.72, 1.70, 1.75);
  g.add(slaOrb);
  anim.slaBeacon = slaMat;

  return { group: g, anim };
}

export function animateD2cFulfillment(anim, simState, timeSec, dt, runMult) {
  if (!anim) return;
  const dm = simState.dcMetrics;
  const dc = simState.nodes.DISTRIBUTOR;
  const autoOn = Boolean(dm && dm.agvAutomation);
  const rate = Math.max(0.45, runMult) * (autoOn ? 1.25 : 0.65);

  // 1. Random Stow inbound totes
  anim.inboundTotes.forEach((t) => {
    const u = (t.phase + timeSec * 0.30 * rate) % 1;
    t.mesh.position.x = -2.85 + u * 1.65;
  });

  // 2. AGV Kiva Pods shuttling from QR Grid (-1.35) to Goods-to-Person Pick Station (-0.28)
  const activeAgvs = autoOn ? 3 : 1;
  anim.kivaBots.forEach((b, idx) => {
    b.mesh.visible = idx < activeAgvs;
    if (!b.mesh.visible) return;
    const cyc = (b.phase + timeSec * 0.22 * rate) % 1;
    const p = cyc < 0.45 ? (cyc / 0.45) : (cyc < 0.60 ? 1.0 : (1 - (cyc - 0.60) / 0.40));
    b.mesh.position.x = -1.32 + p * 1.04;
    b.mesh.position.z = b.laneZ;
  });

  // 3. Auto-Bagger parcels & waybill stamp
  anim.baggerParcels.forEach((p) => {
    const u = (p.phase + timeSec * 0.34 * rate) % 1;
    p.mesh.position.x = -0.92 + u * 1.72;
  });
  if (anim.baggerStamp) {
    const s = Math.pow(0.5 + 0.5 * Math.sin(timeSec * 6.5 * rate), 4);
    anim.baggerStamp.position.y = 0.96 - s * 0.20;
  }

  // 4. Coupang-style Tilt-Tray Sorting Bots gliding & tilting at chutes
  const activeSorters = autoOn ? 3 : 1;
  anim.sortingBots.forEach((sb, idx) => {
    sb.mesh.visible = idx < activeSorters;
    if (!sb.mesh.visible) return;
    const u = (sb.phase + timeSec * 0.28 * rate) % 1;
    const z = -1.65 + u * 3.35;
    sb.mesh.position.z = z;
    // Tilt tray near chute positions to visually drop parcel
    const nearChute = Math.abs(Math.sin(u * Math.PI * 4)) > 0.88;
    sb.trayPivot.rotation.z = nearChute ? -0.55 : 0.0;
    sb.pkg.visible = !nearChute;
  });

  // 5. Same-Day SLA Beacon color
  if (anim.slaBeacon && dc) {
    const delayed = dc.backlog > 0;
    anim.slaBeacon.color.setHex(delayed ? 0xef4444 : 0x10b981);
    anim.slaBeacon.emissive.setHex(delayed ? 0xef4444 : 0x10b981);
    anim.slaBeacon.emissiveIntensity = delayed ? (0.5 + 1.5 * (0.5 + 0.5 * Math.sin(timeSec * 9))) : 0.9;
  }
}
