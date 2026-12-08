// 심즈(The Sims) · 타이쿤 감성 3D 연출 모듈:
// 1) 실시간 3D 플로팅 이벤트 말풍선 (이탈·고장·보관초과·대량출고·로켓배송)
// 2) 턴 연동 정교한 주야간(아침·낮·노을·밤) 사이클 & 태양 궤적 + 원자재 교란 시 폭풍우 빗방울 파티클
// 3) 건물 성장/업그레이드 외형 (특근 증축·DC 자동화 메자닌·공급자 3호 사일로·소매 드론패드)
// 4) 살아 움직이는 야외 순찰 작업자 동선

import { NODE_META, formatSimClock } from '../config.js';
import { isNodeBypassed } from '../engine/simulation.js';
import {
  playBreakdownAlert,
  playStockoutAlert,
  playStorageOverflowAlert,
  playShipDispatch,
  playSuccess,
  playDawnChime
} from '../ui/soundFx.js';

const THREE = globalThis.THREE;

const DAY_SKY_HEX = {
  traditional: 0xf1f5f9,
  d2c: 0xeef2ff,
  coldchain: 0xecfeff,
  b2b_mto: 0xe2e8f0,
  global_import: 0xe0f2fe
};

function sampleClockKeyframes(hourFloat, daySkyHex) {
  const frames = [
    { h: 0.0,  sky: 0x091021, sun: 0x93c5fd, hemiSky: 0x1e293b, hemiGnd: 0x0f172a, dirInt: 0.28, hemiInt: 0.30, exp: 0.88, night: 1.0 },
    { h: 5.0,  sky: 0x172554, sun: 0x93c5fd, hemiSky: 0x334155, hemiGnd: 0x1e1b4b, dirInt: 0.34, hemiInt: 0.36, exp: 0.90, night: 0.85 },
    { h: 6.25, sky: 0xfecdd3, sun: 0xfb923c, hemiSky: 0xfde68a, hemiGnd: 0x7c2d12, dirInt: 0.72, hemiInt: 0.62, exp: 0.98, night: 0.30 },
    { h: 7.5,  sky: 0xdbeafe, sun: 0xfef3c7, hemiSky: 0xe0f2fe, hemiGnd: 0x64748b, dirInt: 0.92, hemiInt: 0.78, exp: 1.04, night: 0.05 },
    { h: 12.5, sky: daySkyHex, sun: 0xfffbeb, hemiSky: 0xffffff, hemiGnd: 0x94a3b8, dirInt: 1.08, hemiInt: 0.88, exp: 1.07, night: 0.0 },
    { h: 16.75, sky: 0xfed7aa, sun: 0xfb923c, hemiSky: 0xfdba74, hemiGnd: 0x78350f, dirInt: 0.86, hemiInt: 0.68, exp: 1.01, night: 0.18 },
    { h: 18.25, sky: 0xfb7185, sun: 0xf97316, hemiSky: 0xfda4af, hemiGnd: 0x4c1d95, dirInt: 0.56, hemiInt: 0.48, exp: 0.94, night: 0.52 },
    { h: 19.75, sky: 0x1e1b4b, sun: 0x818cf8, hemiSky: 0x312e81, hemiGnd: 0x0f172a, dirInt: 0.36, hemiInt: 0.36, exp: 0.90, night: 0.85 },
    { h: 21.5, sky: 0x091021, sun: 0x93c5fd, hemiSky: 0x1e293b, hemiGnd: 0x0f172a, dirInt: 0.28, hemiInt: 0.30, exp: 0.88, night: 1.0 },
    { h: 24.0, sky: 0x091021, sun: 0x93c5fd, hemiSky: 0x1e293b, hemiGnd: 0x0f172a, dirInt: 0.28, hemiInt: 0.30, exp: 0.88, night: 1.0 }
  ];

  const h = Math.max(0, Math.min(24, hourFloat));
  for (let i = 0; i < frames.length - 1; i += 1) {
    const a = frames[i];
    const b = frames[i + 1];
    if (h >= a.h && h <= b.h) {
      const span = Math.max(1e-5, b.h - a.h);
      const t = (h - a.h) / span;
      return {
        a,
        b,
        t,
        dirInt: a.dirInt + (b.dirInt - a.dirInt) * t,
        hemiInt: a.hemiInt + (b.hemiInt - a.hemiInt) * t,
        exp: a.exp + (b.exp - a.exp) * t,
        night: a.night + (b.night - a.night) * t
      };
    }
  }
  const last = frames[frames.length - 1];
  return { a: last, b: last, t: 0, dirInt: last.dirInt, hemiInt: last.hemiInt, exp: last.exp, night: last.night };
}

export const simsEffectMethods = {
  buildSimsEffects() {
    this.autoTimeCycle = false;
    this.floatingPopups = [];
    this.upgradeProps = {};
    this.patrolWorkers = [];
    this._lastPopupTurn = 0;
    this._smoothClockTurn = 0;
    this._lastClockDay = 1;
    this._skyA = new THREE.Color();
    this._skyB = new THREE.Color();
    this._sunA = new THREE.Color();
    this._sunB = new THREE.Color();
    this._hemiSkyA = new THREE.Color();
    this._hemiSkyB = new THREE.Color();
    this._hemiGndA = new THREE.Color();
    this._hemiGndB = new THREE.Color();
    this._stormColor = new THREE.Color();

    // Sun Orb + Glow Halo (visible during daytime / sunrise / sunset)
    this.sunOrb = new THREE.Group();
    this.sunCoreMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const sunCore = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 16), this.sunCoreMat);
    const sunHalo = new THREE.Mesh(
      new THREE.SphereGeometry(4.0, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.28, depthWrite: false })
    );
    this.sunOrb.add(sunCore, sunHalo);
    this.sunOrb.visible = false;
    this.scene.add(this.sunOrb);

    // Moon Orb + Pale Halo (visible during night)
    this.moonOrb = new THREE.Group();
    const moonCore = new THREE.Mesh(
      new THREE.SphereGeometry(1.7, 18, 14),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
    );
    const moonHalo = new THREE.Mesh(
      new THREE.SphereGeometry(3.1, 18, 14),
      new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.22, depthWrite: false })
    );
    this.moonOrb.add(moonCore, moonHalo);
    this.moonOrb.visible = false;
    this.scene.add(this.moonOrb);

    // Starfield Dome (twinkling stars at night)
    const starCount = 220;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      starPos[i * 3] = (Math.random() - 0.5) * 150;
      starPos[i * 3 + 1] = 26 + Math.random() * 32;
      starPos[i * 3 + 2] = -65 + Math.random() * 90;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starFieldMat = new THREE.PointsMaterial({
      color: 0xe0f2fe,
      size: 0.42,
      transparent: true,
      opacity: 0.0,
      depthWrite: false
    });
    this.starField = new THREE.Points(starGeo, this.starFieldMat);
    this.starField.visible = false;
    this.scene.add(this.starField);

    // 1. Storm Rain Particle System (active when simState.disruption is ON)
    const rainCount = 340;
    const positions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 68;
      positions[i * 3 + 1] = Math.random() * 24;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 42;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0x93c5fd,
      size: 0.24,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    this.rainParticles = new THREE.Points(rainGeo, rainMat);
    this.rainParticles.visible = false;
    this.scene.add(this.rainParticles);

    // 2. Tycoon Building Upgrade / Expansion Props
    const supUp = new THREE.Group();
    const sPos = NODE_META.SUPPLIER.pos;
    const s3 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 3.6, 14),
      new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.55, roughness: 0.3 })
    );
    s3.position.set(sPos.x - 2.3, 1.95, sPos.z + 2.15);
    const s3Cap = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.52, 14), new THREE.MeshStandardMaterial({ color: 0xf59e0b }));
    s3Cap.position.set(sPos.x - 2.3, 4.0, sPos.z + 2.15);
    supUp.add(s3, s3Cap);
    supUp.visible = false;
    this.scene.add(supUp);
    this.upgradeProps.SUPPLIER = supUp;

    const facUp = new THREE.Group();
    const fPos = NODE_META.FACTORY.pos;
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 1.65, 2.6),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.42 })
    );
    wing.position.set(fPos.x + 3.9, 0.98, fPos.z - 0.4);
    this.addEdges(wing, 0.35);
    const floodBar = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.14, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 1.4 })
    );
    floodBar.position.set(fPos.x, 3.08, fPos.z + 2.25);
    facUp.add(wing, floodBar);
    facUp.visible = false;
    this.scene.add(facUp);
    this.upgradeProps.FACTORY = facUp;

    const dcUp = new THREE.Group();
    const dPos = NODE_META.DISTRIBUTOR.pos;
    const mezz = new THREE.Mesh(
      new THREE.BoxGeometry(4.6, 0.82, 2.8),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.2 })
    );
    mezz.position.set(dPos.x, 3.68, dPos.z);
    this.addEdges(mezz, 0.35);
    const ant = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.10, 1.6, 8),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.8 })
    );
    ant.position.set(dPos.x - 2.0, 4.7, dPos.z - 1.1);
    dcUp.add(mezz, ant);
    dcUp.visible = false;
    this.scene.add(dcUp);
    this.upgradeProps.DISTRIBUTOR = dcUp;

    const retUp = new THREE.Group();
    const rPos = NODE_META.RETAILER.pos;
    const rPad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.25, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.4 })
    );
    rPad.position.set(rPos.x, 2.66, rPos.z - 0.1);
    const rRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.92, 18),
      new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide })
    );
    rRing.rotation.x = -Math.PI / 2;
    rRing.position.set(rPos.x, 2.74, rPos.z - 0.1);
    retUp.add(rPad, rRing);
    retUp.visible = false;
    this.scene.add(retUp);
    this.upgradeProps.RETAILER = retUp;

    // 3. Living Exterior Patrol Workers walking around aprons
    const patrolDefs = [
      { nodeId: 'SUPPLIER',    x1: -26.2, z1: -7.5, x2: -21.8, z2: -7.5, coat: 0x475569 },
      { nodeId: 'FACTORY',     x1:  -2.6, z1: -7.5, x2:   2.6, z2: -7.5, coat: 0x2563eb },
      { nodeId: 'DISTRIBUTOR', x1:  21.4, z1: -7.5, x2:  26.6, z2: -7.5, coat: 0x0ea5e9 },
      { nodeId: 'WHOLESALER',  x1: -10.4, z1:  5.5, x2:  -5.6, z2:  5.5, coat: 0xf59e0b }
    ];
    patrolDefs.forEach((pd, idx) => {
      const w = this.createWorkerMesh(pd.coat);
      w.position.set(pd.x1, 0.08, pd.z1);
      this.scene.add(w);
      this.patrolWorkers.push({ ...pd, mesh: w, phase: idx * 0.27 });
    });
  },

  spawnFloatingPopup(nodeId, text, tone = 'info') {
    const layer = document.getElementById('label-layer');
    const meta = NODE_META[nodeId];
    if (!layer || !meta) return;

    while (this.floatingPopups.length >= 10) {
      const oldest = this.floatingPopups.shift();
      if (oldest && oldest.el) oldest.el.remove();
    }

    const el = document.createElement('div');
    el.className = `sim-float-pop is-${tone}`;
    el.textContent = text;
    el.style.left = '0px';
    el.style.top = '0px';
    layer.appendChild(el);

    this.floatingPopups.push({
      el,
      worldPos: new THREE.Vector3(
        meta.pos.x + (Math.random() - 0.5) * 1.6,
        5.2,
        meta.pos.z + (Math.random() - 0.5) * 1.0
      ),
      age: 0,
      life: 1.9
    });
  },

  emitTurnEventPopups(state) {
    if (!state || state.turn <= 0 || state.turn === this._lastPopupTurn) return;
    this._lastPopupTurn = state.turn;

    let hadBreakdown = false;
    let hadStockout = false;
    let hadStorageIssue = false;
    let hadShip = false;
    let hadSuccess = false;

    const ret = state.nodes.RETAILER;
    const rm = state.retMetrics;
    if (rm && rm.lastLostSales > 0) {
      this.spawnFloatingPopup('RETAILER', `💢 이탈 -${rm.lastLostSales} EA`, 'danger');
      hadStockout = true;
    } else if (ret && ret.lastShipped >= 50) {
      this.spawnFloatingPopup('RETAILER', `🛒 +${ret.lastShipped} 판매`, 'ok');
      hadSuccess = true;
    }

    const fm = state.facMetrics;
    const downStage = fm && fm.processOpen && (fm.stages || []).find((s) => s.downThisTurn);
    if (downStage) {
      this.spawnFloatingPopup('FACTORY', `🔧 ${downStage.name} 수리(${downStage.downRemaining}T)`, 'danger');
      hadBreakdown = true;
    } else if (fm && fm.starvationLast > 0) {
      this.spawnFloatingPopup('FACTORY', `⚠️ 원자재 부족`, 'warn');
      hadBreakdown = true;
    } else if (fm && fm.lastProd >= 60) {
      this.spawnFloatingPopup('FACTORY', `⚙️ +${fm.lastProd} 생산`, 'ok');
      hadSuccess = true;
    }

    const dc = state.nodes.DISTRIBUTOR;
    const dm = state.dcMetrics;
    if (dm && dm.warehouseOpsOpen && dm.lastOverflow > 0) {
      this.spawnFloatingPopup('DISTRIBUTOR', `⚠️ 보관 초과 +${dm.lastOverflow}`, 'danger');
      hadStorageIssue = true;
    } else if (dm && dm.warehouseOpsOpen && dm.inboundDockQueue > 0) {
      this.spawnFloatingPopup('DISTRIBUTOR', `🚛 하역 대기 ${dm.inboundDockQueue} EA`, 'warn');
      hadStorageIssue = true;
    } else if (dc && dc.backlog > 0) {
      this.spawnFloatingPopup('DISTRIBUTOR', `⏳ 출하 지연 ${dc.backlog}`, 'warn');
      hadStorageIssue = true;
    } else if (dc && dc.lastShipped >= 55) {
      const label = state.modelId === 'd2c' ? `🚀 로켓 출고 +${dc.lastShipped}` : `📦 +${dc.lastShipped} 출고`;
      this.spawnFloatingPopup('DISTRIBUTOR', label, 'info');
      hadShip = true;
    }

    if (hadBreakdown) playBreakdownAlert();
    else if (hadStockout) playStockoutAlert();
    else if (hadStorageIssue) playStorageOverflowAlert();
    else if (hadShip) playShipDispatch();
    else if (hadSuccess) playSuccess();
  },

  syncBuildingUpgrades(state) {
    const isFocused = Boolean(state.focusedInteriorId);
    if (this.upgradeProps.SUPPLIER) {
      this.upgradeProps.SUPPLIER.visible = !isFocused && state.nodes.SUPPLIER.safetyStock >= 90;
    }
    if (this.upgradeProps.FACTORY) {
      this.upgradeProps.FACTORY.visible = !isFocused && (Boolean(state.facMetrics.overtime) || Boolean(state.facMetrics.processOpen));
    }
    if (this.upgradeProps.DISTRIBUTOR) {
      this.upgradeProps.DISTRIBUTOR.visible = !isFocused && (Boolean(state.dcMetrics.agvAutomation) || Boolean(state.dcMetrics.mechanizedDock) || state.nodes.DISTRIBUTOR.safetyStock >= 90);
    }
    if (this.upgradeProps.RETAILER) {
      this.upgradeProps.RETAILER.visible = !isFocused && state.retMetrics.onlineShare >= 60;
    }
  },

  setAutoTimeCycle(enabled, state = null) {
    this.autoTimeCycle = Boolean(enabled);
    if (this.autoTimeCycle) {
      const turn = state ? state.turn : 0;
      this._smoothClockTurn = turn;
      this._lastClockDay = formatSimClock(turn, 0).day;
    } else if (!state || !state.nightMode) {
      this.dirLight.position.set(28, 48, 26);
      this.dirLight.color.setHex(0xfffbeb);
      this.dirLight.intensity = 1.02;
      this.hemiLight.color.setHex(0xffffff);
      this.hemiLight.groundColor.setHex(0x94a3b8);
      this.hemiLight.intensity = 0.85;
      if (this.renderer) this.renderer.toneMappingExposure = 1.06;
      if (this.sunOrb) this.sunOrb.visible = false;
      if (this.moonOrb) this.moonOrb.visible = false;
      if (this.starField) this.starField.visible = false;
      if (this.gridMat) this.gridMat.opacity = 0.72;
      this.nightLampPools.forEach((p) => { p.visible = false; });
      if (this.mats && this.mats.lampGlow) this.mats.lampGlow.opacity = 0.0;
      this.nightWarmMats.forEach((wm) => { wm.emissiveIntensity = 0.35; });
      this.onlineHubWindows.forEach((wm) => { wm.emissiveIntensity = 0.35; });
      if (this.onlineHubLight) this.onlineHubLight.intensity = 0.0;
      this.truckHeadlightMats.forEach((hm) => { hm.emissiveIntensity = 0.3; });
      this.truckBeamMats.forEach((bm) => { bm.opacity = 0.0; });
      if (typeof this.applyModelTheme3D === 'function' && state) {
        this.applyModelTheme3D(state);
      }
    }
  },

  animateSimsEffects(state, timeSec, dt, runMult, turnProgress = 0) {
    const isFocused = Boolean(state.focusedInteriorId);
    const isDisrupted = Boolean(state.disruption);

    // 1. Storm Rain Particle animation during Raw Material Disruption
    if (this.rainParticles) {
      this.rainParticles.visible = isDisrupted && !isFocused;
      if (this.rainParticles.visible) {
        const posAttr = this.rainParticles.geometry.attributes.position;
        const arr = posAttr.array;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] -= dt * 3.8;
          arr[i + 1] -= dt * 22.0;
          if (arr[i + 1] < 0.2) {
            arr[i + 1] = 22 + Math.random() * 4;
            arr[i] = (Math.random() - 0.5) * 68;
          }
        }
        posAttr.needsUpdate = true;
      }
    }

    // 2. Turn-linked smooth 1 Turn = 1 Day (Morning -> Noon -> Sunset -> Night -> Dawn) timelapse
    if (this.autoTimeCycle && !state.nightMode) {
      if (state.running) {
        const targetClock = state.turn + turnProgress;
        if (Math.abs(targetClock - this._smoothClockTurn) > 1.5) {
          this._smoothClockTurn = targetClock;
        } else {
          this._smoothClockTurn += (targetClock - this._smoothClockTurn) * Math.min(1, dt * 16);
        }
      } else {
        const pausedClock = state.turn + (turnProgress > 0.01 ? turnProgress : 0.25);
        this._smoothClockTurn += (pausedClock - this._smoothClockTurn) * Math.min(1, dt * 8);
      }

      const clock = formatSimClock(this._smoothClockTurn, 0);
      if (state.running && clock.day > this._lastClockDay) {
        this._lastClockDay = clock.day;
        playDawnChime();
      } else if (!state.running) {
        this._lastClockDay = clock.day;
      }

      const daySkyHex = DAY_SKY_HEX[state.modelId] || DAY_SKY_HEX.traditional;
      const sample = sampleClockKeyframes(clock.hourFloat, daySkyHex);

      this._skyA.setHex(sample.a.sky);
      this._skyB.setHex(sample.b.sky);
      this._skyA.lerp(this._skyB, sample.t);
      if (isDisrupted) {
        const stormHex = sample.night > 0.5 ? 0x0f172a : 0xcbd5e1;
        this._stormColor.setHex(stormHex);
        this._skyA.lerp(this._stormColor, 0.45);
      }
      this.scene.background.copy(this._skyA);
      this.scene.fog.color.copy(this._skyA);

      this._sunA.setHex(sample.a.sun);
      this._sunB.setHex(sample.b.sun);
      this._sunA.lerp(this._sunB, sample.t);
      this.dirLight.color.copy(this._sunA);
      this.dirLight.intensity = sample.dirInt * (isDisrupted ? 0.72 : 1.0);

      this._hemiSkyA.setHex(sample.a.hemiSky);
      this._hemiSkyB.setHex(sample.b.hemiSky);
      this._hemiSkyA.lerp(this._hemiSkyB, sample.t);
      this.hemiLight.color.copy(this._hemiSkyA);

      this._hemiGndA.setHex(sample.a.hemiGnd);
      this._hemiGndB.setHex(sample.b.hemiGnd);
      this._hemiGndA.lerp(this._hemiGndB, sample.t);
      this.hemiLight.groundColor.copy(this._hemiGndA);
      this.hemiLight.intensity = sample.hemiInt * (isDisrupted ? 0.78 : 1.0);
      if (this.renderer) this.renderer.toneMappingExposure = sample.exp;

      // Sun & Moon sky arcs
      const hf = clock.hourFloat;
      const isDaySky = hf >= 5.5 && hf <= 19.0;
      if (isDaySky) {
        const sunArc = (hf - 5.5) / 13.5;
        const angle = sunArc * Math.PI;
        this.dirLight.position.set(
          Math.cos(angle) * 44,
          Math.max(10, Math.sin(angle) * 52),
          24
        );
        if (this.sunOrb) {
          this.sunOrb.visible = !isFocused;
          this.sunOrb.position.set(Math.cos(angle) * 46, 6 + Math.sin(angle) * 34, -28);
          if (this.sunCoreMat) this.sunCoreMat.color.copy(this._sunA);
        }
        if (this.moonOrb) this.moonOrb.visible = false;
      } else {
        const moonHour = hf < 5.5 ? (hf + 24) : hf;
        const moonArc = Math.max(0, Math.min(1, (moonHour - 19.0) / 10.5));
        const mAngle = moonArc * Math.PI;
        this.dirLight.position.set(Math.cos(mAngle) * 38, 18 + Math.sin(mAngle) * 26, -18);
        if (this.sunOrb) this.sunOrb.visible = false;
        if (this.moonOrb) {
          this.moonOrb.visible = !isFocused;
          this.moonOrb.position.set(Math.cos(mAngle) * 44, 8 + Math.sin(mAngle) * 30, -26);
        }
      }

      const nf = sample.night;
      if (this.starField) {
        const showStars = !isFocused && nf > 0.35;
        this.starField.visible = showStars;
        if (showStars && this.starFieldMat) {
          const baseOp = Math.min(0.85, (nf - 0.35) * 1.3);
          this.starFieldMat.opacity = baseOp * (0.85 + 0.15 * Math.sin(timeSec * 1.8));
        }
      }
      if (this.gridMat) this.gridMat.opacity = 0.72 - nf * 0.46;

      const lampsOn = nf >= 0.38;
      this.nightLampPools.forEach((p) => { p.visible = lampsOn; });
      if (this.mats && this.mats.lampGlow) this.mats.lampGlow.opacity = nf * 0.88;
      if (this.streetLampMat) this.streetLampMat.emissiveIntensity = 0.35 + nf * 2.4;
      this.nightWarmMats.forEach((wm) => { wm.emissiveIntensity = 0.35 + nf * 1.7; });
      this.onlineHubWindows.forEach((wm) => { wm.emissiveIntensity = 0.35 + nf * 1.5; });
      if (this.onlineHubLight) this.onlineHubLight.intensity = nf * 1.15;
      this.truckHeadlightMats.forEach((hm) => { hm.emissiveIntensity = 0.3 + nf * 2.5; });
      this.truckBeamMats.forEach((bm) => { bm.opacity = nf * 0.28; });
    } else if (state.nightMode) {
      if (this.sunOrb) this.sunOrb.visible = false;
      if (this.moonOrb) {
        this.moonOrb.visible = !isFocused;
        this.moonOrb.position.set(-22, 32, -26);
      }
      if (this.starField) {
        this.starField.visible = !isFocused;
        if (this.starFieldMat) {
          this.starFieldMat.opacity = 0.78 * (0.85 + 0.15 * Math.sin(timeSec * 1.8));
        }
      }
    } else {
      if (this.sunOrb) this.sunOrb.visible = false;
      if (this.moonOrb) this.moonOrb.visible = false;
      if (this.starField) this.starField.visible = false;
      if (isDisrupted) {
        this.scene.background.setHex(0xcbd5e1);
        this.scene.fog.color.setHex(0xcbd5e1);
      }
    }

    // 3. Living Patrol Workers walking aprons
    this.patrolWorkers.forEach((pw) => {
      const bypassed = isNodeBypassed(pw.nodeId);
      pw.mesh.visible = !isFocused && !bypassed;
      if (!pw.mesh.visible) return;
      const node = state.nodes[pw.nodeId];
      const urgent = Boolean(node && node.backlog > 0);
      const spd = (urgent ? 0.34 : 0.16) * Math.max(0.5, runMult);
      const cyc = (pw.phase + timeSec * spd) % 1;
      const forward = cyc < 0.5;
      const p = forward ? (cyc * 2) : (1 - (cyc - 0.5) * 2);
      pw.mesh.position.set(pw.x1 + (pw.x2 - pw.x1) * p, 0.08, pw.z1 + (pw.z2 - pw.z1) * p);
      pw.mesh.rotation.y = forward ? Math.PI / 2 : -Math.PI / 2;
      const stride = Math.sin(timeSec * (urgent ? 12 : 6.5)) * 0.32;
      if (pw.mesh.userData && pw.mesh.userData.legL) {
        pw.mesh.userData.legL.rotation.x = stride;
        pw.mesh.userData.legR.rotation.x = -stride;
      }
    });

    // 4. Update & project floating event popups
    if (this.floatingPopups.length) {
      const w = this.viewW || this.canvas.clientWidth;
      const h = this.viewH || this.canvas.clientHeight;
      const v = this._projVec;
      for (let i = this.floatingPopups.length - 1; i >= 0; i -= 1) {
        const fp = this.floatingPopups[i];
        fp.age += dt;
        if (fp.age >= fp.life || isFocused) {
          fp.el.remove();
          this.floatingPopups.splice(i, 1);
          continue;
        }
        const frac = fp.age / fp.life;
        v.set(fp.worldPos.x, fp.worldPos.y + frac * 2.6, fp.worldPos.z).project(this.camera);
        const sx = (v.x * 0.5 + 0.5) * w;
        const sy = (-v.y * 0.5 + 0.5) * h;
        fp.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
        fp.el.style.opacity = String(Math.max(0, 1 - Math.pow(frac, 2.2)).toFixed(2));
      }
    }
  }
};
