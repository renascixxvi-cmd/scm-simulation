/**
 * Upgraded Three.js 3D Digital Twin Viewport Manager
 * - ACES Filmic architectural lighting, soft shadows, subtle studio fog
 * - Multi-view switching (3-Store Overview vs Single-Store Detail) & Isometric/Top-Down presets
 * - Live dynamic equipment visuals (shrinking bean hoppers, LCD telemetry screens, espresso stream, dimming spotlights, LiDAR dome pulse)
 * - Smooth Canvas Heatmaps (Thermal/CO2 + 4-way HVAC airflow, Gaussian Motion Density)
 * - Direct Manipulation: Raycast hover tooltip + 3D selection reticle + click control
 */

import { STORE_CONFIGS } from '../config/stores.js';
import {
  buildProceduralStore,
  drawGaugeCanvas,
  drawThermalHeatmap,
  drawMotionHeatmap,
  drawStoreHudBillboard,
  drawAiToast,
} from './proceduralStore.js';
import { AvatarRenderer } from './avatarRenderer.js';

const THREE = window.THREE;

const STATUS_HEX = {
  online: 0x16a34a,
  warning: 0xd97706,
  critical: 0xea580c,
  fault: 0xdc2626,
  rinsing: 0x2563eb,
  rebooting: 0x2563eb,
};

const STATUS_CSS = {
  online: '#16a34a',
  warning: '#d97706',
  critical: '#ea580c',
  fault: '#dc2626',
  rinsing: '#2563eb',
  rebooting: '#2563eb',
};

export class ViewportManager {
  constructor(containerEl, stateStore, onObjectClick) {
    this.containerEl = containerEl;
    this.stateStore = stateStore;
    this.onObjectClick = onObjectClick;
    this.tooltipEl = document.getElementById('viewport-hover-tooltip');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xedf1f5);
    this.scene.fog = new THREE.FogExp2(0xedf1f5, 0.0075);

    const w = containerEl.clientWidth || 800;
    const h = containerEl.clientHeight || 600;
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 180);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputEncoding = THREE.sRGBEncoding;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    containerEl.appendChild(this.renderer.domElement);

    // Architectural Studio Lighting (Warm key + cool sky fill)
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 0.78);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 0.85);
    keyLight.position.set(18, 30, 20);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 85;
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 20;
    keyLight.shadow.camera.bottom = -20;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.32);
    fillLight.position.set(-18, 16, -14);
    this.scene.add(fillLight);

    // Subtle architectural studio ground plane + faint coordinate grid
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 120),
      new THREE.MeshStandardMaterial({ color: 0xe6ebf1, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.185;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const worldGrid = new THREE.GridHelper(90, 45, 0xd4dce6, 0xdfe6ee);
    worldGrid.position.y = -0.18;
    this.scene.add(worldGrid);

    // 3D Selection Reticle Ring
    this.selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.56, 32),
      new THREE.MeshBasicMaterial({ color: 0x2563eb, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);

    // Build 3 procedural stores & articulated avatar renderers
    this.storeScenes = {};
    this.avatarRenderers = {};
    STORE_CONFIGS.forEach((cfg) => {
      const built = buildProceduralStore(cfg);
      this.scene.add(built.group);
      this.storeScenes[cfg.id] = built;
      this.avatarRenderers[cfg.id] = new AvatarRenderer(built.group, cfg.id);
    });

    // Camera spherical orbit state
    this.camTarget = new THREE.Vector3(0, 0.2, 0);
    this.camTargetGoal = new THREE.Vector3(0, 0.2, 0);
    this.spherical = { radius: 36, theta: 0.12, phi: 0.94 };
    this.sphericalGoal = { radius: 36, theta: 0.12, phi: 0.94 };

    // Ceiling CCTV Camera Mode state
    this.cctvMode = false;
    this.cctvStoreId = 'store-1';
    this.cctvCamIndex = 0;
    this.cctvPosGoal = new THREE.Vector3();
    this.cctvLookGoal = new THREE.Vector3();
    this.fovGoal = 38;

    // Pointer interaction
    this.isDragging = false;
    this.dragButton = 0;
    this.pointerDownPos = { x: 0, y: 0 };
    this.lastPointer = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();

    this.lastHeavyRedrawMs = 0;
    this.lastHoverCheckMs = 0;
    this.lastFrameMs = performance.now();
    this.elapsedSec = 0;

    this.bindEvents();
    this.setView('overview', 'iso');
    this.animate();
  }

  bindEvents() {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.dragButton = e.button;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.lastPointer = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener('pointermove', (e) => {
      if (this.isDragging) {
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        this.lastPointer = { x: e.clientX, y: e.clientY };

        if (this.dragButton === 2 || e.shiftKey) {
          const panSpeed = this.sphericalGoal.radius * 0.0014;
          const right = new THREE.Vector3();
          const forward = new THREE.Vector3();
          this.camera.getWorldDirection(forward);
          forward.y = 0;
          forward.normalize();
          right.crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
          this.camTargetGoal.addScaledVector(right, -dx * panSpeed);
          this.camTargetGoal.addScaledVector(forward, dy * panSpeed);
        } else {
          this.sphericalGoal.theta -= dx * 0.0065;
          this.sphericalGoal.phi = Math.max(0.14, Math.min(1.42, this.sphericalGoal.phi - dy * 0.0065));
        }
        if (this.tooltipEl) this.tooltipEl.classList.add('is-hidden');
        return;
      }

      // Throttled hover raycast for crisp Digital Twin tooltip
      const now = performance.now();
      if (now - this.lastHoverCheckMs > 65) {
        this.lastHoverCheckMs = now;
        this.updateHoverTooltip(e);
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist < 6 && e.button === 0) {
        this.handleClick(e);
      }
    });

    dom.addEventListener('pointerleave', () => {
      if (this.tooltipEl) this.tooltipEl.classList.add('is-hidden');
    });

    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.1 : 0.91;
      this.sphericalGoal.radius = Math.max(5.5, Math.min(58, this.sphericalGoal.radius * factor));
    }, { passive: false });

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.containerEl);
  }

  resize() {
    const w = this.containerEl.clientWidth;
    const h = this.containerEl.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setView(viewId, preset = 'iso') {
    this.cctvMode = false;
    this.fovGoal = 38;
    if (viewId === 'overview') {
      this.camTargetGoal.set(0, 0.2, 0.2);
      if (preset === 'top') {
        this.sphericalGoal = { radius: 40, theta: 0.0, phi: 0.14 };
      } else {
        this.sphericalGoal = { radius: 36, theta: 0.14, phi: 0.94 };
      }
    } else {
      const cfg = STORE_CONFIGS.find((c) => c.id === viewId);
      if (!cfg) return;
      this.camTargetGoal.set(cfg.overviewOffset.x, 0.45, cfg.overviewOffset.z);
      const baseR = cfg.id === 'store-2' ? 14.2 : 12.2;
      if (preset === 'top') {
        this.sphericalGoal = { radius: baseR + 2.5, theta: 0.0, phi: 0.14 };
      } else {
        this.sphericalGoal = { radius: baseR, theta: 0.58, phi: 0.90 };
      }
    }
  }

  setCameraPreset(preset) {
    this.setView(this.stateStore.ui.activeView, preset);
  }

  /**
   * Enter interior ceiling CCTV camera mode for a given store & camera angle (0: Hall, 1: Counter/Vending, 2: Entrance/Kiosk)
   */
  enterCctvMode(storeId, camIndex = 0) {
    const cfg = STORE_CONFIGS.find((c) => c.id === storeId) || STORE_CONFIGS[0];
    this.cctvMode = true;
    this.cctvStoreId = cfg.id;
    this.cctvCamIndex = camIndex;
    this.fovGoal = 66; // Wide-angle security CCTV lens

    const ox = cfg.overviewOffset.x;
    const oz = cfg.overviewOffset.z;
    const hw = cfg.dimensions.width / 2 - 0.25;
    const hd = cfg.dimensions.depth / 2 - 0.25;
    const cy = cfg.dimensions.height * 0.78;

    const presets = [
      // CAM 1: Full Hall wide-angle from front-right ceiling corner
      {
        pos: [ox + hw, cy, oz + hd],
        look: [ox - hw * 0.35, 0.85, oz - hd * 0.35],
      },
      // CAM 2: Counter, Coffee Machines & Multi-Vending Machine angle
      {
        pos: [ox + hw * 0.85, cy, oz - hd * 0.1],
        look: [ox + cfg.layout.counter.x * 0.85, 1.05, oz + cfg.layout.counter.z * 0.8],
      },
      // CAM 3: Entrance Door, Kiosk Queue & Trash angle
      {
        pos: [ox - hw * 0.85, cy, oz - hd * 0.6],
        look: [ox + cfg.layout.door.x * 0.5, 0.85, oz + hd * 0.75],
      },
    ];

    const chosen = presets[camIndex % presets.length];
    this.cctvPosGoal.set(...chosen.pos);
    this.cctvLookGoal.set(...chosen.look);
  }

  exitCctvMode() {
    if (!this.cctvMode) return;
    this.cctvMode = false;
    this.fovGoal = 38;
    this.setView(this.stateStore.ui.activeView === 'overview' ? 'overview' : this.cctvStoreId, 'iso');
  }

  getAllClickables() {
    const targets = [];
    STORE_CONFIGS.forEach((cfg) => {
      targets.push(...this.storeScenes[cfg.id].clickables);
      targets.push(...this.avatarRenderers[cfg.id].getClickables());
    });
    return targets;
  }

  raycastFromEvent(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
      return null;
    }
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.getAllClickables(), false);
    return hits.length > 0 ? hits[0] : null;
  }

  updateHoverTooltip(e) {
    const hit = this.raycastFromEvent(e);
    const dom = this.renderer.domElement;
    if (hit && hit.object.userData && hit.object.userData.kind) {
      dom.style.cursor = 'pointer';
      if (this.tooltipEl) {
        const rect = this.containerEl.getBoundingClientRect();
        this.tooltipEl.textContent = `${hit.object.userData.label || hit.object.userData.id} · 클릭하여 제어`;
        this.tooltipEl.style.left = `${Math.min(rect.width - 190, Math.max(10, e.clientX - rect.left + 12))}px`;
        this.tooltipEl.style.top = `${Math.max(10, e.clientY - rect.top - 28)}px`;
        this.tooltipEl.classList.remove('is-hidden');
      }
    } else {
      dom.style.cursor = 'grab';
      if (this.tooltipEl) this.tooltipEl.classList.add('is-hidden');
    }
  }

  handleClick(e) {
    const hit = this.raycastFromEvent(e);
    if (hit && hit.object.userData && hit.object.userData.storeId && hit.object.userData.kind) {
      const worldPos = new THREE.Vector3();
      hit.object.getWorldPosition(worldPos);
      this.selectionRing.position.set(worldPos.x, 0.055, worldPos.z);
      this.selectionRing.visible = true;
      // Smoothly focus camera on clicked equipment (when not in CCTV mode)
      if (!this.cctvMode && hit.object.userData.kind !== 'customer') {
        this.camTargetGoal.set(worldPos.x, 0.55, worldPos.z);
        this.sphericalGoal.radius = Math.min(this.sphericalGoal.radius, 11.5);
      }
      this.onObjectClick(hit.object.userData);
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());

    const nowMs = performance.now();
    const dtRealSec = Math.min(0.1, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;
    this.elapsedSec += dtRealSec;

    // Smooth camera damping (Orbit vs Ceiling CCTV mode)
    const damp = Math.min(1, dtRealSec * 6.5);
    if (Math.abs(this.camera.fov - this.fovGoal) > 0.05) {
      this.camera.fov += (this.fovGoal - this.camera.fov) * damp;
      this.camera.updateProjectionMatrix();
    }

    if (this.cctvMode) {
      this.camera.position.lerp(this.cctvPosGoal, damp);
      this.camTarget.lerp(this.cctvLookGoal, damp);
      this.camera.lookAt(this.camTarget);
    } else {
      this.camTarget.lerp(this.camTargetGoal, damp);
      this.spherical.radius += (this.sphericalGoal.radius - this.spherical.radius) * damp;
      this.spherical.theta += (this.sphericalGoal.theta - this.spherical.theta) * damp;
      this.spherical.phi += (this.sphericalGoal.phi - this.spherical.phi) * damp;

      const sinPhi = Math.sin(this.spherical.phi);
      this.camera.position.set(
        this.camTarget.x + this.spherical.radius * sinPhi * Math.sin(this.spherical.theta),
        this.camTarget.y + this.spherical.radius * Math.cos(this.spherical.phi),
        this.camTarget.z + this.spherical.radius * sinPhi * Math.cos(this.spherical.theta)
      );
      this.camera.lookAt(this.camTarget);
    }

    // Animate selection reticle pulse
    if (this.stateStore.ui.selectedObject) {
      const s = 1 + 0.08 * Math.sin(this.elapsedSec * 5);
      this.selectionRing.scale.set(s, s, 1);
    } else {
      this.selectionRing.visible = false;
    }

    this.syncStoresFromState(dtRealSec, nowMs);
    this.renderer.render(this.scene, this.camera);
  }

  syncStoresFromState(dtRealSec, nowMs) {
    const activeLayer = this.stateStore.ui.activeLayer;
    const dvrSnap = this.stateStore.getActiveDvrSnapshot();
    const redrawHeavy = nowMs - this.lastHeavyRedrawMs > 480;
    if (redrawHeavy) this.lastHeavyRedrawMs = nowMs;

    STORE_CONFIGS.forEach((cfg) => {
      const liveStore = this.stateStore.stores[cfg.id];
      const snapStore = dvrSnap ? dvrSnap.stores[cfg.id] : null;
      const built = this.storeScenes[cfg.id];
      const refs = built.refs;

      const customers = snapStore ? snapStore.customers : liveStore.customers;
      const env = snapStore ? snapStore.env : liveStore.env;
      const hvac = snapStore ? snapStore.hvac : liveStore.hvac;
      const lights = snapStore ? snapStore.lights : liveStore.lights;
      const trash = snapStore ? snapStore.trash : liveStore.trash;
      const iceMaker = snapStore ? snapStore.iceMaker : liveStore.iceMaker;
      const machines = snapStore ? snapStore.machines : liveStore.machines;
      const inventory = snapStore ? snapStore.inventory : liveStore.inventory;

      // 1. Articulated Customer Avatars
      this.avatarRenderers[cfg.id].update(customers, dtRealSec, this.elapsedSec);

      // 2. Sliding Auto-Door, Status LED & Ceiling Spotlights
      refs.doorGroup.position.x = refs.doorBaseX + liveStore.door.openLevel * (refs.doorWidth * 0.72);
      refs.doorStatusLed.material.color.setHex(liveStore.door.locked ? 0xdc2626 : 0x16a34a);

      refs.storeLight.intensity = lights.dimmed ? 0.08 : 0.45;
      const bulbHex = lights.dimmed ? 0x64748b : 0xfff7ed;
      refs.lampBulbs.forEach((b) => b.material.color.setHex(bulbHex));

      // Edge Vision/LiDAR Sensor Dome pulse
      refs.sensorRing.material.opacity = 0.45 + 0.55 * Math.abs(Math.sin(this.elapsedSec * 2.2));
      refs.sensorRing.material.transparent = true;

      // 3. Coffee Machines: Bean Hopper Level, Live LCD, Espresso Stream, LEDs & Gauges
      const showGauges = activeLayer === 'equipment';
      const beanRatio = Math.max(0.08, inventory.beansG / cfg.inventoryMax.beansG);

      machines.forEach((m) => {
        const mRef = refs.machineRefs[m.id];
        if (!mRef) return;
        const hex = STATUS_HEX[m.status] || STATUS_HEX.online;
        mRef.statusLed.material.color.setHex(hex);

        // Visually shrink coffee beans inside transparent hoppers
        mRef.beanMeshes.forEach((bm) => {
          bm.scale.y = beanRatio;
          bm.position.y = 0.75 + 0.11 * beanRatio;
        });

        // Show espresso stream & countertop brew halo when brewing
        const liveMachine = liveStore.machines.find((x) => x.id === m.id);
        const isBrewing = !dvrSnap && liveMachine && m.status === 'online' && this.stateStore.simTimeSec < liveMachine.busyUntilSimSec;
        mRef.brewStream.visible = Boolean(isBrewing);
        if (mRef.brewRing) {
          mRef.brewRing.visible = Boolean(isBrewing);
          if (isBrewing) {
            const s = 0.92 + 0.14 * Math.sin(this.elapsedSec * 6);
            mRef.brewRing.scale.set(s, s, 1);
          }
        }

        // Fault/warning emissive pulse
        if (m.status === 'fault') {
          const pulse = 0.5 + 0.5 * Math.sin(this.elapsedSec * 7);
          mRef.body.material.emissive.setHex(0x991b1b);
          mRef.body.material.emissiveIntensity = 0.3 + pulse * 0.45;
        } else if (m.status === 'warning') {
          mRef.body.material.emissive.setHex(0xb45309);
          mRef.body.material.emissiveIntensity = 0.22;
        } else {
          mRef.body.material.emissive.setHex(0x000000);
          mRef.body.material.emissiveIntensity = 0;
        }

        const gaugeVis = showGauges || m.status === 'fault' || m.status === 'warning';
        mRef.gauge.sprite.visible = gaugeVis;
        mRef.leaderLine.visible = gaugeVis;

        if (redrawHeavy) {
          refs.drawMachineScreen(mRef.lcd, m);
          if (gaugeVis) {
            const beanPct = (inventory.beansG / cfg.inventoryMax.beansG) * 100;
            const label = m.status === 'fault' ? 'FAULT' : m.status === 'warning' ? `${m.shotTimeSec.toFixed(0)}s` : `${Math.round(beanPct)}%`;
            drawGaugeCanvas(mRef.gauge, m.id.toUpperCase(), beanPct, STATUS_CSS[m.status] || '#16a34a', label);
          }
        }
      });

      // 4. Ice Maker LED & Gauge
      const icePct = (inventory.iceKg / cfg.inventoryMax.iceKg) * 100;
      const iceStatus = iceMaker.status === 'fault' ? 'fault' : icePct < 20 ? 'warning' : 'online';
      refs.iceLed.material.color.setHex(iceStatus === 'online' ? 0x2563eb : STATUS_HEX[iceStatus]);
      refs.iceGauge.sprite.visible = showGauges || iceStatus !== 'online';
      if (redrawHeavy && refs.iceGauge.sprite.visible) {
        drawGaugeCanvas(
          refs.iceGauge,
          '얼음',
          icePct,
          iceStatus === 'online' ? '#2563eb' : STATUS_CSS[iceStatus],
          iceMaker.status === 'fault' ? '중단' : `${inventory.iceKg.toFixed(1)}kg`
        );
      }

      // 5. Smart Trash Bin LED, Physical 3D Vertical Fill Bar & Gauge
      const trashHex = STATUS_HEX[trash.status] || STATUS_HEX.online;
      refs.trashRing.material.color.setHex(trashHex);
      if (refs.trashFillBar) {
        const fillRatio = Math.max(0.05, Math.min(1, trash.fillPct / 100));
        refs.trashFillBar.scale.y = fillRatio;
        refs.trashFillBar.position.y = 0.11 + (0.66 * fillRatio) / 2;
        refs.trashFillBar.material.color.setHex(trashHex);
      }
      refs.trashGauge.sprite.visible = showGauges || trash.fillPct >= 80;
      if (redrawHeavy && refs.trashGauge.sprite.visible) {
        drawGaugeCanvas(
          refs.trashGauge,
          '쓰레기통',
          trash.fillPct,
          STATUS_CSS[trash.status] || '#16a34a',
          `${Math.round(trash.fillPct)}%`
        );
      }

      // 5B. Refrigerated Multi-Vending Machine: Live Slot Stock, Dispense Flash, Status LED & Gauge
      const vm = snapStore && snapStore.vending ? snapStore.vending : liveStore.vending;
      if (vm && refs.vmStatusLed) {
        const vmHex = STATUS_HEX[vm.status] || STATUS_HEX.online;
        refs.vmStatusLed.material.color.setHex(vmHex);

        // Dispense chute flash for 6 sim-seconds after purchase
        const dispensing = !dvrSnap && (this.stateStore.simTimeSec - liveStore.vending.lastDispenseSimSec < 8);
        refs.vmDispenseLed.visible = Boolean(dispensing);

        // Emissive fault pulse
        if (vm.status === 'fault') {
          const pulse = 0.5 + 0.5 * Math.sin(this.elapsedSec * 7);
          refs.vmBody.material.emissive.setHex(0x991b1b);
          refs.vmBody.material.emissiveIntensity = 0.28 + pulse * 0.35;
        } else {
          refs.vmBody.material.emissive.setHex(0x000000);
          refs.vmBody.material.emissiveIntensity = 0;
        }

        // Sync each of the 6 interior shelf slots to live stock count & color
        liveStore.vending.slots.forEach((liveSl, idx) => {
          const slotData = vm.slots[idx] || liveSl;
          const itemMeshes = refs.vmSlotMeshes[idx];
          if (!itemMeshes) return;
          const ratio = slotData.stock / Math.max(1, slotData.maxStock);
          const visibleCount = slotData.stock === 0 ? 0 : Math.max(1, Math.ceil(ratio * itemMeshes.length));
          itemMeshes.forEach((mesh, k) => {
            mesh.visible = k < visibleCount;
            if (slotData.jammed) {
              mesh.material.color.setHex(0xdc2626);
            } else if (slotData.locked) {
              mesh.material.color.setHex(0x64748b);
            } else {
              mesh.material.color.setHex(liveSl.color || 0x3b82f6);
            }
          });
        });

        const vmGaugeVis = showGauges || vm.status !== 'online';
        refs.vmGauge.sprite.visible = vmGaugeVis;
        refs.vmLeader.visible = vmGaugeVis;
        if (redrawHeavy && vmGaugeVis) {
          const expTag = vm.minExpiryDays <= 1 ? ' · D-1' : '';
          drawGaugeCanvas(
            refs.vmGauge,
            '자판기',
            vm.stockPct,
            STATUS_CSS[vm.status] || '#16a34a',
            `${vm.internalTempC.toFixed(1)}°C${expTag}`
          );
        }
      }

      // 6. 4-Way HVAC Airflow Streamlines & Smooth Thermal/CO2 Canvas Heatmap
      const hvacActive = hvac.mode !== 'off' && hvac.fanLevel > 0.05;
      const isThermal = activeLayer === 'thermal';
      refs.hvacVents.material.color.setHex(
        hvac.mode === 'heat' ? 0xd97706 : hvac.mode === 'cool' ? 0x2563eb : 0x64748b
      );
      refs.airflowPoints.visible = hvacActive && (isThermal || hvac.fanLevel > 0.45);
      if (refs.airflowPoints.visible) {
        refs.airflowPoints.material.color.setHex(hvac.mode === 'heat' ? 0xf59e0b : 0x3b82f6);
        refs.airflowPoints.material.opacity = isThermal ? 0.88 : 0.42;
        const pos = refs.airflowPoints.geometry.attributes.position;
        for (let i = 0; i < refs.pSeeds.length; i++) {
          const seed = refs.pSeeds[i];
          const t = (seed.phase + this.elapsedSec * (0.45 + hvac.fanLevel * 0.75)) % 1;
          const r = 0.42 + t * 2.4;
          // Parabolic downward droop like real 4-way cassette airflow
          const droop = -0.08 - t * t * 1.65;
          pos.setXYZ(i, Math.cos(seed.angle) * r, droop, Math.sin(seed.angle) * r);
        }
        pos.needsUpdate = true;
      }

      refs.thermalOverlay.mesh.visible = isThermal;
      if (isThermal && redrawHeavy) {
        drawThermalHeatmap(refs.thermalOverlay, cfg, env, hvac, customers);
      }

      // 7. Smooth Gaussian Motion Density Canvas Heatmap
      const isMotion = activeLayer === 'motion';
      refs.motionOverlay.mesh.visible = isMotion;
      if (isMotion && redrawHeavy) {
        drawMotionHeatmap(
          refs.motionOverlay,
          liveStore.spatial.motionGrid,
          liveStore.spatial.gridCols,
          liveStore.spatial.gridRows
        );
      }

      // 8. TTS Acoustic Wave Ring
      if (this.stateStore.simTimeSec < liveStore.speaker.activeUntilSimSec) {
        const wave = (this.elapsedSec * 1.4) % 1;
        const scale = 1 + wave * 6.5;
        refs.ttsRing.scale.set(scale, scale, 1);
        refs.ttsRing.material.opacity = (1 - wave) * 0.75;
      } else {
        refs.ttsRing.material.opacity = 0;
      }

      // 9. Kiosk Queue Congestion Floor Zone (slate -> amber -> pulsing red at 4+ waiting)
      if (refs.queueZoneMat) {
        const qLen = liveStore.kiosk.queueLength;
        if (qLen >= 4) {
          refs.queueZoneMat.color.setHex(0xdc2626);
          refs.queueZoneMat.opacity = 0.25 + 0.22 * Math.abs(Math.sin(this.elapsedSec * 5));
        } else if (qLen >= 2) {
          refs.queueZoneMat.color.setHex(0xd97706);
          refs.queueZoneMat.opacity = 0.24;
        } else {
          refs.queueZoneMat.color.setHex(0x94a3b8);
          refs.queueZoneMat.opacity = 0.12;
        }
      }

      // 10. Per-Seat Floor Occupancy Rings (free=grey, paid=green, unpaid=pulsing red)
      if (refs.seatRings) {
        const seatedMap = new Map();
        customers.forEach((c) => {
          if (c.seatId && c.state === 'seated') seatedMap.set(c.seatId, c);
        });
        Object.entries(refs.seatRings).forEach(([seatId, mat]) => {
          const occupant = seatedMap.get(seatId);
          if (!occupant) {
            mat.color.setHex(0xcbd5e1);
            mat.opacity = 0.38;
          } else if (occupant.unpaidLongStay) {
            mat.color.setHex(0xdc2626);
            mat.opacity = 0.55 + 0.4 * Math.abs(Math.sin(this.elapsedSec * 4.5));
          } else {
            mat.color.setHex(0x16a34a);
            mat.opacity = 0.72;
          }
        });
      }

      // 11. Floating Live Store Telemetry HUD Billboard (always readable at a glance)
      if (redrawHeavy && refs.storeHud) {
        const hasFault =
          machines.some((m) => m.status === 'fault') ||
          iceMaker.status === 'fault' ||
          (vm && vm.status === 'fault') ||
          trash.fillPct >= 92;
        const hasWarn =
          machines.some((m) => m.status === 'warning') ||
          (vm && vm.status === 'warning') ||
          trash.fillPct >= 80 ||
          env.co2Ppm >= 1050 ||
          liveStore.spatial.unpaidLongStayCount > 0;
        const healthColor = hasFault ? '#dc2626' : hasWarn ? '#d97706' : '#16a34a';
        const healthLabel = hasFault ? '장애 점검 필요' : hasWarn ? '주의 모니터링' : '정상 가동';
        drawStoreHudBillboard(refs.storeHud, liveStore, healthColor, healthLabel);
      }

      // 12. Floating 3D AI Autonomous Action Toast (visible for 90 sim-seconds after AI Level 1 executes)
      if (refs.aiToast) {
        const latestLog = this.stateStore.ai.autonomousLogs.find((l) => l.storeId === cfg.id);
        const ageSimSec = latestLog ? this.stateStore.simTimeSec - latestLog.simTimeSec : 9999;
        if (latestLog && ageSimSec >= 0 && ageSimSec < 120) {
          refs.aiToast.sprite.visible = true;
          drawAiToast(refs.aiToast, latestLog.message.replace(`${cfg.code} `, ''));
          const fade = ageSimSec > 90 ? Math.max(0, 1 - (ageSimSec - 90) / 30) : 1;
          refs.aiToast.sprite.material.opacity = fade;
        } else {
          refs.aiToast.sprite.visible = false;
        }
      }
    });
  }
}
