// 심즈(The Sims) · 타이쿤 감성 3D 연출 모듈:
// 1) 실시간 3D 플로팅 이벤트 말풍선 (이탈·고장·대량출고·로켓배송)
// 2) 자동 주야간(아침·낮·노을·밤) 사이클 & 원자재 교란 시 폭풍우 빗방울 파티클
// 3) 건물 성장/업그레이드 외형 (특근 증축·DC 자동화 메자닌·공급자 3호 사일로·소매 드론패드)
// 4) 살아 움직이는 야외 순찰 작업자 동선

import { NODE_META } from '../config.js';
import { isNodeBypassed } from '../engine/simulation.js';
import { playAlert, playSuccess } from '../ui/soundFx.js';

const THREE = globalThis.THREE;

export const simsEffectMethods = {
  buildSimsEffects() {
    this.autoTimeCycle = false;
    this.floatingPopups = [];
    this.upgradeProps = {};
    this.patrolWorkers = [];
    this._lastPopupTurn = 0;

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

    // 2. Tycoon Building Upgrade / Expansion Props (shown when capacity/automation scales up)
    // Supplier 3rd bonus silo (safetyStock >= 90)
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

    // Factory expansion wing + overtime floodlights (overtime or processOpen ON)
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

    // DC / FC automated mezzanine crown + antenna array (agvAutomation or safetyStock >= 90)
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

    // Retailer rooftop express drone pad (onlineShare >= 60)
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

    // Cap active floating popups for clean performance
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

    let hadAlert = false;
    let hadGood = false;

    const ret = state.nodes.RETAILER;
    const rm = state.retMetrics;
    if (rm && rm.lastLostSales > 0) {
      this.spawnFloatingPopup('RETAILER', `💢 이탈 -${rm.lastLostSales} EA`, 'danger');
      hadAlert = true;
    } else if (ret && ret.lastShipped >= 50) {
      this.spawnFloatingPopup('RETAILER', `🛒 +${ret.lastShipped} 판매`, 'ok');
      hadGood = true;
    }

    const fm = state.facMetrics;
    const downStage = fm && fm.processOpen && (fm.stages || []).find((s) => s.downThisTurn);
    if (downStage) {
      this.spawnFloatingPopup('FACTORY', `🔧 ${downStage.name} 수리(${downStage.downRemaining}T)`, 'danger');
      hadAlert = true;
    } else if (fm && fm.starvationLast > 0) {
      this.spawnFloatingPopup('FACTORY', `⚠️ 원자재 부족`, 'warn');
      hadAlert = true;
    } else if (fm && fm.lastProd >= 60) {
      this.spawnFloatingPopup('FACTORY', `⚙️ +${fm.lastProd} 생산`, 'ok');
      hadGood = true;
    }

    const dc = state.nodes.DISTRIBUTOR;
    if (dc && dc.backlog > 0) {
      this.spawnFloatingPopup('DISTRIBUTOR', `⏳ 출하 지연 ${dc.backlog}`, 'warn');
      hadAlert = true;
    } else if (dc && dc.lastShipped >= 55) {
      const label = state.modelId === 'd2c' ? `🚀 로켓 출고 +${dc.lastShipped}` : `📦 +${dc.lastShipped} 출고`;
      this.spawnFloatingPopup('DISTRIBUTOR', label, 'info');
      hadGood = true;
    }

    if (hadAlert) playAlert();
    else if (hadGood) playSuccess();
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
      this.upgradeProps.DISTRIBUTOR.visible = !isFocused && (Boolean(state.dcMetrics.agvAutomation) || state.nodes.DISTRIBUTOR.safetyStock >= 90);
    }
    if (this.upgradeProps.RETAILER) {
      this.upgradeProps.RETAILER.visible = !isFocused && state.retMetrics.onlineShare >= 60;
    }
  },

  setAutoTimeCycle(enabled) {
    this.autoTimeCycle = Boolean(enabled);
  },

  animateSimsEffects(state, timeSec, dt, runMult) {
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

    // 2. Automatic Day -> Sunset -> Night Cycle (when autoTimeCycle ON and manual nightMode OFF)
    if (this.autoTimeCycle && !state.nightMode) {
      const cyc = ((state.turn * 0.14) + timeSec * 0.03) % 1;
      // 0..0.45 Day, 0.45..0.68 Sunset (warm orange), 0.68..0.92 Night, 0.92..1.0 Dawn
      const isNightPhase = cyc >= 0.68 && cyc < 0.92;
      const isSunset = cyc >= 0.45 && cyc < 0.68;
      if (isSunset) {
        this.scene.background.setHex(0xfed7aa);
        this.scene.fog.color.setHex(0xfed7aa);
        this.dirLight.color.setHex(0xfb923c);
        this.dirLight.intensity = 0.85;
        this.hemiLight.intensity = 0.65;
      } else if (isNightPhase) {
        this.scene.background.setHex(0x0f172a);
        this.scene.fog.color.setHex(0x0f172a);
        this.dirLight.color.setHex(0x93c5fd);
        this.dirLight.intensity = 0.32;
        this.hemiLight.intensity = 0.34;
      } else {
        this.dirLight.color.setHex(0xfffbeb);
        this.dirLight.intensity = isDisrupted ? 0.62 : 1.02;
        this.hemiLight.intensity = isDisrupted ? 0.58 : 0.85;
        if (isDisrupted) {
          this.scene.background.setHex(0xcbd5e1);
          this.scene.fog.color.setHex(0xcbd5e1);
        } else if (typeof this.applyModelTheme3D === 'function') {
          this.applyModelTheme3D(state);
        }
      }
      this.nightLampPools.forEach((p) => { p.visible = isNightPhase; });
      if (this.mats && this.mats.lampGlow) this.mats.lampGlow.opacity = isNightPhase ? 0.82 : 0.0;
      this.nightWarmMats.forEach((wm) => { wm.emissiveIntensity = isNightPhase ? 1.85 : (isSunset ? 0.95 : 0.35); });
      this.truckHeadlightMats.forEach((hm) => { hm.emissiveIntensity = isNightPhase ? 2.6 : 0.3; });
      this.truckBeamMats.forEach((bm) => { bm.opacity = isNightPhase ? 0.24 : 0.0; });
    } else if (!state.nightMode && isDisrupted) {
      // Stormy overcast tint during disruption
      this.scene.background.setHex(0xcbd5e1);
      this.scene.fog.color.setHex(0xcbd5e1);
    }

    // 3. Living Patrol Workers walking aprons (faster when node has backlog!)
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
