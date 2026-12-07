// 스마트 팩토리 3D 내부 빌더 및 실시간 공정 애니메이션
// 5개 공정(투입·가공·조립·검사·포장) 전용 설비, 업종별 컬러 바닥 존, 단계별 제품 변형,
// 불량 리젝트 분기, 3색 안돈 타워램프, 공정별 WIP 버퍼 및 동적 작업자를 담당합니다.

import { getIndustryFactoryTheme } from '../config.js';
import { buildIndustryMachineSets, animateIndustryMachineSet } from './factoryIndustryMachines.js';

const THREE = globalThis.THREE;

const STAGE_IDS = ['INPUT', 'MACHINE', 'ASSEMBLY', 'INSPECT', 'PACK'];
const STAGE_XS = [-2.4, -1.2, 0.0, 1.2, 2.4];
const STAGE_COLORS = [0x3b82f6, 0xf59e0b, 0x6366f1, 0x06b6d4, 0x10b981];

function makeFactoryFloorTexture(modelId = 'traditional') {
  const theme = getIndustryFactoryTheme(modelId);
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 704;
  const ctx = c.getContext('2d');

  // Base industrial epoxy floor tinted per industry
  ctx.fillStyle = theme.floorBg || '#f8fafc';
  ctx.fillRect(0, 0, c.width, c.height);

  // Subtle floor tile grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= c.width; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke();
  }
  for (let y = 0; y <= c.height; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke();
  }

  // Top industry banner stripe
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(67, 14, 906, 30);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(theme.banner, 82, 34);

  // 5 color-coded process zone pads (top half: machine bays)
  const palette = [
    { fill: 'rgba(59, 130, 246, 0.11)', border: '#3b82f6' },
    { fill: 'rgba(245, 158, 11, 0.12)', border: '#f59e0b' },
    { fill: 'rgba(99, 102, 241, 0.11)', border: '#6366f1' },
    { fill: 'rgba(6, 182, 212, 0.11)', border: '#06b6d4' },
    { fill: 'rgba(16, 185, 129, 0.11)', border: '#10b981' }
  ];

  const zoneW = 178;
  const startX = 67;
  theme.stages.forEach((st, idx) => {
    const z = palette[idx];
    const x = startX + idx * 182;
    ctx.fillStyle = z.fill;
    ctx.fillRect(x, 56, zoneW, 290);
    ctx.strokeStyle = z.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, 57.5, zoneW - 3, 287);

    // Zone header text on floor
    ctx.fillStyle = z.border;
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(st.code, x + 10, 82);
    ctx.fillStyle = '#475569';
    ctx.font = '600 13px sans-serif';
    ctx.fillText(st.sub, x + 10, 100);
  });

  // Main conveyor corridor band
  ctx.fillStyle = 'rgba(30, 41, 59, 0.08)';
  ctx.fillRect(48, 360, 928, 124);

  // Flow direction arrows along conveyor
  ctx.fillStyle = 'rgba(37, 99, 235, 0.35)';
  for (let i = 0; i < 6; i += 1) {
    const ax = 120 + i * 150;
    const ay = 422;
    ctx.beginPath();
    ctx.moveTo(ax, ay - 10);
    ctx.lineTo(ax + 24, ay - 10);
    ctx.lineTo(ax + 24, ay - 18);
    ctx.lineTo(ax + 44, ay);
    ctx.lineTo(ax + 24, ay + 18);
    ctx.lineTo(ax + 24, ay + 10);
    ctx.lineTo(ax, ay + 10);
    ctx.closePath();
    ctx.fill();
  }

  // Safety walkway dashed line (front operator corridor)
  ctx.save();
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 5;
  ctx.setLineDash([18, 12]);
  ctx.strokeRect(36, 498, 952, 168);
  ctx.restore();

  // Reject zone box (under QA stage)
  ctx.fillStyle = 'rgba(239, 68, 68, 0.10)';
  ctx.fillRect(610, 514, 150, 134);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 3;
  ctx.strokeRect(610, 514, 150, 134);
  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('REJECT BIN', 636, 540);

  // WIP staging label (left front)
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('OPERATOR WALKWAY · WIP BUFFER', 58, 536);

  // Entrance / Exit floor arrows
  ctx.fillStyle = '#2563eb';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('▶ RM IN', 54, 405);
  ctx.fillStyle = '#059669';
  ctx.fillText('FG OUT ▶', 885, 405);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function createAndonTower(x, z) {
  const group = new THREE.Group();
  group.position.set(x, 0.24, z);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.03, 1.38, 8),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 })
  );
  pole.position.y = 0.69;
  group.add(pole);

  const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.05, roughness: 0.2 });
  const amberMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.05, roughness: 0.2 });
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.9, roughness: 0.2 });

  const segGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.11, 10);
  const redSeg = new THREE.Mesh(segGeo, redMat); redSeg.position.y = 1.56;
  const amberSeg = new THREE.Mesh(segGeo, amberMat); amberSeg.position.y = 1.44;
  const greenSeg = new THREE.Mesh(segGeo, greenMat); greenSeg.position.y = 1.32;
  group.add(redSeg, amberSeg, greenSeg);

  return { group, redMat, amberMat, greenMat };
}

function createTransformingItem(itemMats) {
  const g = new THREE.Group();

  // Stage 0: Raw material / wafer / produce / imported cargo
  const raw = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.12, 0.28),
    itemMats.raw
  );
  raw.position.y = 0.06;

  // Stage 1: Processed / machined / sorted / scanned part
  const machined = new THREE.Group();
  const mBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.30, 0.16, 0.26),
    itemMats.machined
  );
  mBase.position.y = 0.08;
  const mCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.20, 10),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.25 })
  );
  mCore.position.y = 0.12;
  machined.add(mBase, mCore);

  // Stage 2: Assembled / packaged sub-unit
  const assembled = new THREE.Group();
  const aBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.22, 0.28),
    itemMats.assembled
  );
  aBody.position.y = 0.11;
  const aTop = new THREE.Mesh(
    new THREE.BoxGeometry(0.20, 0.08, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.3, roughness: 0.3 })
  );
  aTop.position.y = 0.25;
  assembled.add(aBody, aTop);

  // Stage 3: Packed finished carton / cooler / antistatic tray
  const packed = new THREE.Group();
  const pBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.34), itemMats.packed);
  pBox.position.y = 0.14;
  const pTape = new THREE.Mesh(
    new THREE.BoxGeometry(0.37, 0.02, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 })
  );
  pTape.position.y = 0.285;
  packed.add(pBox, pTape);

  g.add(raw, machined, assembled, packed);
  return { group: g, raw, machined, assembled, packed };
}

export const factoryInteriorMethods = {
  buildFactoryInterior() {
    const g = this.createInteriorBase('FACTORY');

    // 1. Smart Factory Floor Zoning Plane (dynamically swapped per industry)
    this.facFloorTextures = { traditional: makeFactoryFloorTexture('traditional') };
    this.facFloorMat = new THREE.MeshStandardMaterial({
      map: this.facFloorTextures.traditional,
      roughness: 0.72,
      metalness: 0.05
    });
    const floorOverlay = new THREE.Mesh(
      new THREE.PlaneGeometry(6.3, 4.35),
      this.facFloorMat
    );
    floorOverlay.rotation.x = -Math.PI / 2;
    floorOverlay.position.set(0, 0.246, 0);
    g.add(floorOverlay);

    // Shared conveyor transforming item materials (dynamically recolored per industry)
    this.facItemMats = {
      raw: new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55, roughness: 0.32 }),
      machined: new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.35, roughness: 0.35 }),
      assembled: new THREE.MeshStandardMaterial({ color: 0x2563eb, metalness: 0.25, roughness: 0.35 }),
      packed: new THREE.MeshStandardMaterial({ color: 0xd6b07c, roughness: 0.72 })
    };

    // 2. Main Conveyor Belt with side rails & rollers
    const convFrame = new THREE.Mesh(new THREE.BoxGeometry(5.85, 0.18, 0.72), this.mats.slate);
    convFrame.position.set(0, 0.50, 0.22);
    this.addEdges(convFrame, 0.25);
    g.add(convFrame);

    const railGeo = new THREE.BoxGeometry(5.85, 0.06, 0.05);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.35 });
    [-0.14, 0.58].forEach((rz) => {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(0, 0.62, rz);
      g.add(rail);
    });
    // Conveyor legs
    const legGeo = new THREE.BoxGeometry(0.08, 0.26, 0.66);
    [-2.6, -1.3, 0, 1.3, 2.6].forEach((lx) => {
      const leg = new THREE.Mesh(legGeo, this.mats.steel);
      leg.position.set(lx, 0.36, 0.22);
      g.add(leg);
    });

    // Reset factory-specific animation collections
    this.anim.facStationXs = [...STAGE_XS];
    this.anim.facRobotArms = [];
    this.anim.facConveyorBoxes = [];
    this.anim.facOvertimeWorkers = [];
    this.anim.facAndons = [];
    this.anim.facZoneGlows = [];
    this.anim.facStageWorkers = [];
    this.anim.facStageWipPools = [];
    this.anim.facFeederLift = null;
    this.anim.facPressHead = null;
    this.anim.facPressSpark = null;
    this.anim.facAssemblyRobot = null;
    this.anim.facQaBeam = null;
    this.anim.facRejectItem = null;
    this.anim.facPackRoller = null;
    this.facMachineHits = [];

    // Helper for machine click hit-target
    const addStageHit = (stageId, x, z) => {
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(1.05, 1.65, 1.35),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hit.position.set(x, 1.05, z);
      hit.userData = { facStageId: stageId };
      g.add(hit);
      this.facMachineHits.push(hit);
    };

    // 3. Build 5 Distinct Smart Factory Machines + Andon Towers + Zone Glows
    this.facTraditionalMachines = new THREE.Group();
    g.add(this.facTraditionalMachines);
    const tm = this.facTraditionalMachines;
    const indBuilt = buildIndustryMachineSets(g, (mesh, op) => this.addEdges(mesh, op));
    this.facMachineSets = { traditional: this.facTraditionalMachines, ...indBuilt.sets };
    this.facIndustryAnimRefs = indBuilt.animRefs;

    STAGE_IDS.forEach((stageId, idx) => {
      const sx = STAGE_XS[idx];
      const accent = STAGE_COLORS[idx];

      // Bottleneck/breakdown floor glow highlight
      const glowMat = new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.0,
        depthWrite: false
      });
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 1.75), glowMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(sx, 0.252, -0.82);
      g.add(glow);
      this.anim.facZoneGlows.push({ mesh: glow, mat: glowMat, baseColor: accent });

      // Andon 3-color status tower
      const andon = createAndonTower(sx + 0.42, -1.55);
      g.add(andon.group);
      this.anim.facAndons.push(andon);

      // Hit target for 3D clicking
      addStageHit(stageId, sx, -0.82);

      // Machine-specific 3D silhouette
      if (stageId === 'INPUT') {
        // 01 INPUT: Material Hopper + Vertical Auto-Feeder Lift
        const hopper = new THREE.Mesh(
          new THREE.BoxGeometry(0.86, 0.92, 0.88),
          new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.45 })
        );
        hopper.position.set(sx, 0.70, -1.12);
        this.addEdges(hopper, 0.3);
        const rim = new THREE.Mesh(
          new THREE.BoxGeometry(0.92, 0.12, 0.94),
          new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35 })
        );
        rim.position.set(sx, 1.20, -1.12);
        // Vertical lift column + moving tray
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.1, 0.14), this.mats.steel);
        col.position.set(sx, 0.80, -0.52);
        const tray = new THREE.Mesh(
          new THREE.BoxGeometry(0.56, 0.08, 0.44),
          new THREE.MeshStandardMaterial({ color: 0x3b82f6, metalness: 0.3, roughness: 0.35 })
        );
        tray.position.set(sx, 0.65, -0.35);
        tm.add(hopper, rim, col, tray);
        this.anim.facFeederLift = tray;
      } else if (stageId === 'MACHINE') {
        // 02 MACHINE: CNC / Hydraulic Press Enclosure + Reciprocating Press Head
        const frameMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.25 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.18, 0.96), frameMat);
        body.position.set(sx, 0.83, -1.12);
        this.addEdges(body, 0.32);

        // CNC viewing window
        const win = new THREE.Mesh(
          new THREE.PlaneGeometry(0.58, 0.44),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.6 })
        );
        win.position.set(sx, 0.92, -0.635);

        // Overhead press gantry extending over conveyor
        const gantry = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 1.38), this.mats.steel);
        gantry.position.set(sx, 1.36, -0.42);
        const pressHead = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.18, 0.46, 12),
          new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.25 })
        );
        pressHead.position.set(sx, 1.06, 0.22);

        const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.0 });
        const spark = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), sparkMat);
        spark.position.set(sx, 0.76, 0.22);

        tm.add(body, win, gantry, pressHead, spark);
        this.anim.facPressHead = pressHead;
        this.anim.facPressSpark = { mesh: spark, mat: sparkMat };
      } else if (stageId === 'ASSEMBLY') {
        // 03 ASSEMBLY: Jig Table + 2-Joint Articulated Robotic Arm
        const basePedestal = new THREE.Mesh(
          new THREE.CylinderGeometry(0.30, 0.36, 0.46, 14),
          new THREE.MeshStandardMaterial({ color: 0x4f46e5, metalness: 0.35, roughness: 0.35 })
        );
        basePedestal.position.set(sx, 0.47, -1.02);
        const jigTable = new THREE.Mesh(
          new THREE.BoxGeometry(0.88, 0.42, 0.62),
          new THREE.MeshStandardMaterial({ color: 0xe0e7ff, roughness: 0.5 })
        );
        jigTable.position.set(sx, 0.45, -1.48);
        this.addEdges(jigTable, 0.25);

        const turret = new THREE.Group();
        turret.position.set(sx, 0.70, -1.02);
        const shoulder = new THREE.Group();
        const lowerArm = new THREE.Mesh(
          new THREE.BoxGeometry(0.13, 0.68, 0.13),
          new THREE.MeshStandardMaterial({ color: 0x6366f1, metalness: 0.4, roughness: 0.3 })
        );
        lowerArm.position.y = 0.34;
        shoulder.add(lowerArm);

        const elbow = new THREE.Group();
        elbow.position.y = 0.66;
        const upperArm = new THREE.Mesh(
          new THREE.BoxGeometry(0.10, 0.10, 0.72),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.4, roughness: 0.3 })
        );
        upperArm.position.z = 0.34;
        const gripper = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.14, 0.10),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
        );
        gripper.position.set(0, -0.08, 0.68);
        elbow.add(upperArm, gripper);
        shoulder.add(elbow);
        turret.add(shoulder);

        tm.add(basePedestal, jigTable, turret);
        this.anim.facAssemblyRobot = { turret, shoulder, elbow };
        this.anim.facRobotArms.push(shoulder);
      } else if (stageId === 'INSPECT') {
        // 04 INSPECT: Vision QA Arch Gantry + Laser Scan Beam + Reject Chute
        const qaMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.35, metalness: 0.25 });
        const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.18), qaMat);
        pillarL.position.set(sx, 0.82, -0.26);
        const pillarR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.18), qaMat);
        pillarR.position.set(sx, 0.82, 0.70);
        const archTop = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 1.16), qaMat);
        archTop.position.set(sx, 1.38, 0.22);
        this.addEdges(archTop, 0.3);

        // Console cabinet behind arch
        const qaCabinet = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.96, 0.64), this.mats.white);
        qaCabinet.position.set(sx, 0.72, -1.22);
        this.addEdges(qaCabinet, 0.28);

        // Laser scan plane under arch
        const beamMat = new THREE.MeshBasicMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.38,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        const beam = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.72), beamMat);
        beam.position.set(sx, 0.92, 0.22);
        beam.rotation.y = Math.PI / 2;

        // Angled Reject Chute leading forward to Reject Bin
        const chute = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.06, 0.96),
          new THREE.MeshStandardMaterial({ color: 0xfca5a5, roughness: 0.5 })
        );
        chute.position.set(sx, 0.44, 0.98);
        chute.rotation.x = 0.24;

        // Animated rejected item sliding down chute
        const rejItem = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.18, 0.24),
          new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.35 })
        );
        rejItem.visible = false;

        tm.add(pillarL, pillarR, archTop, qaCabinet, beam, chute);
        g.add(rejItem);
        this.anim.facQaBeam = { mesh: beam, mat: beamMat };
        this.anim.facRejectItem = rejItem;
      } else if (stageId === 'PACK') {
        // 05 PACK: Automated Box Sealer Tunnel + Output Pallet Rack
        const packMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.38, metalness: 0.2 });
        const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.92, 0.96), packMat);
        tunnel.position.set(sx, 0.94, 0.22);
        this.addEdges(tunnel, 0.3);

        const dispenser = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.88, 0.72), this.mats.white);
        dispenser.position.set(sx, 0.68, -1.16);
        this.addEdges(dispenser, 0.28);

        const roller = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.12, 0.76, 12),
          new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 })
        );
        roller.rotation.x = Math.PI / 2;
        roller.position.set(sx, 1.48, 0.22);

        // Finished goods pallet base at output
        const pallet = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.10, 0.86), this.mats.kraft);
        pallet.position.set(sx + 0.15, 0.29, 1.38);
        tm.add(tunnel, dispenser, roller, pallet);
        this.anim.facPackRoller = roller;
      }

      // 4. Pre-allocated per-stage WIP buffer blocks (up to 6 per stage, zero GC)
      const wipPool = [];
      const wipMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.42 });
      const wipGeo = new THREE.BoxGeometry(0.20, 0.16, 0.20);
      for (let w = 0; w < 6; w += 1) {
        const bx = sx - 0.26 + (w % 3) * 0.24;
        const by = 0.32 + Math.floor(w / 3) * 0.17;
        const bz = -0.34;
        const m = new THREE.Mesh(wipGeo, wipMat);
        m.position.set(bx, by, bz);
        m.visible = false;
        g.add(m);
        wipPool.push(m);
      }
      this.anim.facStageWipPools.push(wipPool);

      // 5. Pre-allocated dynamic workers per stage (up to 3 per stage)
      const workers = [];
      for (let k = 0; k < 3; k += 1) {
        const wMesh = this.createWorkerMesh(accent);
        const wx = sx - 0.30 + k * 0.30;
        const wz = (stageId === 'INSPECT') ? -0.52 : 1.04;
        wMesh.position.set(wx, 0.24, wz);
        wMesh.rotation.y = (stageId === 'INSPECT') ? 0 : Math.PI;
        wMesh.visible = k === 0;
        g.add(wMesh);
        workers.push(wMesh);
      }
      this.anim.facStageWorkers.push(workers);
    });

    // Legacy compatibility: bottleneck warning bulb + starvation beacon + overtime overhead light
    const warnBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    warnBulb.position.set(-1.2, 1.85, -1.12);
    const warnLight = new THREE.PointLight(0xef4444, 0.5, 6.5, 1.6);
    warnLight.position.set(-1.2, 2.0, -1.12);
    g.add(warnBulb, warnLight);
    this.anim.facWarnLight = { bulb: warnBulb, light: warnLight };

    const starveMat = new THREE.MeshStandardMaterial({
      color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.0, roughness: 0.25
    });
    const starveBulb = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), starveMat);
    starveBulb.position.set(-2.4, 1.82, -1.12);
    starveBulb.visible = false;
    g.add(starveBulb);
    this.anim.facStarveBulb = { mesh: starveBulb, mat: starveMat };

    const otLampMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 0.0, roughness: 0.2
    });
    const otLamp = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.09, 0.22), otLampMat);
    otLamp.position.set(0, 2.42, -0.2);
    otLamp.visible = false;
    g.add(otLamp);
    this.anim.facOvertimeLamp = { mesh: otLamp, mat: otLampMat };

    // 6. Conveyor Transforming Items (8 items transforming across the 5 stages)
    for (let i = 0; i < 8; i += 1) {
      const item = createTransformingItem(this.facItemMats);
      item.group.position.set(-2.65 + (i / 8) * 5.3, 0.60, 0.22);
      g.add(item.group);
      this.anim.facConveyorBoxes.push({
        mesh: item.group,
        parts: item,
        phase: i / 8
      });
    }

    g.add(this.anim.facWipGroup, this.anim.facRejectGroup);

    this.stationAnchors.FACTORY = {
      INPUT:    { label: '01 투입', pos: new THREE.Vector3(-2.4, 2.05, -1.55) },
      MACHINE:  { label: '02 가공', pos: new THREE.Vector3(-1.2, 2.15, -0.72) },
      ASSEMBLY: { label: '03 조립', pos: new THREE.Vector3( 0.0, 2.05, -1.55) },
      INSPECT:  { label: '04 검사', pos: new THREE.Vector3( 1.2, 2.15, -0.72) },
      PACK:     { label: '05 포장', pos: new THREE.Vector3( 2.4, 2.05, -1.55) }
    };
  },

  syncFactoryIndustryTheme(modelId) {
    const id = modelId || 'traditional';
    const theme = getIndustryFactoryTheme(id);
    if (this.facMachineSets) {
      Object.entries(this.facMachineSets).forEach(([key, grp]) => {
        grp.visible = key === id;
      });
    }
    if (this.facFloorMat && this.facFloorTextures) {
      if (!this.facFloorTextures[id]) {
        this.facFloorTextures[id] = makeFactoryFloorTexture(id);
      }
      if (this.facFloorMat.map !== this.facFloorTextures[id]) {
        this.facFloorMat.map = this.facFloorTextures[id];
        this.facFloorMat.needsUpdate = true;
      }
    }
    if (this.facItemMats && theme.itemColors) {
      this.facItemMats.raw.color.setHex(theme.itemColors.raw);
      this.facItemMats.machined.color.setHex(theme.itemColors.machined);
      this.facItemMats.assembled.color.setHex(theme.itemColors.assembled);
      this.facItemMats.packed.color.setHex(theme.itemColors.packed);
    }
    // Recolor factory workers' coats per industry (e.g. white cleanroom suits, cyan cold suits)
    if (this.anim.facStageWorkers) {
      this.anim.facStageWorkers.forEach((workers, idx) => {
        const coatHex = theme.workerCoat !== null ? theme.workerCoat : STAGE_COLORS[idx];
        workers.forEach((w) => {
          const torso = w.children && w.children[0];
          if (torso && torso.material && torso.material.color) {
            torso.material.color.setHex(coatHex);
          }
        });
      });
    }
  },

  syncFactoryVisualState(state) {
    this.syncFactoryIndustryTheme(state.modelId);
    const fm = state.facMetrics;
    const stages = (fm.processOpen && Array.isArray(fm.stages) && fm.stages.length === 5) ? fm.stages : null;

    // Update per-stage WIP buffer stacks & dynamic worker count
    for (let i = 0; i < 5; i += 1) {
      const wipPool = this.anim.facStageWipPools[i] || [];
      const workers = this.anim.facStageWorkers[i] || [];

      let wipCount = 0;
      let workerCount = fm.overtime ? 2 : 1;
      if (stages) {
        const st = stages[i];
        wipCount = i === 0
          ? Math.min(6, Math.round((fm.rmStock || 0) / 20))
          : Math.min(6, Math.ceil((st.wip || 0) / 5));
        workerCount = st.workers <= 0 ? 0 : Math.min(3, Math.max(1, Math.ceil(st.workers / 3)));
      } else {
        wipCount = i === 1 ? Math.min(6, Math.round((fm.wip || 0) / 6)) : 0;
      }

      for (let w = 0; w < wipPool.length; w += 1) {
        wipPool[w].visible = w < wipCount;
      }
      for (let k = 0; k < workers.length; k += 1) {
        workers[k].visible = k < workerCount;
      }
    }
  },

  animateFactoryInterior(simState, timeSec, dt, runMult) {
    const fm = simState.facMetrics;
    const stages = (fm.processOpen && Array.isArray(fm.stages) && fm.stages.length === 5) ? fm.stages : null;
    const isStarved = fm.starvationLast > 0 || (simState.turn > 0 && fm.lastProd === 0);

    if (this.anim.facStarveBulb) {
      this.anim.facStarveBulb.mesh.visible = isStarved;
      if (isStarved) {
        this.anim.facStarveBulb.mat.emissiveIntensity = 0.7 + 1.8 * (0.5 + 0.5 * Math.sin(timeSec * 9.0));
      }
    }

    const downIdx = stages ? stages.findIndex((s) => s.downThisTurn) : -1;
    const lineDown = downIdx >= 0;
    const speedBoost = isStarved ? 0.12 : (lineDown ? 0.25 : (fm.overtime ? 1.35 : 1.0));
    const animRate = speedBoost * Math.max(0.5, runMult);

    // 1. Transforming items along conveyor
    this.anim.facConveyorBoxes.forEach((b) => {
      const u = (b.phase + timeSec * 0.20 * animRate) % 1;
      const x = -2.65 + u * 5.3;
      b.mesh.position.x = x;

      // Hide items downstream of a broken machine to visualize starvation
      if (lineDown && x > STAGE_XS[downIdx] + 0.25) {
        b.mesh.visible = false;
        return;
      }
      b.mesh.visible = true;

      if (b.parts) {
        const isRaw = x < -1.2;
        const isMachined = x >= -1.2 && x < 0.0;
        const isAssembled = x >= 0.0 && x < 1.9;
        const isPacked = x >= 1.9;
        b.parts.raw.visible = isRaw;
        b.parts.machined.visible = isMachined;
        b.parts.assembled.visible = isAssembled;
        b.parts.packed.visible = isPacked;
      }
    });

    // 2. Machine-specific mechanical animations (per active industry model)
    const stageSpeed = (idx) => {
      if (!stages) return animRate;
      const st = stages[idx];
      if (st.downThisTurn || st.workers <= 0) return 0;
      return animRate * Math.max(0.4, st.speed || 1);
    };

    const activeModel = simState.modelId || 'traditional';
    if (activeModel !== 'traditional' && this.facIndustryAnimRefs) {
      animateIndustryMachineSet(activeModel, this.facIndustryAnimRefs, timeSec, dt, stageSpeed);
    } else {
      // 01 INPUT: feeder lift
      if (this.anim.facFeederLift) {
        const s0 = stageSpeed(0);
        this.anim.facFeederLift.position.y = 0.56 + Math.sin(timeSec * 2.8 * s0) * 0.16;
      }

      // 02 MACHINE: hydraulic press stamping + work spark
      if (this.anim.facPressHead) {
        const s1 = stageSpeed(1);
        const stamp = Math.pow(0.5 + 0.5 * Math.sin(timeSec * 5.2 * s1), 3);
        this.anim.facPressHead.position.y = 1.12 - stamp * 0.28;
        if (this.anim.facPressSpark) {
          this.anim.facPressSpark.mat.opacity = (s1 > 0 && stamp > 0.85) ? 0.85 : 0.0;
        }
      }

      // 03 ASSEMBLY: 2-joint robotic arm pick & place
      if (this.anim.facAssemblyRobot) {
        const s2 = stageSpeed(2);
        const r = this.anim.facAssemblyRobot;
        r.turret.rotation.y = Math.sin(timeSec * 2.2 * s2) * 0.42;
        r.shoulder.rotation.x = 0.22 + Math.sin(timeSec * 4.4 * s2) * 0.24;
        r.elbow.rotation.x = 0.35 - Math.sin(timeSec * 4.4 * s2) * 0.22;
      }

      // 05 PACK: tape roller spin
      if (this.anim.facPackRoller) {
        this.anim.facPackRoller.rotation.z -= dt * 4.5 * stageSpeed(4);
      }
    }

    // 04 INSPECT: QA laser scan beam & animated defect rejection down chute
    const openInspect = stages ? stages[3] : null;
    const hasDefects = openInspect
      ? (openInspect.lastDefects > 0 || (openInspect.defectRate || 0) > 0.02)
      : (100 - fm.baseQ) > 2;
    const rejCycle = (timeSec * 0.55 * Math.max(0.3, stageSpeed(3))) % 1;
    const ejectingNow = hasDefects && stageSpeed(3) > 0 && rejCycle < 0.48;

    if (this.anim.facQaBeam && activeModel === 'traditional') {
      this.anim.facQaBeam.mat.color.setHex(ejectingNow ? 0xef4444 : 0x10b981);
      this.anim.facQaBeam.mat.opacity = stageSpeed(3) > 0 ? (0.28 + 0.22 * Math.sin(timeSec * 12)) : 0.08;
    }
    if (this.anim.facRejectItem) {
      this.anim.facRejectItem.visible = ejectingNow;
      if (ejectingNow) {
        const p = rejCycle / 0.48;
        this.anim.facRejectItem.position.set(STAGE_XS[3], 0.62 - p * 0.24, 0.36 + p * 1.05);
      }
    }

    // 3. Per-stage Andon 3-color towers, floor glow & worker motion
    for (let i = 0; i < 5; i += 1) {
      const andon = this.anim.facAndons[i];
      const glow = this.anim.facZoneGlows[i];
      const workers = this.anim.facStageWorkers[i] || [];
      const st = stages ? stages[i] : null;

      const isDown = Boolean(st && st.downThisTurn);
      const isBottleneck = Boolean(st && !isDown && fm.openBottleneckId === st.id);
      const isIdle = Boolean(isStarved || (st && st.workers <= 0));

      if (andon) {
        const blink = 0.5 + 0.5 * Math.sin(timeSec * 9.5);
        andon.redMat.emissiveIntensity = isDown ? (0.5 + 1.8 * blink) : 0.04;
        andon.amberMat.emissiveIntensity = (!isDown && (isBottleneck || isIdle)) ? (0.6 + 0.8 * blink) : 0.04;
        andon.greenMat.emissiveIntensity = (!isDown && !isIdle) ? 0.95 : 0.04;
      }

      if (glow) {
        if (isDown) {
          glow.mat.color.setHex(0xef4444);
          glow.mat.opacity = 0.16 + 0.14 * Math.sin(timeSec * 8.0);
        } else if (isBottleneck) {
          glow.mat.color.setHex(0xf59e0b);
          glow.mat.opacity = 0.14 + 0.08 * Math.sin(timeSec * 4.0);
        } else {
          glow.mat.color.setHex(glow.baseColor);
          glow.mat.opacity = 0.04;
        }
      }

      const wSpeed = stageSpeed(i);
      workers.forEach((w, k) => {
        if (!w.visible) return;
        const bob = isDown
          ? Math.sin(timeSec * 9.0 + k) * 0.04
          : Math.sin(timeSec * 4.0 * wSpeed + i + k) * 0.015;
        w.position.y = 0.24 + Math.abs(bob);
      });
    }

    // 4. Legacy bottleneck point light positioning
    if (this.anim.facWarnLight) {
      let warnIdx = 1;
      if (stages) {
        const found = stages.findIndex((s) => s.id === (lineDown ? stages[downIdx].id : fm.openBottleneckId));
        if (found >= 0) warnIdx = found;
        const pulse = 0.5 + 0.5 * Math.sin(timeSec * (lineDown ? 9 : 3));
        this.anim.facWarnLight.light.intensity = lineDown ? (1.4 * pulse) : (0.35 * pulse);
      } else {
        const freq = 2.5 + fm.setupLossPct * 0.38;
        const pulse = 0.5 + 0.5 * Math.sin(timeSec * freq);
        this.anim.facWarnLight.light.intensity = (0.3 + fm.setupLossPct * 0.09) * pulse;
      }
      const x = STAGE_XS[warnIdx];
      this.anim.facWarnLight.bulb.position.x = x;
      this.anim.facWarnLight.light.position.x = x;
    }
  }
};
