// 00 원자재 터미널, 01 공급자, 03 물류센터(DC), 04 도매상, 05 소매상 내부의
// 업종별 동적 바닥 존 텍스처, 전용 3D 설비 및 고유 작동 애니메이션, 그리고 도매 생략(바이패스) 내부 변화를 담당합니다.

import { getIndustryNodeInteriorMeta } from '../config.js';
import { isNodeBypassed } from '../engine/simulation.js';

const THREE = globalThis.THREE;

const OTHER_NODES = ['RAW_TERMINAL', 'SUPPLIER', 'DISTRIBUTOR', 'WHOLESALER', 'RETAILER'];

function makeNodeFloorTexture(nodeId, modelId, whBypassed) {
  const meta = getIndustryNodeInteriorMeta(nodeId, modelId);
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = meta.bg || '#f8fafc';
  ctx.fillRect(0, 0, c.width, c.height);

  // Clean tile grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= c.width; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, c.height); ctx.stroke();
  }
  for (let y = 0; y <= c.height; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke();
  }

  // Top dark industry banner
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(36, 16, 696, 30);
  ctx.fillStyle = modelId === 'coldchain' ? '#38bdf8'
    : (modelId === 'd2c' ? '#818cf8'
      : (modelId === 'b2b_mto' ? '#fbbf24'
        : (modelId === 'global_import' ? '#fb923c' : '#94a3b8')));
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(meta.banner || nodeId, 50, 36);

  // Safety walkway border
  ctx.save();
  ctx.strokeStyle = modelId === 'coldchain' ? '#06b6d4'
    : (modelId === 'd2c' ? '#6366f1'
      : (modelId === 'b2b_mto' ? '#f59e0b' : '#eab308'));
  ctx.lineWidth = 4;
  ctx.setLineDash([16, 10]);
  ctx.strokeRect(28, 56, 712, 428);
  ctx.restore();

  // Direct Express Lane floor marking inside DC or Retailer when WHOLESALER is bypassed
  if (whBypassed && (nodeId === 'DISTRIBUTOR' || nodeId === 'RETAILER')) {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.14)';
    ctx.fillRect(540, 70, 175, 396);
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 3;
    ctx.strokeRect(540, 70, 175, 396);
    ctx.fillStyle = '#0284c7';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(nodeId === 'DISTRIBUTOR' ? 'DIRECT EXPRESS' : 'FC DIRECT IN', 560, 96);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

export const nodeIndustryInteriorMethods = {
  buildAllNodeIndustryInteriors() {
    this.nodeFloorMats = {};
    this.nodeFloorTextures = {};
    this.nodeInteriorSets = {};
    this.nodeInteriorAnim = {
      supColdFans: [],
      supB2bScanner: null,
      supImportBeacon: null,
      dcD2cAgvs: [],
      dcColdFans: [],
      dcColdCurtain: null,
      dcB2bScanner: null,
      dcExpressChevrons: [],
      whColdFan: null,
      whB2bScanner: null,
      retD2cBelt: null,
      retB2bBeacon: null,
      rawImportBeam: null,
      rawColdSensor: null
    };
    this.bypassInteriorOverlays = { DISTRIBUTOR: null, RETAILER: null };

    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.3 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.25 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 });

    // 1. Add dynamic floor overlay plane to each of the other interiors (DISTRIBUTOR uses dcInterior.js 5-zone floor)
    OTHER_NODES.forEach((nodeId) => {
      const parent = this.interiors && this.interiors[nodeId];
      if (!parent) return;
      this.nodeInteriorSets[nodeId] = {};
      if (nodeId === 'DISTRIBUTOR') return;
      const initTex = makeNodeFloorTexture(nodeId, 'traditional', false);
      this.nodeFloorTextures[`${nodeId}|traditional|0`] = initTex;
      const mat = new THREE.MeshStandardMaterial({ map: initTex, roughness: 0.78, metalness: 0.04 });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 4.25), mat);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(0, 0.246, 0);
      parent.add(plane);
      this.nodeFloorMats[nodeId] = mat;
    });

    const makeSet = (nodeId, modelId) => {
      const parent = this.interiors && this.interiors[nodeId];
      if (!parent) return null;
      const g = new THREE.Group();
      g.visible = false;
      parent.add(g);
      this.nodeInteriorSets[nodeId][modelId] = g;
      return g;
    };

    // -----------------------------------------------------------------------
    // 00. RAW_TERMINAL industry interiors
    // -----------------------------------------------------------------------
    const rawImport = makeSet('RAW_TERMINAL', 'global_import');
    if (rawImport) {
      const arch = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.24, 0.45), new THREE.MeshStandardMaterial({ color: 0x1d4ed8 }));
      arch.position.set(-1.1, 1.65, 0.1);
      const beamMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.2), beamMat);
      beam.position.set(-1.1, 0.95, 0.1);
      rawImport.add(arch, beam);
      this.nodeInteriorAnim.rawImportBeam = { mesh: beam, mat: beamMat };
    }
    const rawCold = makeSet('RAW_TERMINAL', 'coldchain');
    if (rawCold) {
      const sensorMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x38bdf8, emissiveIntensity: 0.8 });
      const arch = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.22, 0.35), sensorMat);
      arch.position.set(-1.1, 1.62, 0.1);
      rawCold.add(arch);
      this.nodeInteriorAnim.rawColdSensor = sensorMat;
    }
    const rawB2b = makeSet('RAW_TERMINAL', 'b2b_mto');
    if (rawB2b) {
      const airlock = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 1.4, 0.5),
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.42 })
      );
      airlock.position.set(-1.1, 0.96, 0.1);
      rawB2b.add(airlock);
    }

    // -----------------------------------------------------------------------
    // 01. SUPPLIER industry interiors
    // -----------------------------------------------------------------------
    const supCold = makeSet('SUPPLIER', 'coldchain');
    if (supCold) {
      const colors = [0x22c55e, 0xf97316, 0x84cc16];
      const cGeo = new THREE.BoxGeometry(0.42, 0.28, 0.36);
      for (let i = 0; i < 6; i += 1) {
        const m = new THREE.Mesh(cGeo, new THREE.MeshStandardMaterial({ color: colors[i % 3], roughness: 0.5 }));
        m.position.set(-2.2 + (i % 3) * 0.52, 0.42 + Math.floor(i / 3) * 0.30, 1.15);
        supCold.add(m);
      }
      // Dual pre-cooling evaporator fans on back wall
      [-1.1, 1.1].forEach((fx) => {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.56, 0.32), new THREE.MeshStandardMaterial({ color: 0xe0f2fe }));
        box.position.set(fx, 1.65, -1.78);
        const fan = new THREE.Group();
        fan.position.set(fx, 1.65, -1.60);
        fan.add(
          new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.04), steelMat),
          new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.04), steelMat)
        );
        supCold.add(box, fan);
        this.nodeInteriorAnim.supColdFans.push(fan);
      });
    }
    const supB2b = makeSet('SUPPLIER', 'b2b_mto');
    if (supB2b) {
      const canGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.88, 12);
      for (let i = 0; i < 4; i += 1) {
        const can = new THREE.Mesh(canGeo, silverMat);
        can.position.set(-1.6 + i * 0.55, 0.68, 1.15);
        supB2b.add(can);
      }
      const scanner = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.08, 1.1),
        new THREE.MeshBasicMaterial({ color: 0xa855f7 })
      );
      scanner.position.set(-0.7, 1.25, 1.15);
      supB2b.add(scanner);
      this.nodeInteriorAnim.supB2bScanner = scanner;
    }
    const supImport = makeSet('SUPPLIER', 'global_import');
    if (supImport) {
      const cols = [0xdc2626, 0x0284c7, 0xea580c];
      const boxGeo = new THREE.BoxGeometry(0.9, 0.6, 0.5);
      cols.forEach((hex, idx) => {
        const c = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.5 }));
        c.position.set(-1.6 + idx * 1.1, 0.56, 1.22);
        this.addEdges(c, 0.25);
        supImport.add(c);
      });
      const bMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xf97316, emissiveIntensity: 0.8 });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), bMat);
      beacon.position.set(2.2, 1.55, 1.22);
      supImport.add(beacon);
      this.nodeInteriorAnim.supImportBeacon = bMat;
    }

    // -----------------------------------------------------------------------
    // 03. DISTRIBUTOR (DC) industry interiors + Direct Bypass Lane
    // -----------------------------------------------------------------------
    const dcD2c = makeSet('DISTRIBUTOR', 'd2c');
    if (dcD2c) {
      const trackMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      [-0.4, 0.65, 1.7].forEach((tx) => {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 3.6), trackMat);
        strip.position.set(tx, 0.26, 0);
        dcD2c.add(strip);
      });
      // 2 autonomous glowing Kiva-style AGV bots
      [-0.4, 0.65].forEach((ax, idx) => {
        const agv = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.46), new THREE.MeshStandardMaterial({ color: 0x4f46e5 }));
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.48), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        led.position.y = 0.09;
        const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.32), new THREE.MeshStandardMaterial({ color: 0xd6b07c }));
        parcel.position.y = 0.20;
        agv.add(body, led, parcel);
        agv.position.set(ax, 0.34, 0);
        dcD2c.add(agv);
        this.nodeInteriorAnim.dcD2cAgvs.push({ mesh: agv, phase: idx * 0.5 });
      });
    }
    const dcCold = makeSet('DISTRIBUTOR', 'coldchain');
    if (dcCold) {
      const curtainMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32, side: THREE.DoubleSide });
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 1.85), curtainMat);
      curtain.rotation.y = Math.PI / 2;
      curtain.position.set(-0.2, 1.18, 0);
      dcCold.add(curtain);
      this.nodeInteriorAnim.dcColdCurtain = curtainMat;

      [-1.2, 1.2].forEach((fz) => {
        const fan = new THREE.Group();
        fan.position.set(2.4, 1.75, fz);
        fan.add(
          new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 0.09), steelMat),
          new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.48), steelMat)
        );
        dcCold.add(fan);
        this.nodeInteriorAnim.dcColdFans.push(fan);
      });
    }
    const dcB2b = makeSet('DISTRIBUTOR', 'b2b_mto');
    if (dcB2b) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.10, 0.12), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
      bar.position.set(0.8, 1.68, 0);
      dcB2b.add(bar);
      this.nodeInteriorAnim.dcB2bScanner = bar;
    }

    if (this.interiors && this.interiors.DISTRIBUTOR) {
      const exp = new THREE.Group();
      for (let i = 0; i < 4; i += 1) {
        const chevMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 });
        const chev = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.14), chevMat);
        chev.position.set(2.15, 0.27, -1.2 + i * 0.85);
        exp.add(chev);
        this.nodeInteriorAnim.dcExpressChevrons.push({ mat: chevMat, idx: i });
      }
      exp.visible = false;
      this.interiors.DISTRIBUTOR.add(exp);
      this.bypassInteriorOverlays.DISTRIBUTOR = exp;
    }

    // -----------------------------------------------------------------------
    // 04. WHOLESALER industry interiors
    // -----------------------------------------------------------------------
    const whCold = makeSet('WHOLESALER', 'coldchain');
    if (whCold) {
      const table = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 0.8), silverMat);
      table.position.set(0.2, 0.52, -1.1);
      const fan = new THREE.Group();
      fan.position.set(0.2, 1.68, -1.78);
      fan.add(
        new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.05), steelMat),
        new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.05), steelMat)
      );
      whCold.add(table, fan);
      this.nodeInteriorAnim.whColdFan = fan;
    }
    const whB2b = makeSet('WHOLESALER', 'b2b_mto');
    if (whB2b) {
      const scan = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 2.2), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
      scan.position.set(0, 1.62, 0);
      whB2b.add(scan);
      this.nodeInteriorAnim.whB2bScanner = scan;
    }
    const whImport = makeSet('WHOLESALER', 'global_import');
    if (whImport) {
      const cols = [0x0284c7, 0xf97316, 0x10b981];
      cols.forEach((hex, i) => {
        const bay = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.72), new THREE.MeshStandardMaterial({ color: hex, transparent: true, opacity: 0.42 }));
        bay.position.set(-1.3 + i * 1.3, 0.68, -1.25);
        this.addEdges(bay, 0.5);
        whImport.add(bay);
      });
    }

    // -----------------------------------------------------------------------
    // 05. RETAILER industry interiors + FC Direct Receiving Overlay
    // -----------------------------------------------------------------------
    const retD2c = makeSet('RETAILER', 'd2c');
    if (retD2c) {
      const deskMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.45 });
      const toteMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 });
      [-0.6, 0.8].forEach((dx) => {
        const desk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.58, 0.62), deskMat);
        desk.position.set(dx, 0.54, 1.15);
        const tote = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.34), toteMat);
        tote.position.set(dx, 0.95, 1.15);
        retD2c.add(desk, tote);
      });
      const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.32), new THREE.MeshStandardMaterial({ color: 0x6366f1 }));
      parcel.position.set(-0.8, 0.95, 1.15);
      retD2c.add(parcel);
      this.nodeInteriorAnim.retD2cBelt = parcel;
    }
    const retCold = makeSet('RETAILER', 'coldchain');
    if (retCold) {
      const glassMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.46, roughness: 0.12 });
      [-0.4, 1.4].forEach((cx) => {
        const glass = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.25, 2.5), glassMat);
        glass.position.set(cx, 0.92, -0.45);
        retCold.add(glass);
      });
    }
    const retB2b = makeSet('RETAILER', 'b2b_mto');
    if (retB2b) {
      const desk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.72, 0.75), darkMat);
      desk.position.set(0.4, 0.60, 1.25);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.08, 0.77), new THREE.MeshStandardMaterial({ color: 0xf59e0b }));
      stripe.position.set(0.4, 0.98, 1.25);
      const bMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.8 });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), bMat);
      beacon.position.set(1.4, 1.18, 1.25);
      retB2b.add(desk, stripe, beacon);
      this.nodeInteriorAnim.retB2bBeacon = bMat;
    }

    if (this.interiors && this.interiors.RETAILER) {
      const fcIn = new THREE.Group();
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.14, 1.2),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.4 })
      );
      pad.position.set(2.1, 0.31, 1.1);
      fcIn.add(pad);
      fcIn.visible = false;
      this.interiors.RETAILER.add(fcIn);
      this.bypassInteriorOverlays.RETAILER = fcIn;
    }
  },

  syncAllNodeIndustryInteriors(state) {
    const modelId = state.modelId || 'traditional';
    const whBypassed = isNodeBypassed('WHOLESALER');

    // 1. Swap dynamic floor textures per (nodeId, modelId, whBypassed)
    OTHER_NODES.forEach((nodeId) => {
      const mat = this.nodeFloorMats && this.nodeFloorMats[nodeId];
      if (mat) {
        const key = `${nodeId}|${modelId}|${whBypassed ? 1 : 0}`;
        if (!this.nodeFloorTextures[key]) {
          this.nodeFloorTextures[key] = makeNodeFloorTexture(nodeId, modelId, whBypassed);
        }
        if (mat.map !== this.nodeFloorTextures[key]) {
          mat.map = this.nodeFloorTextures[key];
          mat.needsUpdate = true;
        }
      }
      const sets = this.nodeInteriorSets && this.nodeInteriorSets[nodeId];
      if (sets) {
        Object.entries(sets).forEach(([mId, grp]) => {
          grp.visible = mId === modelId;
        });
      }
    });

    if (this.bypassInteriorOverlays) {
      if (this.bypassInteriorOverlays.DISTRIBUTOR) this.bypassInteriorOverlays.DISTRIBUTOR.visible = whBypassed;
      if (this.bypassInteriorOverlays.RETAILER) this.bypassInteriorOverlays.RETAILER.visible = whBypassed;
    }
  },

  animateNodeIndustryInteriors(state, timeSec, dt, runMult) {
    const focused = state.focusedInteriorId;
    if (!focused || focused === 'FACTORY' || !this.nodeInteriorAnim) return;
    const modelId = state.modelId || 'traditional';
    const rate = Math.max(0.45, runMult);
    const a = this.nodeInteriorAnim;

    if (focused === 'RAW_TERMINAL') {
      if (modelId === 'global_import' && a.rawImportBeam) {
        a.rawImportBeam.mesh.position.z = 0.1 + Math.sin(timeSec * 3.2 * rate) * 0.45;
        a.rawImportBeam.mat.opacity = 0.3 + 0.3 * Math.sin(timeSec * 9);
      }
      if (modelId === 'coldchain' && a.rawColdSensor) {
        a.rawColdSensor.emissiveIntensity = 0.5 + 0.6 * Math.sin(timeSec * 5);
      }
    } else if (focused === 'SUPPLIER') {
      if (modelId === 'coldchain') {
        a.supColdFans.forEach((f, i) => { f.rotation.z += dt * (6.5 + i) * rate; });
      } else if (modelId === 'b2b_mto' && a.supB2bScanner) {
        a.supB2bScanner.position.x = -0.8 + Math.sin(timeSec * 2.5 * rate) * 0.9;
      } else if (modelId === 'global_import' && a.supImportBeacon) {
        a.supImportBeacon.emissiveIntensity = 0.5 + 1.0 * (0.5 + 0.5 * Math.sin(timeSec * 6));
      }
    } else if (focused === 'DISTRIBUTOR') {
      if (modelId === 'd2c') {
        a.dcD2cAgvs.forEach((agv) => {
          agv.mesh.position.z = Math.sin(timeSec * 1.8 * rate + agv.phase * Math.PI * 2) * 1.45;
        });
      } else if (modelId === 'coldchain') {
        a.dcColdFans.forEach((f, i) => { f.rotation.x += dt * (6.0 + i) * rate; });
        if (a.dcColdCurtain) a.dcColdCurtain.opacity = 0.24 + 0.14 * Math.sin(timeSec * 4.5);
      } else if (modelId === 'b2b_mto' && a.dcB2bScanner) {
        a.dcB2bScanner.position.z = Math.sin(timeSec * 2.0 * rate) * 1.5;
      }
      if (isNodeBypassed('WHOLESALER')) {
        a.dcExpressChevrons.forEach((c) => {
          c.mat.opacity = 0.25 + 0.7 * (0.5 + 0.5 * Math.sin(timeSec * 7.5 - c.idx * 1.1));
        });
      }
    } else if (focused === 'WHOLESALER') {
      if (modelId === 'coldchain' && a.whColdFan) {
        a.whColdFan.rotation.z += dt * 7.0 * rate;
      } else if (modelId === 'b2b_mto' && a.whB2bScanner) {
        a.whB2bScanner.position.x = Math.sin(timeSec * 2.2 * rate) * 1.6;
      }
    } else if (focused === 'RETAILER') {
      if (modelId === 'd2c' && a.retD2cBelt) {
        a.retD2cBelt.position.x = -0.9 + ((timeSec * 0.45 * rate) % 1) * 2.1;
      } else if (modelId === 'b2b_mto' && a.retB2bBeacon) {
        a.retB2bBeacon.emissiveIntensity = 0.4 + 1.2 * (0.5 + 0.5 * Math.sin(timeSec * 6.5));
      }
    }
  }
};
