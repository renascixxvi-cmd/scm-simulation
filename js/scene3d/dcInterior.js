// 스마트 물류센터(DC) · 풀필먼트 센터(FC) 3D 내부 빌더 및 실시간 운영 애니메이션
// 5개 기능 구역(01 입고·스캔 / 02 3단 AS/RS 보관랙 / 03 크로스도킹 직통 / 04 자동 분류기·다이버터 / 05 출하 도크)으로
// 보관 경로(Putaway→AS/RS→AGV→Sorter)와 크로스도킹 직통 경로(Inbound→Cross-Dock→Sorter)를 직관적으로 시각화합니다.

import { getIndustryNodeInteriorMeta } from '../config.js';
import { isNodeBypassed } from '../engine/simulation.js';
import { makeD2cFcFloorTexture, buildD2cFulfillmentGroup, animateD2cFulfillment } from './dcFulfillment3d.js';

const THREE = globalThis.THREE;

function makeDcFloorTexture(modelId = 'traditional', whBypassed = false) {
  const meta = getIndustryNodeInteriorMeta('DISTRIBUTOR', modelId);
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 704;
  const ctx = c.getContext('2d');

  // Base industrial floor tinted per industry
  ctx.fillStyle = meta.bg || '#f8fafc';
  ctx.fillRect(0, 0, c.width, c.height);

  // Fine warehouse floor grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= c.width; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke();
  }
  for (let y = 0; y <= c.height; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke();
  }

  // Top dark industry banner
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(36, 14, 952, 30);
  ctx.fillStyle = modelId === 'd2c' ? '#818cf8'
    : (modelId === 'coldchain' ? '#38bdf8' : '#38bdf8');
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(meta.banner || 'DISTRIBUTION CENTER · 5-ZONE LIVE FLOW', 52, 34);

  // Zone 01: Inbound & Scan (top-left)
  ctx.fillStyle = 'rgba(59, 130, 246, 0.11)';
  ctx.fillRect(42, 56, 260, 142);
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 56, 260, 142);
  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('01 INBOUND · SCAN', 54, 80);

  // Zone 02: AS/RS Storage Racks (bottom-left)
  ctx.fillStyle = 'rgba(245, 158, 11, 0.10)';
  ctx.fillRect(42, 214, 330, 444);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 214, 330, 444);
  ctx.fillStyle = '#b45309';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('02 AS/RS STORAGE', 54, 240);

  // Zone 03: Cross-Dock Direct Transfer (top-center)
  ctx.fillStyle = 'rgba(6, 182, 212, 0.13)';
  ctx.fillRect(320, 56, 330, 142);
  ctx.strokeStyle = '#06b6d4';
  ctx.lineWidth = 3;
  ctx.strokeRect(320, 56, 330, 142);
  ctx.fillStyle = '#0e7490';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('03 CROSS-DOCK DIRECT ▶', 334, 80);

  // AGV Picking Corridor (center)
  ctx.fillStyle = 'rgba(99, 102, 241, 0.08)';
  ctx.fillRect(390, 214, 245, 444);
  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 8]);
  ctx.strokeRect(390, 214, 245, 444);
  ctx.setLineDash([]);
  ctx.fillStyle = '#4338ca';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('AGV PICKING ZONE', 428, 240);

  // Zone 04: Auto Sorter (right-center)
  ctx.fillStyle = 'rgba(16, 185, 129, 0.10)';
  ctx.fillRect(654, 56, 160, 602);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 3;
  ctx.strokeRect(654, 56, 160, 602);
  ctx.fillStyle = '#047857';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('04 SORTER', 666, 80);

  // Zone 05: Outbound Dispatch Bays (far-right)
  ctx.fillStyle = whBypassed ? 'rgba(14, 165, 233, 0.16)' : 'rgba(71, 85, 105, 0.10)';
  ctx.fillRect(828, 56, 156, 602);
  ctx.strokeStyle = whBypassed ? '#0ea5e9' : '#475569';
  ctx.lineWidth = 3;
  ctx.strokeRect(828, 56, 156, 602);
  ctx.fillStyle = whBypassed ? '#0284c7' : '#334155';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(whBypassed ? '05 DIRECT OUT' : '05 DISPATCH', 838, 80);

  // Flow arrows: Inbound -> Cross-Dock -> Sorter
  ctx.fillStyle = 'rgba(6, 182, 212, 0.55)';
  [306, 480, 642].forEach((ax) => {
    ctx.beginPath();
    ctx.moveTo(ax, 128); ctx.lineTo(ax + 18, 128); ctx.lineTo(ax + 18, 120);
    ctx.lineTo(ax + 32, 134); ctx.lineTo(ax + 18, 148); ctx.lineTo(ax + 18, 140);
    ctx.lineTo(ax, 140); ctx.closePath(); ctx.fill();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function createOpenPalletRack(x, z, steelMat, beamMat) {
  const grp = new THREE.Group();
  grp.position.set(x, 0.24, z);

  // 4 vertical steel uprights (front/back)
  const postGeo = new THREE.BoxGeometry(0.06, 1.88, 0.06);
  [[-0.24, -1.2], [0.24, -1.2], [-0.24, 0.0], [0.24, 0.0], [-0.24, 1.2], [0.24, 1.2]].forEach(([px, pz]) => {
    const post = new THREE.Mesh(postGeo, steelMat);
    post.position.set(px, 0.94, pz);
    grp.add(post);
  });

  // 3 horizontal shelf beam levels
  const beamGeo = new THREE.BoxGeometry(0.54, 0.05, 2.48);
  [0.42, 0.98, 1.54].forEach((by) => {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, by, 0);
    grp.add(beam);
  });

  return grp;
}

export const dcInteriorMethods = {
  buildDcInterior() {
    const g = this.createInteriorBase('DISTRIBUTOR');

    // 1. Dynamic 5-Zone DC Floor Texture
    this.dcFloorTextures = { 'traditional|0': makeDcFloorTexture('traditional', false) };
    this.dcFloorMat = new THREE.MeshStandardMaterial({
      map: this.dcFloorTextures['traditional|0'],
      roughness: 0.74,
      metalness: 0.05
    });
    const floorPlane = new THREE.Mesh(new THREE.PlaneGeometry(6.25, 4.30), this.dcFloorMat);
    floorPlane.rotation.x = -Math.PI / 2;
    floorPlane.position.set(0, 0.248, 0);
    g.add(floorPlane);

    // Separate standard DC equipment group vs Coupang/Amazon D2C Fulfillment Center group
    this.dcStandardGroup = new THREE.Group();
    g.add(this.dcStandardGroup);
    const sg = this.dcStandardGroup;

    const d2cBuilt = buildD2cFulfillmentGroup(
      g,
      (mesh, op) => this.addEdges(mesh, op),
      (hex) => this.createWorkerMesh(hex)
    );
    this.dcD2cFcGroup = d2cBuilt.group;
    this.dcD2cFcAnim = d2cBuilt.anim;

    // Reset DC animation refs & click hit targets
    this.dcZoneHits = [];
    this.anim.dcSorterBoxes = [];
    this.anim.dcAgvs = [];
    this.anim.dcCrossBoxes = [];
    this.anim.dcInboundBoxes = [];
    this.anim.dcInboundQueuePallets = [];
    this.anim.dcInboundWarnBulb = null;
    this.anim.dcDiverters = [];
    this.anim.dcDispatchPallets = [];

    const addZoneHit = (zoneId, x, z, w, d) => {
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(w, 1.8, d),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hit.position.set(x, 1.05, z);
      hit.userData = { dcZoneId: zoneId };
      g.add(hit);
      this.dcZoneHits.push(hit);
    };

    const rackUprightMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.45, roughness: 0.38 });
    const rackBeamMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });

    // =====================================================================
    // ZONE 01: INBOUND RECEIVING & BARCODE SCAN GATE (top-left)
    // =====================================================================
    const inBelt = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 0.56), beltMat);
    inBelt.position.set(-2.15, 0.48, -1.45);
    this.addEdges(inBelt, 0.25);

    const scanArch = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.76, 0.78),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35 })
    );
    scanArch.position.set(-1.95, 0.86, -1.45);
    const inLaserMat = new THREE.MeshBasicMaterial({
      color: 0x10b981, transparent: true, opacity: 0.45, side: THREE.DoubleSide
    });
    const inLaser = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.54), inLaserMat);
    inLaser.rotation.y = Math.PI / 2;
    inLaser.position.set(-1.95, 0.78, -1.45);

    const inWorker = this.createWorkerMesh(0x2563eb);
    inWorker.position.set(-2.55, 0.24, -1.02);
    inWorker.rotation.y = Math.PI;
    sg.add(inBelt, scanArch, inLaser, inWorker);
    this.anim.dcInboundLaser = inLaserMat;

    const smallBoxGeo = new THREE.BoxGeometry(0.28, 0.22, 0.28);
    for (let i = 0; i < 3; i += 1) {
      const b = new THREE.Mesh(smallBoxGeo, this.mats.kraft);
      b.position.set(-2.7 + i * 0.45, 0.66, -1.45);
      sg.add(b);
      this.anim.dcInboundBoxes.push({ mesh: b, phase: i / 3 });
    }
    const queueMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.48 });
    for (let q = 0; q < 6; q += 1) {
      const qp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.32), queueMat);
      qp.position.set(-2.9 + (q % 3) * 0.38, 0.36 + Math.floor(q / 3) * 0.26, -0.82);
      qp.visible = false;
      sg.add(qp);
      this.anim.dcInboundQueuePallets.push(qp);
    }
    const inWarnMat = new THREE.MeshStandardMaterial({
      color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.0, roughness: 0.2
    });
    const inWarnBulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), inWarnMat);
    inWarnBulb.position.set(-1.95, 1.44, -1.45);
    inWarnBulb.visible = false;
    sg.add(inWarnBulb);
    this.anim.dcInboundWarnBulb = { mesh: inWarnBulb, mat: inWarnMat };
    addZoneHit('INBOUND', -2.15, -1.45, 1.55, 1.0);

    // =====================================================================
    // ZONE 02: 3-TIER OPEN AS/RS PALLET RACKS + STACKER CRANE + OCCUPANCY GAUGE
    // =====================================================================
    [-2.42, -1.28].forEach((rx) => {
      sg.add(createOpenPalletRack(rx, 0.55, rackUprightMat, rackBeamMat));
    });

    // Re-layout pre-allocated dcRackStockGroup cleanly onto the 3 open rack tiers
    this.anim.dcRackStockGroup.position.set(0, 0, 0);
    if (this.stockPools && this.stockPools.dcRack) {
      this.stockPools.dcRack.forEach((box, idx) => {
        const aisle = idx % 2 === 0 ? -2.42 : -1.28;
        const slot = Math.floor(idx / 2);
        const tier = slot % 3;
        const col = Math.floor(slot / 3);
        box.position.set(aisle, 0.80 + tier * 0.56, -0.45 + col * 0.56);
      });
    }
    sg.add(this.anim.dcRackStockGroup);

    // AS/RS Stacker Crane running between the two open racks (x = -1.85)
    const stacker = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.98, 0.12), this.mats.amber);
    mast.position.set(0, 1.24, 0);
    const carriage = new THREE.Group();
    const platform = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.44), this.mats.slate);
    const stackBox = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.22, 0.30), this.mats.kraft);
    stackBox.position.y = 0.16;
    carriage.add(platform, stackBox);
    carriage.position.set(0, 0.85, 0);
    stacker.add(mast, carriage);
    stacker.position.set(-1.85, 0, 0.55);
    sg.add(stacker);
    this.anim.dcStacker = { group: stacker, carriage, box: stackBox };

    // Live vertical Occupancy Gauge Bar on rack end-post
    const gaugeBg = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 1.65, 0.10),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    gaugeBg.position.set(-1.0, 1.08, 1.82);
    const gaugeFillMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.55 });
    const gaugeFill = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.55, 0.12), gaugeFillMat);
    gaugeFill.position.set(-1.0, 1.08, 1.82);
    sg.add(gaugeBg, gaugeFill);
    this.anim.dcOccGauge = { mesh: gaugeFill, mat: gaugeFillMat };
    addZoneHit('ASRS', -1.85, 0.55, 1.95, 2.75);

    // =====================================================================
    // ZONE 03: CROSS-DOCK DIRECT EXPRESS TRANSFER + AGV PICKING FLEET
    // =====================================================================
    const cdBelt = new THREE.Mesh(
      new THREE.BoxGeometry(2.55, 0.16, 0.52),
      new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.45 })
    );
    cdBelt.position.set(-0.08, 0.48, -1.45);
    this.addEdges(cdBelt, 0.3);
    sg.add(cdBelt);

    const cdBoxMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 });
    for (let i = 0; i < 6; i += 1) {
      const cb = new THREE.Mesh(smallBoxGeo, cdBoxMat);
      cb.position.set(-1.25 + (i / 6) * 2.35, 0.66, -1.45);
      sg.add(cb);
      this.anim.dcCrossBoxes.push({ mesh: cb, phase: i / 6 });
    }

    // 2 Autonomous AGV Picking Bots shuttling between AS/RS (-0.8) and Sorter (+0.9)
    for (let i = 0; i < 2; i += 1) {
      const agv = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.18, 0.54),
        new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.4 })
      );
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.05, 0.56),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      led.position.y = 0.10;
      const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.22, 0.30), this.mats.kraft);
      parcel.position.y = 0.23;
      agv.add(body, led, parcel);
      agv.position.set(0.05, 0.34, -0.35 + i * 1.45);
      sg.add(agv);
      this.anim.dcAgvs.push({ mesh: agv, parcel, phase: i * 0.5, laneZ: -0.35 + i * 1.45 });
    }
    addZoneHit('CROSSDOCK', 0.0, -0.95, 2.0, 1.25);

    // =====================================================================
    // ZONE 04: CROSS-BELT AUTO SORTER + SCANNER ARCH + MECHANICAL DIVERTERS
    // =====================================================================
    const sorter = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 3.85), beltMat);
    sorter.position.set(1.38, 0.48, 0.0);
    this.addEdges(sorter, 0.28);

    const sortArch = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.85, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.35 })
    );
    sortArch.position.set(1.38, 0.88, -0.85);
    sg.add(sorter, sortArch);

    // 2 Mechanical Diverter Paddles swinging parcels into Outbound Dispatch Chutes
    [0.05, 1.15].forEach((dz, idx) => {
      const chute = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.12, 0.46),
        new THREE.MeshStandardMaterial({ color: idx === 0 ? 0x0ea5e9 : 0x64748b, roughness: 0.5 })
      );
      chute.position.set(2.12, 0.44, dz);
      const pivot = new THREE.Group();
      pivot.position.set(1.06, 0.68, dz - 0.18);
      const paddle = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.12, 0.07),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35 })
      );
      paddle.position.x = 0.28;
      pivot.add(paddle);
      sg.add(chute, pivot);
      this.anim.dcDiverters.push({ pivot, phase: idx * 0.5 });
    });

    for (let i = 0; i < 10; i += 1) {
      const b = new THREE.Mesh(smallBoxGeo, i % 3 === 0 ? cdBoxMat : this.mats.kraft);
      b.position.set(1.38, 0.70, -1.75 + (i / 10) * 3.5);
      sg.add(b);
      this.anim.dcSorterBoxes.push({ mesh: b, phase: i / 10 });
    }
    addZoneHit('SORTER', 1.38, 0.0, 1.1, 3.6);

    // =====================================================================
    // ZONE 05: OUTBOUND DISPATCH BAYS + STATUS BEACON + WORKER
    // =====================================================================
    const dispMat = new THREE.MeshStandardMaterial({ color: 0xd6b07c, roughness: 0.7 });
    for (let i = 0; i < 6; i += 1) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.36), dispMat);
      p.position.set(2.58, 0.38 + (i % 2) * 0.30, -0.55 + Math.floor(i / 2) * 0.82);
      p.visible = i < 3;
      sg.add(p);
      this.anim.dcDispatchPallets.push(p);
    }
    const dispBeaconMat = new THREE.MeshStandardMaterial({
      color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.85, roughness: 0.2
    });
    const dispBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), dispBeaconMat);
    dispBeacon.position.set(2.68, 1.65, 1.55);
    const dispWorker = this.createWorkerMesh(0x10b981);
    dispWorker.position.set(2.55, 0.24, 1.65);
    dispWorker.rotation.y = Math.PI;
    sg.add(dispBeacon, dispWorker);
    this.anim.dcDispatchBeacon = { mesh: dispBeacon, mat: dispBeaconMat };
    addZoneHit('DISPATCH', 2.55, 0.55, 1.0, 2.8);

    // Staggered 5-Zone Live HUD Anchors (zero overlap)
    this.stationAnchors.DISTRIBUTOR = {
      INBOUND:   { label: '01 입고·스캔', pos: new THREE.Vector3(-2.15, 1.85, -1.55) },
      ASRS:      { label: '02 AS/RS 랙', pos: new THREE.Vector3(-1.85, 2.35,  0.55) },
      CROSSDOCK: { label: '03 크로스도킹', pos: new THREE.Vector3(-0.05, 1.75, -1.45) },
      SORTER:    { label: '04 자동 분류기', pos: new THREE.Vector3( 1.38, 1.95, -0.35) },
      DISPATCH:  { label: '05 출하 도크', pos: new THREE.Vector3( 2.55, 1.95,  1.35) }
    };
  },

  syncDcVisualState(state) {
    const modelId = state.modelId || 'traditional';
    const isD2c = modelId === 'd2c';
    const whBypassed = isNodeBypassed('WHOLESALER');

    // Switch between Standard 5-Zone DC and Coupang/Amazon D2C Fulfillment Center
    if (this.dcStandardGroup) this.dcStandardGroup.visible = !isD2c;
    if (this.dcD2cFcGroup) this.dcD2cFcGroup.visible = isD2c;

    // 1. Update 5-zone DC/FC floor texture per (modelId, whBypassed)
    if (this.dcFloorMat && this.dcFloorTextures) {
      const key = isD2c ? 'd2c_fc' : `${modelId}|${whBypassed ? 1 : 0}`;
      if (!this.dcFloorTextures[key]) {
        this.dcFloorTextures[key] = isD2c
          ? makeD2cFcFloorTexture()
          : makeDcFloorTexture(modelId, whBypassed);
      }
      if (this.dcFloorMat.map !== this.dcFloorTextures[key]) {
        this.dcFloorMat.map = this.dcFloorTextures[key];
        this.dcFloorMat.needsUpdate = true;
      }
    }

    // 2. Update live Occupancy Gauge Bar height & color
    const dcNode = state.nodes.DISTRIBUTOR;
    const dm = state.dcMetrics;
    if (this.anim.dcOccGauge && dcNode && dm) {
      const frac = Math.min(1, Math.max(0.06, dcNode.oh / Math.max(1, dm.capacityMax)));
      const overflow = Boolean(dm.warehouseOpsOpen && dcNode.oh > dm.capacityMax);
      this.anim.dcOccGauge.mesh.scale.y = frac;
      this.anim.dcOccGauge.mesh.position.y = 0.30 + frac * 0.775;
      const col = overflow || frac > 0.85 ? 0xef4444 : (frac > 0.6 ? 0xf59e0b : 0x10b981);
      this.anim.dcOccGauge.mat.color.setHex(col);
      this.anim.dcOccGauge.mat.emissive.setHex(col);
      this.anim.dcOccGauge.mat.emissiveIntensity = overflow ? 1.2 : 0.55;
    }

    // 2b. Inbound dock queue pallets & warning bulb (when warehouseOpsOpen ON)
    if (this.anim.dcInboundQueuePallets && dm) {
      const qCount = dm.warehouseOpsOpen && dm.inboundDockQueue > 0
        ? Math.min(6, Math.max(1, Math.ceil(dm.inboundDockQueue / 15)))
        : 0;
      this.anim.dcInboundQueuePallets.forEach((qp, idx) => { qp.visible = idx < qCount; });
    }
    if (this.anim.dcInboundWarnBulb && dm) {
      this.anim.dcInboundWarnBulb.mesh.visible = Boolean(dm.warehouseOpsOpen && dm.inboundDockQueue > 0);
    }

    // 3. Update Outbound Dispatch staged pallets & status beacon
    if (this.anim.dcDispatchPallets && dcNode) {
      const count = Math.min(6, Math.max(1, Math.round((dcNode.lastShipped || 20) / 15)));
      this.anim.dcDispatchPallets.forEach((p, idx) => { p.visible = idx < count; });
    }
    if (this.anim.dcDispatchBeacon && dcNode) {
      const col = dcNode.backlog > 0 ? 0xef4444 : (dcNode.oh < dcNode.safetyStock * 0.6 ? 0xf59e0b : 0x10b981);
      this.anim.dcDispatchBeacon.mat.color.setHex(col);
      this.anim.dcDispatchBeacon.mat.emissive.setHex(col);
    }
  },

  animateDcInterior(simState, timeSec, dt, runMult) {
    if (simState.modelId === 'd2c' && this.dcD2cFcAnim) {
      animateD2cFulfillment(this.dcD2cFcAnim, simState, timeSec, dt, runMult);
      return;
    }
    const dm = simState.dcMetrics;
    const dcNode = simState.nodes.DISTRIBUTOR;
    const cd = dm ? dm.crossDockRate : 20;
    const dockRateMult = dm && dm.warehouseOpsOpen
      ? Math.max(0.45, Math.min(1.8, (dm.handlingCapa || 75) / 75))
      : 1.0;
    const rate = Math.max(0.45, runMult) * dockRateMult;

    // 1. Inbound conveyor boxes & laser scanner pulse
    this.anim.dcInboundBoxes.forEach((b) => {
      const u = (b.phase + timeSec * 0.28 * rate) % 1;
      b.mesh.position.x = -2.85 + u * 1.35;
    });
    if (this.anim.dcInboundLaser) {
      this.anim.dcInboundLaser.opacity = 0.25 + 0.35 * Math.sin(timeSec * 11);
    }
    if (this.anim.dcInboundWarnBulb && this.anim.dcInboundWarnBulb.mesh.visible) {
      this.anim.dcInboundWarnBulb.mat.emissiveIntensity = 0.6 + 1.5 * (0.5 + 0.5 * Math.sin(timeSec * 9.0));
    }

    // 2. Cross-Dock Direct Transfer stream (box count & speed scale directly with crossDockRate!)
    const activeCdBoxes = cd <= 0 ? 0 : Math.min(6, Math.max(1, Math.round((cd / 100) * 6)));
    const cdSpeed = 0.18 + (cd / 100) * 0.45;
    this.anim.dcCrossBoxes.forEach((b, idx) => {
      b.mesh.visible = idx < activeCdBoxes;
      if (b.mesh.visible) {
        const u = (b.phase + timeSec * cdSpeed * rate) % 1;
        b.mesh.position.x = -1.32 + u * 2.48;
      }
    });

    // 3. AS/RS Stacker Crane (more active when storage share is higher)
    if (this.anim.dcStacker) {
      const rackActivity = Math.max(0.25, 1.0 - (cd / 120));
      const cyc = (timeSec * 0.24 * rackActivity * rate) % 1;
      const zTravel = 0.55 + Math.sin(cyc * Math.PI * 2) * 1.15;
      const yLift = 0.52 + (0.5 + 0.5 * Math.sin(cyc * Math.PI * 4)) * 1.15;
      this.anim.dcStacker.group.position.z = zTravel;
      this.anim.dcStacker.carriage.position.y = yLift;
      this.anim.dcStacker.box.visible = cyc < 0.58;
    }

    // 4. AGV Picking Fleet shuttling horizontally from AS/RS (-0.75) to Sorter (+0.85)
    this.anim.dcAgvs.forEach((a) => {
      const cyc = (a.phase + timeSec * 0.22 * rate) % 1;
      const outbound = cyc < 0.5;
      const p = outbound ? (cyc * 2) : (1 - (cyc - 0.5) * 2);
      a.mesh.position.x = -0.75 + p * 1.55;
      a.mesh.position.z = a.laneZ;
      a.mesh.rotation.y = outbound ? Math.PI / 2 : -Math.PI / 2;
      a.parcel.visible = outbound;
    });

    // 5. Auto Sorter belt + mechanical diverter paddles
    const visSort = Math.max(2, Math.round(3 + (cd / 100) * 7));
    const sSpeed = 0.22 + (cd / 100) * 0.35;
    this.anim.dcSorterBoxes.forEach((b, idx) => {
      b.mesh.visible = idx < visSort;
      if (b.mesh.visible) {
        const u = (b.phase + timeSec * sSpeed * rate) % 1;
        b.mesh.position.z = -1.75 + u * 3.5;
      }
    });
    this.anim.dcDiverters.forEach((d) => {
      const swing = Math.pow(0.5 + 0.5 * Math.sin(timeSec * 3.2 * rate + d.phase * Math.PI * 2), 4);
      d.pivot.rotation.y = -0.15 - swing * 0.65;
    });

    // 6. Outbound Dispatch status beacon pulse
    if (this.anim.dcDispatchBeacon && dcNode && dcNode.backlog > 0) {
      this.anim.dcDispatchBeacon.mat.emissiveIntensity = 0.5 + 1.5 * (0.5 + 0.5 * Math.sin(timeSec * 8.5));
    }
  }
};
