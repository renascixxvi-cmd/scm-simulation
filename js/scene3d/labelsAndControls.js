// 3D 플로팅 라벨, 컷어웨이 가시성, 야간 모드, 카메라 및 포인터 제어
import { NODE_IDS, NODE_META, getNodeDisplayMeta, getIndustryFactoryTheme, getIndustryNodeInteriorMeta } from '../config.js';
import { simState, getPipeSum, isNodeBypassed } from '../engine/simulation.js';
import { getNodeBullwhip, formatDcOccupancy } from '../engine/kpi.js';
const THREE = globalThis.THREE;

function getNodeBWE(id) {
  return getNodeBullwhip(simState.history, id);
}

export const labelAndControlMethods = {
  initLabels() {
          const layer = document.getElementById('label-layer');
          layer.innerHTML = '';
          NODE_IDS.forEach((id) => {
            const meta = NODE_META[id];
            const el = document.createElement('div');
            el.className = 'fac-label is-node-card tabular';
            el.style.left = '0px';
            el.style.top = '0px';
            el.style.willChange = 'transform';
            el.style.borderLeft = `4px solid ${meta.color}`;
            el.innerHTML = `
              <span class="fac-code-pill" style="background:${meta.color};">${meta.code}</span>
              <span class="l-title">${meta.short}</span>
              <span class="fac-sep">|</span>
              <span>OH <strong class="l-oh">0</strong></span>
              <span class="l-bo-wrap" style="display:none;">BO <strong class="l-bo">0</strong></span>
            `;
            el.addEventListener('click', (e) => {
              e.stopPropagation();
              this._selectNode(id);
            });
            el.addEventListener('dblclick', (e) => {
              e.stopPropagation();
              this._focusInterior(id);
            });
            layer.appendChild(el);
            this.facLabelEls[id] = el;

            // Cache child DOM references once (eliminates 60fps querySelector calls)
            this.facLabelRefs[id] = {
              el,
              titleEl: el.querySelector('.l-title'),
              ohEl: el.querySelector('.l-oh'),
              boWrapEl: el.querySelector('.l-bo-wrap'),
              boEl: el.querySelector('.l-bo'),
              lastTitle: null,
              lastOh: null,
              lastBo: null,
              lastDisplay: '',
              lastX: NaN,
              lastY: NaN
            };

            this.stationLabelRefs[id] = [];
            Object.entries(this.stationAnchors[id] || {}).forEach(([stKey, st]) => {
              const sEl = document.createElement('div');
              const isInteractive = id === 'FACTORY' || id === 'DISTRIBUTOR';
              sEl.className = isInteractive ? 'st-label is-interactive' : 'st-label';
              sEl.textContent = st.label;
              sEl.style.left = '0px';
              sEl.style.top = '0px';
              sEl.style.willChange = 'transform';
              sEl.style.display = 'none';
              if (id === 'FACTORY') {
                sEl.title = '클릭하여 이 공정의 작업자·속도·가공시간을 바로 제어합니다';
                sEl.addEventListener('click', (e) => {
                  e.stopPropagation();
                  if (typeof this._selectFactoryStage === 'function') {
                    this._selectFactoryStage(stKey);
                  }
                });
              } else if (id === 'DISTRIBUTOR') {
                sEl.title = '클릭하여 이 물류 구역의 작동 설명과 크로스도킹·안전재고를 바로 제어합니다';
                sEl.addEventListener('click', (e) => {
                  e.stopPropagation();
                  if (typeof this._selectDcZone === 'function') {
                    this._selectDcZone(stKey);
                  }
                });
              }
              layer.appendChild(sEl);
              this.stationLabelRefs[id].push({
                el: sEl,
                stageKey: stKey,
                baseLabel: st.label,
                worldPos: new THREE.Vector3(
                  st.pos.x + NODE_META[id].pos.x,
                  st.pos.y,
                  st.pos.z + NODE_META[id].pos.z
                ),
                lastDisplay: 'none',
                lastX: NaN,
                lastY: NaN
              });
            });
          });

          const tEl = document.createElement('div');
          tEl.className = 'fac-label is-sub tabular';
          tEl.style.left = '0px';
          tEl.style.top = '0px';
          tEl.style.willChange = 'transform';
          tEl.innerHTML = `
            <span class="fac-dot" style="background:#f59e0b;"></span>
            <span>00. 원자재 조달 터미널</span>
            <span class="fac-sep">|</span>
            <span>게이트 <strong class="l-gate" style="color:#10b981;">OPEN</strong></span>
          `;
          tEl.addEventListener('click', (e) => {
            e.stopPropagation();
            this._selectNode('SUPPLIER');
          });
          tEl.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            this._focusInterior('RAW_TERMINAL');
          });
          layer.appendChild(tEl);
          this.rawTerminalLabelEl = tEl;
          this.rawTerminalLabelRef = {
            el: tEl,
            gateEl: tEl.querySelector('.l-gate'),
            lastDisrupt: null,
            lastDisplay: '',
            lastX: NaN,
            lastY: NaN
          };

          this.stationLabelRefs.RAW_TERMINAL = [];
          Object.entries(this.stationAnchors.RAW_TERMINAL || {}).forEach(([, st]) => {
            const sEl = document.createElement('div');
            sEl.className = 'st-label';
            sEl.textContent = st.label;
            sEl.style.left = '0px';
            sEl.style.top = '0px';
            sEl.style.willChange = 'transform';
            sEl.style.display = 'none';
            layer.appendChild(sEl);
            this.stationLabelRefs.RAW_TERMINAL.push({
              el: sEl,
              worldPos: new THREE.Vector3(
                st.pos.x + this.rawTerminalPos.x,
                st.pos.y,
                st.pos.z + this.rawTerminalPos.z
              ),
              lastDisplay: 'none',
              lastX: NaN,
              lastY: NaN
            });
          });

          const oEl = document.createElement('div');
          oEl.className = 'fac-label is-sub tabular';
          oEl.style.left = '0px';
          oEl.style.top = '0px';
          oEl.style.willChange = 'transform';
          oEl.innerHTML = `
            <span class="fac-dot" style="background:#0ea5e9;"></span>
            <span>온라인 소비자 단지</span>
            <span class="fac-sep">|</span>
            <span>비중 <strong class="l-online">30%</strong></span>
          `;
          oEl.addEventListener('click', (e) => {
            e.stopPropagation();
            this._selectNode('RETAILER');
          });
          layer.appendChild(oEl);
          this.onlineLabelEl = oEl;
          this.onlineLabelRef = {
            el: oEl,
            valEl: oEl.querySelector('.l-online'),
            lastShare: null,
            lastDisplay: '',
            lastX: NaN,
            lastY: NaN
          };
  },

        // Update label text/badges only on turn or parameter change (not 60fps)
  syncLabelData(state) {
          NODE_IDS.forEach((id) => {
            const ref = this.facLabelRefs[id];
            const n = state.nodes[id];
            if (!ref || !n) return;
            const meta = getNodeDisplayMeta(id, state.modelId);
            const titleText = meta.short;
            if (ref.titleEl && ref.lastTitle !== titleText) {
              ref.titleEl.textContent = titleText;
              ref.lastTitle = titleText;
            }
            const bypassed = isNodeBypassed(id);
            ref.el.classList.toggle('is-bypassed', bypassed);
            if (this.exteriors[id]) {
              this.exteriors[id].visible = !bypassed && (!state.focusedInteriorId || state.focusedInteriorId !== id);
            }
            if (this.ringMeshes[id]) this.ringMeshes[id].visible = !bypassed && !state.focusedInteriorId;
            if (this.statusBeacons[id]) this.statusBeacons[id].mesh.visible = !bypassed && !state.focusedInteriorId;
            if (ref.lastOh !== n.oh) {
              ref.ohEl.textContent = n.oh;
              ref.lastOh = n.oh;
            }
            if (ref.lastBo !== n.backlog) {
              ref.boEl.textContent = n.backlog;
              ref.boWrapEl.style.display = n.backlog > 0 ? 'inline-block' : 'none';
              ref.el.classList.toggle('has-bo', n.backlog > 0);
              ref.lastBo = n.backlog;
            }
          });
          if (this.onlineLabelRef) {
            const share = state.retMetrics.onlineShare;
            if (this.onlineLabelRef.lastShare !== share) {
              this.onlineLabelRef.valEl.textContent = `${share}%`;
              this.onlineLabelRef.lastShare = share;
            }
          }
          if (this.rawTerminalLabelRef && this.rawTerminalLabelRef.gateEl) {
            const isDis = Boolean(state.disruption);
            if (this.rawTerminalLabelRef.lastDisrupt !== isDis) {
              this.rawTerminalLabelRef.gateEl.textContent = isDis ? '교란/통제' : 'OPEN';
              this.rawTerminalLabelRef.gateEl.style.color = isDis ? '#ef4444' : '#10b981';
              this.rawTerminalLabelRef.el.classList.toggle('has-bo', isDis);
              this.rawTerminalLabelRef.lastDisrupt = isDis;
            }
          }
  },

  applyCutawayVisibility() {
          const focused = simState.focusedInteriorId;
          this.cutawayIds.forEach((id) => {
            if (this.interiors[id]) this.interiors[id].visible = (focused === id);
          });
          this.posArcs.forEach((arc) => {
            arc.visible = simState.posSharing && !focused;
          });
          if (this.rawTerminalGroup) {
            this.rawTerminalGroup.visible = (!focused || focused === 'RAW_TERMINAL');
          }
          if (this.onlineHubGroup) {
            this.onlineHubGroup.visible = !focused;
          }
          const onlinePct = simState.retMetrics.onlineShare;
          this.onlineOrderArcs.forEach((a) => { a.mesh.visible = !focused && onlinePct >= a.minShare; });
          this.onlineOrderPulses.forEach((p) => { p.mesh.visible = !focused && onlinePct >= p.minShare; });
          this.onlineDroneArcs.forEach((a) => { a.mesh.visible = !focused && onlinePct >= a.minShare; });
          this.onlineDrones.forEach((d) => { d.mesh.visible = !focused && onlinePct >= d.minShare; });
          this.syncLabelData(simState);
          if (typeof this.applyModelTheme3D === 'function') {
            this.applyModelTheme3D(simState);
          }
          if (typeof this.syncAllNodeIndustryInteriors === 'function') {
            this.syncAllNodeIndustryInteriors(simState);
          }
          this._labelsDirty = true;
  },

  setNightMode(isNight) {
          const bgHex = isNight ? 0x0f172a : 0xf1f5f9;
          this.scene.background.setHex(bgHex);
          this.scene.fog.color.setHex(bgHex);
          this.hemiLight.intensity = isNight ? 0.32 : 0.82;
          this.dirLight.intensity = isNight ? 0.28 : 0.90;
          if (this.gridMat) this.gridMat.opacity = isNight ? 0.22 : 0.72;

          // Toggle ground light pools & lamp glow (no 15 PointLights overhead)
          this.mats.lampGlow.opacity = isNight ? 0.85 : 0.0;
          this.nightLampPools.forEach((pool) => { pool.visible = isNight; });
          if (this.streetLampMat) this.streetLampMat.emissiveIntensity = isNight ? 2.6 : 0.4;

          this.nightWarmMats.forEach((wm) => { wm.emissiveIntensity = isNight ? 1.95 : 0.35; });
          this.onlineHubWindows.forEach((wm) => { wm.emissiveIntensity = isNight ? 1.85 : 0.35; });
          if (this.onlineHubLight) this.onlineHubLight.intensity = isNight ? 1.15 : 0.0;
          this.truckHeadlightMats.forEach((hm) => { hm.emissiveIntensity = isNight ? 2.8 : 0.3; });
          this.truckBeamMats.forEach((bm) => { bm.opacity = isNight ? 0.26 : 0.0; });
          this.pulseMats.forEach((pm) => {
            pm.emissiveIntensity = isNight ? 2.6 : 0.85;
            pm.color.setHex(isNight ? 0x60a5fa : 0x3b82f6);
            pm.emissive.setHex(isNight ? 0x38bdf8 : 0x3b82f6);
          });
          if (!isNight && typeof this.applyModelTheme3D === 'function') {
            this.applyModelTheme3D(simState);
          }
  },

  focusNode(id) {
          const pos = id === 'RAW_TERMINAL' ? this.rawTerminalPos : NODE_META[id].pos;
          this.targetOrbit.target.set(pos.x, 0.8, pos.z);
          this.targetOrbit.zoom = 3.15;
          this.targetOrbit.phi = Math.PI * 0.27;
  },

  resetCamera() {
          this.stopFollowCam();
          this.targetOrbit.target.set(0, 0, 1);
          this.targetOrbit.zoom = 1.0;
          this.targetOrbit.theta = Math.PI * 0.24;
          this.targetOrbit.phi = Math.PI * 0.28;
  },

  startFollowCam(mesh, label = '운송 차량') {
          this.followTarget = { mesh, label };
          this.targetOrbit.zoom = 2.35;
          const chip = document.getElementById('follow-cam-chip');
          const txt = document.getElementById('follow-cam-text');
          if (txt) txt.textContent = `${label} 추적 중`;
          if (chip) chip.classList.remove('hidden');
  },

  stopFollowCam() {
          this.followTarget = null;
          const chip = document.getElementById('follow-cam-chip');
          if (chip) chip.classList.add('hidden');
  },

  updateFreeCamera(dt) {
          // 1. Follow-Cam tracking
          if (this.followTarget) {
            if (!this.followTarget.mesh || !this.followTarget.mesh.visible || simState.focusedInteriorId) {
              this.stopFollowCam();
            } else {
              this.targetOrbit.target.lerp(this.followTarget.mesh.position, Math.min(1, dt * 8));
              return;
            }
          }
          // 2. WASD / Q,E Sims-style free keyboard navigation
          const keys = this._keysPressed;
          if (!keys || keys.size === 0) return;
          const panSpd = (26 / Math.max(0.6, this.orbit.zoom)) * dt;
          const sinT = Math.sin(this.orbit.theta);
          const cosT = Math.cos(this.orbit.theta);
          let dx = 0;
          let dz = 0;
          if (keys.has('KeyW') || keys.has('ArrowUp'))    { dx -= sinT * panSpd; dz -= cosT * panSpd; }
          if (keys.has('KeyS') || keys.has('ArrowDown'))  { dx += sinT * panSpd; dz += cosT * panSpd; }
          if (keys.has('KeyA') || keys.has('ArrowLeft'))  { dx -= cosT * panSpd; dz += sinT * panSpd; }
          if (keys.has('KeyD') || keys.has('ArrowRight')) { dx += cosT * panSpd; dz -= sinT * panSpd; }
          if (keys.has('KeyQ')) this.targetOrbit.theta -= 1.35 * dt;
          if (keys.has('KeyE')) this.targetOrbit.theta += 1.35 * dt;
          if (dx !== 0 || dz !== 0) {
            this.targetOrbit.target.x = Math.max(-34, Math.min(34, this.targetOrbit.target.x + dx));
            this.targetOrbit.target.z = Math.max(-21, Math.min(21, this.targetOrbit.target.z + dz));
          }
  },

  setInteriorCameraPreset(preset) {
          if (!simState.focusedInteriorId) return;
          if (preset === 'top') {
            this.targetOrbit.theta = 0.001;
            this.targetOrbit.phi = 0.28;
            this.targetOrbit.zoom = 3.05;
          } else if (preset === 'closeup') {
            this.targetOrbit.theta = Math.PI * 0.14;
            this.targetOrbit.phi = 0.92;
            this.targetOrbit.zoom = 3.55;
          } else {
            this.targetOrbit.theta = Math.PI * 0.24;
            this.targetOrbit.phi = Math.PI * 0.28;
            this.targetOrbit.zoom = 2.85;
          }
  },

  bindPointerControls() {
          let dragging = false, dragMode = 'orbit', startX = 0, startY = 0, moved = false;
          this._keysPressed = new Set();
          this.followTarget = null;

          const pickNode = (e) => {
            const rect = this.canvas.getBoundingClientRect();
            this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            this.raycaster.setFromCamera(this.pointer, this.camera);
            const hits = this.raycaster.intersectObjects(this.hitTargets, false);
            return hits.length > 0 ? hits[0].object.userData.nodeId : null;
          };

          const pickFollowAgent = (e) => {
            if (simState.focusedInteriorId) return null;
            const rect = this.canvas.getBoundingClientRect();
            this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            this.raycaster.setFromCamera(this.pointer, this.camera);
            const candidates = [];
            (this.trucks || []).forEach((tr) => { if (tr.mesh.visible) candidates.push({ mesh: tr.mesh, label: '🚚 운송 트럭' }); });
            (this.onlineDrones || []).forEach((dr) => { if (dr.mesh.visible) candidates.push({ mesh: dr.mesh, label: '🚁 배송 드론' }); });
            for (let i = 0; i < candidates.length; i += 1) {
              const hits = this.raycaster.intersectObject(candidates[i].mesh, true);
              if (hits.length > 0) return candidates[i];
            }
            return null;
          };

          const pickFactoryStage = (e) => {
            if (simState.focusedInteriorId !== 'FACTORY' || !this.facMachineHits || !this.facMachineHits.length) {
              return null;
            }
            const rect = this.canvas.getBoundingClientRect();
            this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            this.raycaster.setFromCamera(this.pointer, this.camera);
            const hits = this.raycaster.intersectObjects(this.facMachineHits, false);
            return hits.length > 0 ? hits[0].object.userData.facStageId : null;
          };

          const pickDcZone = (e) => {
            if (simState.focusedInteriorId !== 'DISTRIBUTOR' || !this.dcZoneHits || !this.dcZoneHits.length) {
              return null;
            }
            const rect = this.canvas.getBoundingClientRect();
            this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            this.raycaster.setFromCamera(this.pointer, this.camera);
            const hits = this.raycaster.intersectObjects(this.dcZoneHits, false);
            return hits.length > 0 ? hits[0].object.userData.dcZoneId : null;
          };

          this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
          this.canvas.addEventListener('pointerdown', (e) => {
            dragging = true;
            dragMode = (e.button === 2 || e.shiftKey) ? 'pan' : 'orbit';
            moved = false;
            startX = e.clientX;
            startY = e.clientY;
          });
          window.addEventListener('pointermove', (e) => {
            if (dragging) {
              const dx = e.clientX - startX; const dy = e.clientY - startY;
              if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
              startX = e.clientX; startY = e.clientY;
              if (dragMode === 'pan') {
                this.stopFollowCam();
                const panFactor = 0.055 / Math.max(0.6, this.orbit.zoom);
                const sinT = Math.sin(this.orbit.theta);
                const cosT = Math.cos(this.orbit.theta);
                this.targetOrbit.target.x = Math.max(-34, Math.min(34, this.targetOrbit.target.x - (dx * cosT + dy * sinT) * panFactor));
                this.targetOrbit.target.z = Math.max(-21, Math.min(21, this.targetOrbit.target.z + (dx * sinT - dy * cosT) * panFactor));
              } else {
                this.targetOrbit.theta -= dx * 0.006;
                this.targetOrbit.phi = Math.max(0.28, Math.min(1.22, this.targetOrbit.phi - dy * 0.005));
              }
              return;
            }
            if (!simState.focusedInteriorId && e.target === this.canvas) {
              const hitId = pickNode(e);
              if (hitId !== this.hoveredNodeId) {
                this.hoveredNodeId = hitId;
                this.canvas.style.cursor = hitId ? 'pointer' : 'grab';
              }
            } else if (simState.focusedInteriorId === 'FACTORY' && e.target === this.canvas) {
              const stageId = pickFactoryStage(e);
              this.canvas.style.cursor = stageId ? 'pointer' : 'grab';
            } else if (simState.focusedInteriorId === 'DISTRIBUTOR' && e.target === this.canvas) {
              const zoneId = pickDcZone(e);
              this.canvas.style.cursor = zoneId ? 'pointer' : 'grab';
            }
          });
          window.addEventListener('pointerup', () => { dragging = false; });
          this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            this.targetOrbit.zoom = Math.max(0.65, Math.min(4.2, this.targetOrbit.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
          }, { passive: false });

          this.canvas.addEventListener('click', (e) => {
            if (moved) return;
            if (simState.focusedInteriorId === 'FACTORY') {
              const stageId = pickFactoryStage(e);
              if (stageId && typeof this._selectFactoryStage === 'function') {
                this._selectFactoryStage(stageId);
              }
              return;
            }
            if (simState.focusedInteriorId === 'DISTRIBUTOR') {
              const zoneId = pickDcZone(e);
              if (zoneId && typeof this._selectDcZone === 'function') {
                this._selectDcZone(zoneId);
              }
              return;
            }
            const agent = pickFollowAgent(e);
            if (agent) {
              this.startFollowCam(agent.mesh, agent.label);
              return;
            }
            const id = pickNode(e);
            if (id) {
              this.stopFollowCam();
              this._selectNode(id);
            }
          });
          this.canvas.addEventListener('dblclick', (e) => {
            const id = pickNode(e);
            if (id) this._focusInterior(id);
          });

          window.addEventListener('keydown', (e) => {
            const tag = e.target && e.target.tagName;
            if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
            if (e.code === 'Escape') {
              this.stopFollowCam();
              return;
            }
            if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
              this._keysPressed.add(e.code);
            }
          });
          window.addEventListener('keyup', (e) => {
            this._keysPressed.delete(e.code);
          });
          window.addEventListener('blur', () => {
            this._keysPressed.clear();
          });
  },

  handleResize() {
          const w = this.canvas.parentElement.clientWidth || window.innerWidth;
          const h = this.canvas.parentElement.clientHeight || window.innerHeight;
          this.viewW = w;
          this.viewH = Math.max(1, h);
          this._labelsDirty = true;
          this.renderer.setSize(w, h, false);
          const aspect = w / this.viewH;
          this.camera.left = -this.frustumBase * aspect * 0.5;
          this.camera.right = this.frustumBase * aspect * 0.5;
          this.camera.top = this.frustumBase * 0.5;
          this.camera.bottom = -this.frustumBase * 0.5;
          this.camera.updateProjectionMatrix();
  },

  updateLabels() {
          const w = this.viewW || this.canvas.clientWidth;
          const h = this.viewH || this.canvas.clientHeight;
          const focused = simState.focusedInteriorId;
          const v = this._projVec;
          const dirty = this._labelsDirty;

          // Update selection / hover CSS classes only when state changes
          if (simState.selectedNodeId !== this._lastSelectedId || this.hoveredNodeId !== this._lastHoveredId) {
            NODE_IDS.forEach((id) => {
              const ref = this.facLabelRefs[id];
              if (!ref) return;
              ref.el.classList.toggle('selected', simState.selectedNodeId === id);
              ref.el.classList.toggle('hovered', this.hoveredNodeId === id);
            });
            if (this.rawTerminalLabelRef) {
              this.rawTerminalLabelRef.el.classList.toggle('hovered', this.hoveredNodeId === 'RAW_TERMINAL');
            }
            this._lastSelectedId = simState.selectedNodeId;
            this._lastHoveredId = this.hoveredNodeId;
          }

          NODE_IDS.forEach((id) => {
            const ref = this.facLabelRefs[id];
            if (ref) {
              const wantDisplay = focused ? 'none' : 'flex';
              if (ref.lastDisplay !== wantDisplay) {
                ref.el.style.display = wantDisplay;
                ref.lastDisplay = wantDisplay;
              }
              if (!focused) {
                const off = this.labelOffsets[id] || { dx: 0, y: 4.5, dz: 0 };
                v.set(NODE_META[id].pos.x + off.dx, off.y, NODE_META[id].pos.z + off.dz).project(this.camera);
                const sx = (v.x * 0.5 + 0.5) * w;
                const sy = (-v.y * 0.5 + 0.5) * h;
                if (dirty || Math.abs(sx - ref.lastX) > 0.25 || Math.abs(sy - ref.lastY) > 0.25) {
                  ref.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
                  ref.lastX = sx;
                  ref.lastY = sy;
                }
              }
            }

            const stList = this.stationLabelRefs[id] || [];
            const showStations = (focused === id);
            for (let i = 0; i < stList.length; i++) {
              const stRef = stList[i];
              const wantStDisplay = showStations ? 'block' : 'none';
              if (stRef.lastDisplay !== wantStDisplay) {
                stRef.el.style.display = wantStDisplay;
                stRef.lastDisplay = wantStDisplay;
              }
              if (showStations) {
                if (id === 'FACTORY') {
                  const fm = simState.facMetrics;
                  const stageList = fm.stages || [];
                  const stageIdx = stageList.findIndex((s) => s.id === stRef.stageKey);
                  const stage = stageIdx >= 0 ? stageList[stageIdx] : stageList[i];
                  const indTheme = getIndustryFactoryTheme(simState.modelId);
                  const themeStage = stageIdx >= 0 ? indTheme.stages[stageIdx] : indTheme.stages[i];
                  const baseName = (themeStage && themeStage.label) || stRef.baseLabel || '';
                  let text = baseName;
                  if (fm.processOpen && stage) {
                    const utilPct = Math.round((stage.lastUtil || 0) * 100);
                    const statusBit = stage.downThisTurn
                      ? `고장(${stage.downRemaining}T)`
                      : (fm.openBottleneckId === stage.id ? `병목 ${utilPct}%` : `${utilPct}%`);
                    const wipBit = stage.id === 'INPUT' ? '' : ` · WIP ${stage.wip}`;
                    text = `${baseName} · ${statusBit}${wipBit}`;
                  }
                  if (stRef.el.textContent !== text) stRef.el.textContent = text;
                  stRef.el.classList.toggle('is-down', Boolean(fm.processOpen && stage && stage.downThisTurn));
                  stRef.el.classList.toggle(
                    'is-bottleneck',
                    Boolean(fm.processOpen && stage && !stage.downThisTurn && fm.openBottleneckId === stage.id)
                  );
                } else if (id === 'DISTRIBUTOR') {
                  const dc = simState.nodes.DISTRIBUTOR;
                  const dm = simState.dcMetrics;
                  const whBypassed = isNodeBypassed('WHOLESALER');
                  const isD2c = simState.modelId === 'd2c';
                  let dcText = stRef.baseLabel || '';
                  const whOps = Boolean(dm && dm.warehouseOpsOpen);
                  let isZoneDown = Boolean(stRef.stageKey === 'DISPATCH' && dc && dc.backlog > 0);
                  if (dc && dm) {
                    if (isD2c) {
                      const slaPct = dm.sameDayOrders > 0
                        ? ((dm.sameDayFulfilled / dm.sameDayOrders) * 100).toFixed(0)
                        : '100';
                      if (stRef.stageKey === 'INBOUND') {
                        if (whOps && dm.inboundDockQueue > 0) {
                          dcText = `01 하역 대기 · ${dm.inboundDockQueue} EA`;
                          isZoneDown = true;
                        } else {
                          dcText = whOps
                            ? `01 랜덤 스토우 · +${dm.lastUnloaded}/${dm.handlingCapa} EA`
                            : `01 랜덤 스토우 · +${dc.lastArrived} EA`;
                        }
                      } else if (stRef.stageKey === 'ASRS') {
                        if (whOps && dm.lastOverflow > 0) {
                          dcText = `02 파드 초과 · +${dm.lastOverflow} EA`;
                          isZoneDown = true;
                        } else {
                          dcText = `02 AGV 파드 · ${dc.oh} EA (${dm.agvAutomation ? 'AGV 3대' : '저속'})`;
                        }
                      } else if (stRef.stageKey === 'CROSSDOCK') dcText = `03 오토배거 · 직통 ${dm.crossDockRate}%`;
                      else if (stRef.stageKey === 'SORTER') dcText = `04 소팅봇 · ${dc.lastShipped}/${dm.fcPickCapa} EA`;
                      else if (stRef.stageKey === 'DISPATCH') dcText = `05 캠프 도크 · SLA ${slaPct}%`;
                    } else {
                      if (stRef.stageKey === 'INBOUND') {
                        if (whOps && dm.inboundDockQueue > 0) {
                          dcText = `01 입고·하역 · 대기 ${dm.inboundDockQueue} EA`;
                          isZoneDown = true;
                        } else {
                          dcText = whOps
                            ? `01 입고·하역 · +${dm.lastUnloaded}/${dm.handlingCapa} EA`
                            : `01 입고·스캔 · +${dc.lastArrived} EA`;
                        }
                      } else if (stRef.stageKey === 'ASRS') {
                        if (whOps && dm.lastOverflow > 0) {
                          dcText = `02 보관 랙 · 초과 +${dm.lastOverflow} EA`;
                          isZoneDown = true;
                        } else {
                          dcText = `02 AS/RS 랙 · ${formatDcOccupancy(dc.oh, dm.capacityMax)} (${dc.oh}/${dm.capacityMax})`;
                        }
                      } else if (stRef.stageKey === 'CROSSDOCK') dcText = `03 크로스도킹 · ${dm.crossDockRate}% (${dm.lastCrossDocked} EA)`;
                      else if (stRef.stageKey === 'SORTER') dcText = `04 자동 분류기 · 출고 ${dc.lastShipped} EA`;
                      else if (stRef.stageKey === 'DISPATCH') {
                        const title = whBypassed ? '05 직배송 출하' : '05 출하 도크';
                        if (dc.backlog > 0) {
                          dcText = `${title} · 미납 ${dc.backlog}`;
                          isZoneDown = true;
                        } else if (whOps) {
                          dcText = `${title} · ${dc.lastShipped}/${dm.handlingCapa} EA`;
                        } else {
                          dcText = `${title} · 정상`;
                        }
                      }
                    }
                  }
                  if (stRef.el.textContent !== dcText) stRef.el.textContent = dcText;
                  stRef.el.classList.toggle('is-down', isZoneDown);
                } else {
                  const indMeta = getIndustryNodeInteriorMeta(id, simState.modelId);
                  const customText = (indMeta.labels && indMeta.labels[stRef.stageKey]) || stRef.baseLabel || '';
                  if (customText && stRef.el.textContent !== customText) {
                    stRef.el.textContent = customText;
                  }
                }
                v.copy(stRef.worldPos).project(this.camera);
                const sx = (v.x * 0.5 + 0.5) * w;
                const sy = (-v.y * 0.5 + 0.5) * h;
                if (dirty || Math.abs(sx - stRef.lastX) > 0.25 || Math.abs(sy - stRef.lastY) > 0.25) {
                  stRef.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
                  stRef.lastX = sx;
                  stRef.lastY = sy;
                }
              }
            }
          });

          if (this.rawTerminalLabelRef) {
            const ref = this.rawTerminalLabelRef;
            const wantDisplay = focused ? 'none' : 'flex';
            if (ref.lastDisplay !== wantDisplay) {
              ref.el.style.display = wantDisplay;
              ref.lastDisplay = wantDisplay;
            }
            if (!focused) {
              v.set(this.rawTerminalPos.x - 0.5, 4.2, this.rawTerminalPos.z + 0.4).project(this.camera);
              const sx = (v.x * 0.5 + 0.5) * w;
              const sy = (-v.y * 0.5 + 0.5) * h;
              if (dirty || Math.abs(sx - ref.lastX) > 0.25 || Math.abs(sy - ref.lastY) > 0.25) {
                ref.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
                ref.lastX = sx;
                ref.lastY = sy;
              }
            }
          }

          const rawStList = this.stationLabelRefs.RAW_TERMINAL || [];
          const showRawStations = (focused === 'RAW_TERMINAL');
          for (let i = 0; i < rawStList.length; i++) {
            const stRef = rawStList[i];
            const wantStDisplay = showRawStations ? 'block' : 'none';
            if (stRef.lastDisplay !== wantStDisplay) {
              stRef.el.style.display = wantStDisplay;
              stRef.lastDisplay = wantStDisplay;
            }
            if (showRawStations) {
              v.copy(stRef.worldPos).project(this.camera);
              const sx = (v.x * 0.5 + 0.5) * w;
              const sy = (-v.y * 0.5 + 0.5) * h;
              if (dirty || Math.abs(sx - stRef.lastX) > 0.25 || Math.abs(sy - stRef.lastY) > 0.25) {
                stRef.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
                stRef.lastX = sx;
                stRef.lastY = sy;
              }
            }
          }

          if (this.onlineLabelRef) {
            const ref = this.onlineLabelRef;
            const wantDisplay = focused ? 'none' : 'flex';
            if (ref.lastDisplay !== wantDisplay) {
              ref.el.style.display = wantDisplay;
              ref.lastDisplay = wantDisplay;
            }
            if (!focused) {
              v.set(this.onlineHubPos.x, 4.0, this.onlineHubPos.z + 0.6).project(this.camera);
              const sx = (v.x * 0.5 + 0.5) * w;
              const sy = (-v.y * 0.5 + 0.5) * h;
              if (dirty || Math.abs(sx - ref.lastX) > 0.25 || Math.abs(sy - ref.lastY) > 0.25) {
                ref.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
                ref.lastX = sx;
                ref.lastY = sy;
              }
            }
          }

          this._labelsDirty = false;
  },

        // Toggle visibility on pre-allocated mesh pools (zero allocations, zero dispose leaks)
};
