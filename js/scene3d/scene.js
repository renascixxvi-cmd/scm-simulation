// 3D 씬 오케스트레이터: 초기화, 운송 에이전트, 턴 상태 동기화, 렌더 루프.
// 세부 빌더는 materials.js, siteAndExteriors.js, interiors.js, labelsAndControls.js에 분리되어 있습니다.
// simState를 읽어 그림만 갱신하며 턴을 진행하지 않습니다.

import { NODE_IDS, NODE_META } from '../config.js';
import { simState, getPipeSum, isNodeBypassed } from '../engine/simulation.js';
import { getNodeBullwhip } from '../engine/kpi.js';
import { materialMethods } from './materials.js';
import { siteAndExteriorMethods } from './siteAndExteriors.js';
import { interiorMethods } from './interiors.js';
import { factoryInteriorMethods } from './factoryInterior.js';
import { dcInteriorMethods } from './dcInterior.js';
import { nodeIndustryInteriorMethods } from './nodeIndustryInteriors.js';
import { modelTheme3dMethods } from './modelTheme3d.js';
import { simsEffectMethods } from './simsEffects.js';
import { labelAndControlMethods } from './labelsAndControls.js';

const THREE = globalThis.THREE;

function getNodeBWE(id) {
  return getNodeBullwhip(simState.history, id);
}

export class SupplyChain3D {
        constructor(canvas, hooks = {}) {
          this._selectNode = hooks.selectNode;
          this._focusInterior = hooks.focusInterior;
          this._selectFactoryStage = hooks.selectFactoryStage;
          this._selectDcZone = hooks.selectDcZone;
          this.canvas = canvas;
          this.scene = new THREE.Scene();
          this.scene.background = new THREE.Color(0xf1f5f9);
          this.scene.fog = new THREE.Fog(0xf1f5f9, 85, 190);

          this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
          this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
          this.renderer.shadowMap.enabled = true;
          this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
          this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
          this.renderer.toneMappingExposure = 1.06;

          this.frustumBase = 52;
          this.viewW = canvas.clientWidth || window.innerWidth;
          this.viewH = Math.max(1, canvas.clientHeight || window.innerHeight);
          const aspect = this.viewW / this.viewH;
          this.camera = new THREE.OrthographicCamera(
            -this.frustumBase * aspect * 0.5, this.frustumBase * aspect * 0.5,
            this.frustumBase * 0.5, -this.frustumBase * 0.5,
            0.1, 300
          );

          this.orbit = { theta: Math.PI * 0.24, phi: Math.PI * 0.28, zoom: 1.0, target: new THREE.Vector3(0, 0, 1) };
          this.targetOrbit = { theta: Math.PI * 0.24, phi: Math.PI * 0.28, zoom: 1.0, target: new THREE.Vector3(0, 0, 1) };

          this.cutawayIds = [...NODE_IDS, 'RAW_TERMINAL'];
          this.exteriors = {};
          this.exteriorMats = {};
          this.interiors = {};
          this.interiorWalls = {};
          this.fadeStates = {};
          this.ringMeshes = {};
          this.statusBeacons = {};
          this.hitTargets = [];
          this.stationAnchors = {};
          this.facLabelEls = {};
          this.facLabelRefs = {};
          this.stationLabelRefs = {};
          this.rawTerminalLabelRef = null;
          this.onlineLabelRef = null;

          this.routes = [];
          this.routeCache = {};
          this.trucks = [];
          this.pulsePool = [];
          this.posArcs = [];
          this.nightLampPools = [];
          this.streetLampMat = null;
          this.nightWarmMats = [];
          this.truckHeadlightMats = [];
          this.truckBeamMats = [];
          this.truckBrakeLightMats = [];
          this.pulseMats = [];
          this.gridMat = null;

          // Custom per-facility label anchor offsets to minimize overlap with roofs & neighbors
          this.labelOffsets = {
            SUPPLIER:    { dx: -0.6, y: 4.9, dz: -0.6 },
            FACTORY:     { dx:  0.0, y: 5.5, dz: -0.8 },
            DISTRIBUTOR: { dx:  0.6, y: 5.2, dz: -0.6 },
            WHOLESALER:  { dx: -0.5, y: 4.5, dz:  0.4 },
            RETAILER:    { dx:  0.6, y: 4.6, dz:  0.6 }
          };

          // Stage 2: Balance objects (with 3D cutaway interior)
          this.rawTerminalPos = { x: -24, z: 10 };
          this.rawTerminalGroup = null;
          this.rawTerminalSigMat = null;
          this.rawTerminalLabelEl = null;

          // Stage 2: Retailer pedestrians
          this.retailExtPeds = [];
          this.retailExtWalkers = [];
          this.retailDoorLeft = null;
          this.retailDoorRight = null;
          this.retailAlertBar = null;

          // Stage 2: Online Hub position adjusted
          this.onlineHubPos = { x: 8.0, z: 18.0 };
          this.onlineHubGroup = null;
          this.onlineHubWindows = [];
          this.onlineHubRing = null;
          this.onlineHubLight = null;
          this.onlineOrderArcs = [];
          this.onlineOrderPulses = [];
          this.onlineDroneArcs = [];
          this.onlineDrones = [];
          this.onlineLabelEl = null;

          // Interior animation refs & pre-allocated stock mesh pools (zero per-turn GC)
          this.anim = {
            rawGateArm: null, rawWarnBulb: null, rawTruck: null, rawBeltItems: [], rawBufferGroup: new THREE.Group(),
            supCrane: null, supWarnBulb: null, supYardGroup: new THREE.Group(), supDockGroup: new THREE.Group(),
            facWarnLight: null, facStarveBulb: null, facOvertimeLamp: null, facOvertimeWorkers: [],
            facConveyorBoxes: [], facRobotArms: [], facWipGroup: new THREE.Group(), facRejectGroup: new THREE.Group(),
            dcRackStockGroup: new THREE.Group(), dcStacker: null, dcSorterBoxes: [], dcAgvs: [],
            whPalletGroup: new THREE.Group(), whAccumGroup: new THREE.Group(), whForklifts: [],
            retShelfStockGroup: new THREE.Group(), retOnlineGroup: new THREE.Group(), retStockoutStrips: [],
            retPosScanner: null, retShoppers: [], retPosPulses: []
          };
          this.stockPools = {
            rawBuffer: [],
            supYard: [],
            supDock: [],
            facWip: [],
            facReject: [],
            dcRack: [],
            whPallet: [],
            whAccum: [],
            retShelf: [],
            retOnline: []
          };

          this.raycaster = new THREE.Raycaster();
          this.pointer = new THREE.Vector2();
          this.hoveredNodeId = null;
          this._lastSelectedId = null;
          this._lastHoveredId = null;
          this._labelsDirty = true;

          // Reusable scratch vectors (zero per-frame allocations)
          this._upVec = new THREE.Vector3(0, 1, 0);
          this._tmpNormal = new THREE.Vector3();
          this._projVec = new THREE.Vector3();

          this.initMaterials();
          this.initLights();
          this.buildSiteAndRoads();
          this.buildArchitecturalTrees();
          this.buildExteriors();
          this.buildAllInteriors();
          this.buildAgentPools();
          this.buildPosArcs();
          this.buildRawMaterialTerminal();
          this.buildOnlineConsumerHub();
          this.buildModelThemes();
          this.buildAllNodeIndustryInteriors();
          this.buildSimsEffects();
          this.initLabels();
          this.bindPointerControls();
          this.handleResize();
        }


        buildAgentPools() {
          const wheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.10, 10);
          wheelGeo.rotateX(Math.PI / 2);
          const beamGeo = new THREE.ConeGeometry(0.42, 1.4, 8, 1, true);
          beamGeo.rotateZ(Math.PI / 2);
          const coreGeo = new THREE.SphereGeometry(0.22, 12, 12);
          const haloGeo = new THREE.SphereGeometry(0.36, 12, 12);

          // Shared headlight & beam materials (reduces per-truck uniform updates)
          const sharedHlMat = new THREE.MeshStandardMaterial({
            color: 0xfef9c3, emissive: 0xfef08a, emissiveIntensity: 0.3, roughness: 0.2
          });
          const sharedBeamMat = new THREE.MeshBasicMaterial({
            color: 0xfef08a, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide
          });
          this.truckHeadlightMats.push(sharedHlMat);
          this.truckBeamMats.push(sharedBeamMat);

          // Per-theme truck livery materials (repainted dynamically when industry model changes)
          this.truckThemeMats = {
            cargo: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }),
            cab: new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4 }),
            bulkCargo: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 }),
            bulkCab: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42 })
          };

          this.routes.forEach((rt, rIdx) => {
            for (let i = 0; i < 3; i++) {
              const truck = new THREE.Group();
              const cargo = new THREE.Mesh(
                new THREE.BoxGeometry(rt.bulk ? 1.52 : 1.28, 0.72, 0.68),
                rt.bulk ? this.truckThemeMats.bulkCargo : this.truckThemeMats.cargo
              );
              cargo.position.set(-0.16, 0.54, 0); cargo.castShadow = true; this.addEdges(cargo, 0.32);

              const cab = new THREE.Mesh(
                new THREE.BoxGeometry(0.48, 0.58, 0.64),
                rt.bulk ? this.truckThemeMats.bulkCab : this.truckThemeMats.cab
              );
              cab.position.set(0.76, 0.47, 0); cab.castShadow = true; this.addEdges(cab, 0.24);

              const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.54), this.mats.glass);
              windshield.position.set(1.01, 0.56, 0);
              const deflector = new THREE.Mesh(
                new THREE.BoxGeometry(0.22, 0.12, 0.56),
                rt.bulk ? this.truckThemeMats.bulkCab : this.truckThemeMats.cab
              );
              deflector.position.set(0.68, 0.80, 0);

              const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.10, 0.56), this.mats.darkSlate);
              chassis.position.set(0.10, 0.18, 0);
              [[-0.55, -0.32], [-0.55, 0.32], [0.68, -0.32], [0.68, 0.32]].forEach(([wx, wz]) => {
                const w = new THREE.Mesh(wheelGeo, this.mats.darkSlate);
                w.position.set(wx, 0.14, wz);
                truck.add(w);
              });

              const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.12), sharedHlMat);
              hlL.position.set(1.01, 0.34, -0.20);
              const hlR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.12), sharedHlMat);
              hlR.position.set(1.01, 0.34, 0.20);
              const beam = new THREE.Mesh(beamGeo, sharedBeamMat);
              beam.position.set(1.70, 0.30, 0);

              // Red Brake Lights for congestion & disruption
              const brakeMat = new THREE.MeshStandardMaterial({
                color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 0.0, roughness: 0.3
              });
              const bkL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.10, 0.12), brakeMat);
              bkL.position.set(-0.93, 0.38, -0.24);
              const bkR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.10, 0.12), brakeMat);
              bkR.position.set(-0.93, 0.38, 0.24);
              this.truckBrakeLightMats.push(brakeMat);

              truck.add(cargo, cab, windshield, deflector, chassis, hlL, hlR, beam, bkL, bkR);
              this.scene.add(truck);
              this.trucks.push({ mesh: truck, route: rt, slotIdx: i, phase: i * 0.33 + rIdx * 0.11, brakeMat });
            }

            // Upstream order pulse with core sphere + outer glow halo
            const pulseGroup = new THREE.Group();
            const pulseMat = new THREE.MeshStandardMaterial({
              color: 0x3b82f6, emissive: 0x3b82f6, emissiveIntensity: 0.85, roughness: 0.18
            });
            const core = new THREE.Mesh(coreGeo, pulseMat);
            const haloMat = new THREE.MeshBasicMaterial({
              color: 0x60a5fa, transparent: true, opacity: 0.32, depthWrite: false
            });
            const halo = new THREE.Mesh(haloGeo, haloMat);
            pulseGroup.add(core, halo);
            this.scene.add(pulseGroup);
            this.pulseMats.push(pulseMat);
            this.pulsePool.push({ mesh: pulseGroup, mat: pulseMat, haloMat, route: rt, phase: rIdx * 0.22 });
          });
        }

        buildPosArcs() {
          const retPos = new THREE.Vector3(NODE_META.RETAILER.pos.x, 2.5, NODE_META.RETAILER.pos.z);
          ['SUPPLIER', 'FACTORY', 'DISTRIBUTOR'].forEach((tid, idx) => {
            const end = new THREE.Vector3(NODE_META[tid].pos.x, 2.8, NODE_META[tid].pos.z);
            const mid = new THREE.Vector3((retPos.x + end.x) * 0.5, 10.5 + idx * 1.5, (retPos.z + end.z) * 0.5);
            const curve = new THREE.QuadraticBezierCurve3(retPos, mid, end);
            const arc = new THREE.Mesh(
              new THREE.TubeGeometry(curve, 32, 0.08, 6, false),
              new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.55 })
            );
            arc.visible = false;
            this.scene.add(arc);
            this.posArcs.push(arc);
          });
        }


        cacheRouteMetrics(state) {
          const whBypassed = isNodeBypassed('WHOLESALER');
          for (let i = 0; i < this.routes.length; i++) {
            const rt = this.routes[i];
            const routeActive = rt.isDirectBypass
              ? whBypassed
              : !(whBypassed && (rt.key === 'DC_TO_WH' || rt.key === 'WH_TO_RET'));
            const pipeQty = routeActive ? getPipeSum(rt.pipeKey || rt.key) : 0;
            let activeTruckCount = routeActive ? 1 : 0;
            if (!routeActive || pipeQty <= 0) activeTruckCount = 0;
            else if (pipeQty > 80) activeTruckCount = 3;
            else if (pipeQty > 30) activeTruckCount = 2;

            const destNode = state.nodes[rt.targetId];
            const lastOrderQty = destNode ? destNode.lastOrder : 40;
            const bwe = rt.targetId ? (getNodeBWE(rt.targetId) || 1.0) : 1.0;
            const pulseScale = routeActive
              ? Math.min(2.2, Math.max(0.75, (lastOrderQty / 40) * Math.sqrt(bwe)))
              : 0;

            this.routeCache[rt.key] = {
              routeActive,
              pipeQty,
              activeTruckCount,
              lastOrderQty,
              bwe,
              pulseScale
            };
          }
        }

        syncTurnState(state) {
          NODE_IDS.forEach((id) => {
            const n = state.nodes[id];
            const isDanger = n.backlog > 0;
            const isWarn = !isDanger && n.oh < n.safetyStock * 0.6;
            const col = isDanger ? 0xef4444 : (isWarn ? 0xf59e0b : 0x10b981);

            const ring = this.ringMeshes[id];
            if (ring) ring.material.color.setHex(col);

            const beacon = this.statusBeacons[id];
            if (beacon) {
              beacon.mat.color.setHex(col);
              beacon.mat.emissive.setHex(col);
              beacon.state = isDanger ? 'danger' : (isWarn ? 'warn' : 'ok');
            }
          });
          const rawRing = this.ringMeshes.RAW_TERMINAL;
          const rawQueue = state.rawMetrics ? state.rawMetrics.pendingQueue : 0;
          if (rawRing) {
            const rawCol = state.disruption ? 0xef4444 : (rawQueue > 0 ? 0xf59e0b : 0x10b981);
            rawRing.material.color.setHex(rawCol);
          }
          if (this.rawTerminalSigMat) {
            const sigCol = state.disruption ? 0xef4444 : 0x10b981;
            this.rawTerminalSigMat.color.setHex(sigCol);
            this.rawTerminalSigMat.emissive.setHex(sigCol);
          }

          const ret = state.nodes.RETAILER;
          if (ret && this.retailAlertBar) {
            const rm = state.retMetrics;
            this.retailAlertBar.visible = ret.backlog > 0 || rm.lastLostSales > 0;
            const qVis = ret.backlog > 0 ? Math.min(this.retailExtPeds.length, Math.max(1, Math.round(ret.backlog / 25))) : 0;
            this.retailExtPeds.forEach((p, idx) => { p.visible = idx < qVis; });
          }
          this.cacheRouteMetrics(state);
          this.applyCutawayVisibility();
          this.applyModelTheme3D(state);
          this.syncDcVisualState(state);
          this.syncAllNodeIndustryInteriors(state);
          this.syncBuildingUpgrades(state);
          this.emitTurnEventPopups(state);
          this.syncDynamicInteriorStocks(state);
        }

        render(timeSec, dt, turnProgress = 0) {
          if (typeof this.updateFreeCamera === 'function') {
            this.updateFreeCamera(dt);
          }
          const damp = Math.min(1, dt * 6.5);
          this.orbit.theta += (this.targetOrbit.theta - this.orbit.theta) * damp;
          this.orbit.phi += (this.targetOrbit.phi - this.orbit.phi) * damp;
          this.orbit.zoom += (this.targetOrbit.zoom - this.orbit.zoom) * damp;
          this.orbit.target.lerp(this.targetOrbit.target, damp);

          const R = 68;
          this.camera.position.set(
            this.orbit.target.x + R * Math.sin(this.orbit.phi) * Math.sin(this.orbit.theta),
            this.orbit.target.y + R * Math.cos(this.orbit.phi),
            this.orbit.target.z + R * Math.sin(this.orbit.phi) * Math.cos(this.orbit.theta)
          );
          this.camera.lookAt(this.orbit.target);
          this.camera.zoom = this.orbit.zoom;
          this.camera.updateProjectionMatrix();

          // Cutaway fade + ring hover/selection feedback + rooftop status beacon pulse
          this.cutawayIds.forEach((id) => {
            const bypassed = isNodeBypassed(id);
            const targetVis = (bypassed || simState.focusedInteriorId === id) ? 0.0 : 1.0;
            this.fadeStates[id] += (targetVis - this.fadeStates[id]) * Math.min(1, dt * 7);
            const f = bypassed ? 0.0 : this.fadeStates[id];
            const shell = this.exteriors[id];
            if (shell) {
              shell.visible = !bypassed && f > 0.04;
              shell.position.y = (1 - f) * 3.4;
              const matList = this.exteriorMats[id];
              if (matList) {
                const fading = f < 0.99;
                for (let mIdx = 0; mIdx < matList.length; mIdx++) {
                  const item = matList[mIdx];
                  if (fading) {
                    item.mat.transparent = true;
                    item.mat.opacity = item.baseOpacity * f;
                  } else if (item.mat.opacity !== item.baseOpacity || item.mat.transparent !== item.baseTransparent) {
                    item.mat.transparent = item.baseTransparent;
                    item.mat.opacity = item.baseOpacity;
                  }
                }
              }
            }

            const ring = this.ringMeshes[id];
            if (ring) {
              ring.visible = !bypassed && !simState.focusedInteriorId;
              const isFocus = (this.hoveredNodeId === id || simState.selectedNodeId === id);
              const targetScale = isFocus ? 1.055 : 1.0;
              const s = ring.scale.x + (targetScale - ring.scale.x) * Math.min(1, dt * 10);
              ring.scale.set(s, s, s);
              ring.material.opacity = isFocus ? 0.96 : 0.72;
            }

            const beacon = this.statusBeacons[id];
            if (beacon) {
              beacon.mesh.visible = !bypassed && !simState.focusedInteriorId;
              if (beacon.state === 'danger') {
                const p = 0.5 + 0.5 * Math.sin(timeSec * 6.5);
                beacon.mat.emissiveIntensity = 0.75 + p * 1.9;
                beacon.mesh.scale.setScalar(1.0 + p * 0.28);
              } else if (beacon.state === 'warn') {
                const p = 0.5 + 0.5 * Math.sin(timeSec * 3.2);
                beacon.mat.emissiveIntensity = 0.55 + p * 0.85;
                beacon.mesh.scale.setScalar(1.0 + p * 0.12);
              } else {
                beacon.mat.emissiveIntensity = simState.nightMode ? 0.95 : 0.45;
                beacon.mesh.scale.setScalar(1.0);
              }
            }
          });

          const runMult = simState.running ? simState.speed : 0.45;
          const isFocused = Boolean(simState.focusedInteriorId);

          // =====================================================================
          // DATA-DRIVEN TRUCKS (USES CACHED ROUTE METRICS)
          // =====================================================================
          for (let i = 0; i < this.trucks.length; i++) {
            const tr = this.trucks[i];
            const pipeKey = tr.route.key;
            const cached = this.routeCache[pipeKey];
            const activeTruckCount = cached ? cached.activeTruckCount : 1;
            const isVisible = tr.slotIdx < activeTruckCount && !isFocused;
            tr.mesh.visible = isVisible;

            if (isVisible) {
              const destNode = simState.nodes[tr.route.targetId];
              const hasCongestion = (pipeKey === 'RAW_IN' && simState.disruption) ||
                                    (destNode && destNode.backlog > 0) ||
                                    (pipeKey === 'SUP_TO_FAC' && simState.disruption);

              const isRawExpedite = (pipeKey === 'RAW_IN' && simState.rawMetrics && simState.rawMetrics.expedite);
              const speedFactor = isRawExpedite ? 1.65 : (hasCongestion ? 0.35 : 1.0);
              const u = (tr.phase + timeSec * 0.12 * runMult * speedFactor) % 1;
              const pos = tr.route.curve.getPointAt(u);
              const tan = tr.route.curve.getTangentAt(u);

              this._tmpNormal.crossVectors(this._upVec, tan);
              this._tmpNormal.y = 0;
              if (this._tmpNormal.lengthSq() > 1e-6) this._tmpNormal.normalize();
              const laneOffset = -0.32;

              tr.mesh.position.set(
                pos.x + this._tmpNormal.x * laneOffset,
                0.08,
                pos.z + this._tmpNormal.z * laneOffset
              );
              tr.mesh.rotation.y = -Math.atan2(tan.z, tan.x);

              if (tr.brakeMat) {
                const targetBrakeGlow = hasCongestion ? 1.8 : 0.0;
                tr.brakeMat.emissiveIntensity += (targetBrakeGlow - tr.brakeMat.emissiveIntensity) * Math.min(1, dt * 6);
                tr.brakeMat.color.setHex(hasCongestion ? 0xef4444 : 0x450a0a);
              }
            }
          }

          // =====================================================================
          // ORDER PULSES (USES CACHED BWE & ORDER SCALE)
          // =====================================================================
          for (let i = 0; i < this.pulsePool.length; i++) {
            const pl = this.pulsePool[i];
            const cached = this.routeCache[pl.route.key];
            const routeActive = cached ? cached.routeActive !== false : true;
            const lastOrderQty = cached ? cached.lastOrderQty : 40;
            const isVisible = routeActive && lastOrderQty > 0 && !isFocused;
            pl.mesh.visible = isVisible;

            if (isVisible) {
              const u = 1 - ((pl.phase + timeSec * 0.24 * runMult) % 1);
              const pos = pl.route.curve.getPointAt(u);
              const tan = pl.route.curve.getTangentAt(u);

              this._tmpNormal.crossVectors(this._upVec, tan);
              this._tmpNormal.y = 0;
              if (this._tmpNormal.lengthSq() > 1e-6) this._tmpNormal.normalize();
              const pulseLaneOffset = 0.34;

              pl.mesh.position.set(
                pos.x + this._tmpNormal.x * pulseLaneOffset,
                1.05 + Math.sin(timeSec * 5.0 + pl.phase * 10) * 0.06,
                pos.z + this._tmpNormal.z * pulseLaneOffset
              );

              const scaleFactor = cached ? cached.pulseScale : 1.0;
              pl.mesh.scale.setScalar(scaleFactor);
              if (pl.mat) {
                pl.mat.emissiveIntensity = simState.nightMode ? (2.2 * scaleFactor) : (0.85 * scaleFactor);
              }
              if (pl.haloMat) {
                pl.haloMat.opacity = Math.min(0.55, 0.24 + (scaleFactor - 0.75) * 0.16);
              }
            }
          }

          // Retailer Walkers & Sliding Doors
          if (this.exteriors.RETAILER && this.exteriors.RETAILER.visible) {
            this.retailExtPeds.forEach((p, idx) => {
              if (!p.visible) return;
              const sway = Math.sin(timeSec * 3.2 + idx * 0.9) * 0.18;
              p.userData.legL.rotation.x = sway;
              p.userData.legR.rotation.x = -sway;
            });

            const retNode = simState.nodes.RETAILER;
            const rm = simState.retMetrics;
            const offlineShare = Math.max(0.15, (100 - rm.onlineShare) / 100);
            const activeWalkers = Math.max(1, Math.round(this.retailExtWalkers.length * offlineShare));
            const isStockout = Boolean(retNode && (retNode.backlog > 0 || rm.lastLostSales > 0));
            let someoneNearDoor = false;

            this.retailExtWalkers.forEach((w, idx) => {
              if (idx >= activeWalkers) { w.mesh.visible = false; return; }
              const cyc = (timeSec * w.speed * Math.max(0.45, runMult) + w.phase) % 1;
              if (cyc < 0.36) {
                const p = cyc / 0.36;
                w.mesh.visible = true;
                w.mesh.position.set(w.startX + (w.entryX - w.startX) * p, 0.16, w.startZ + (1.52 - w.startZ) * p);
                w.mesh.rotation.y = Math.atan2(w.entryX - w.startX, 1.52 - w.startZ);
                w.bag.visible = false;
                const walk = Math.sin(timeSec * 8.5 + idx) * 0.28;
                w.mesh.userData.legL.rotation.x = walk; w.mesh.userData.legR.rotation.x = -walk;
                if (p > 0.72) someoneNearDoor = true;
              } else if (cyc < 0.56) {
                w.mesh.visible = false;
                if (cyc < 0.42 || cyc > 0.50) someoneNearDoor = true;
              } else if (cyc < 0.92) {
                const p = (cyc - 0.56) / 0.36;
                w.mesh.visible = true;
                w.mesh.position.set(w.entryX + (w.startX - w.entryX) * p, 0.16, 1.52 + (w.startZ - 1.52) * p);
                w.mesh.rotation.y = Math.atan2(w.startX - w.entryX, w.startZ - 1.52);
                const walkedOutEmpty = isStockout && ((idx + 1) / activeWalkers <= rm.lostSalesRate / 100);
                w.bag.visible = !walkedOutEmpty;
                const walk = Math.sin(timeSec * (walkedOutEmpty ? 11.0 : 8.0) + idx) * 0.28;
                w.mesh.userData.legL.rotation.x = walk; w.mesh.userData.legR.rotation.x = -walk;
                if (p < 0.26) someoneNearDoor = true;
              } else {
                w.mesh.visible = false;
              }
            });

            if (this.retailDoorLeft && this.retailDoorRight) {
              const targetOffset = someoneNearDoor ? 0.56 : 0.29;
              const dDamp = Math.min(1, dt * 8.0);
              this.retailDoorLeft.position.x += (-targetOffset - this.retailDoorLeft.position.x) * dDamp;
              this.retailDoorRight.position.x += (targetOffset - this.retailDoorRight.position.x) * dDamp;
            }
          }

          // =====================================================================
          // DRONES HOVERING & VERTICAL TAKEOFF / LANDING MOTION
          // =====================================================================
          const onlinePct = simState.retMetrics.onlineShare;
          const showOnlineFlow = !isFocused && onlinePct > 0;
          if (this.onlineHubRing) {
            const rp = (timeSec * 0.75) % 1;
            this.onlineHubRing.mesh.visible = onlinePct > 0;
            this.onlineHubRing.mesh.scale.setScalar(1.0 + rp * 2.1);
            this.onlineHubRing.mat.opacity = Math.max(0, (1 - rp) * 0.72);
          }
          this.onlineOrderPulses.forEach((op) => {
            const vis = showOnlineFlow && onlinePct >= op.minShare;
            op.mesh.visible = vis;
            if (vis) {
              const u = (op.phase + timeSec * (0.28 + (onlinePct / 100) * 0.28) * Math.max(0.4, runMult)) % 1;
              op.mesh.position.copy(op.curve.getPointAt(u));
            }
          });
          this.onlineDrones.forEach((dr) => {
            const vis = showOnlineFlow && onlinePct >= dr.minShare;
            dr.mesh.visible = vis;
            if (vis) {
              const cyc = (dr.phase + timeSec * (0.13 + (onlinePct / 100) * 0.13) * Math.max(0.4, runMult)) % 1;
              const outbound = cyc < 0.5;
              const subCyc = outbound ? (cyc * 2) : ((cyc - 0.5) * 2);

              let u, hoverOffset = 0;
              if (subCyc < 0.15) {
                u = outbound ? 0.001 : 0.999;
                hoverOffset = (subCyc / 0.15) * 0.6;
              } else if (subCyc > 0.85) {
                u = outbound ? 0.999 : 0.001;
                hoverOffset = (1 - (subCyc - 0.85) / 0.15) * 0.6;
              } else {
                const cruiseT = (subCyc - 0.15) / 0.70;
                u = outbound ? cruiseT : (1 - cruiseT);
                hoverOffset = 0.6;
              }

              const pos = dr.curve.getPointAt(Math.max(0.001, Math.min(0.999, u)));
              const tan = dr.curve.getTangentAt(Math.max(0.001, Math.min(0.999, u)));
              dr.mesh.position.set(pos.x, pos.y + hoverOffset + Math.sin(timeSec * 7.5) * 0.06, pos.z);
              dr.mesh.rotation.y = -Math.atan2(outbound ? tan.z : -tan.z, outbound ? tan.x : -tan.x);
              if (dr.mesh.userData.parcel) dr.mesh.userData.parcel.visible = outbound;
              if (dr.mesh.userData.rotors) dr.mesh.userData.rotors.forEach((r) => { r.rotation.y += dt * 26; });
            }
          });

          if (typeof this.animateModelTheme === 'function') {
            this.animateModelTheme(simState, timeSec, dt, runMult);
          }
          // Factory exterior smokestack steam puffs
          if (!isFocused && this.facSteamPuffs && this.facSteamPuffs.length) {
            const fm = simState.facMetrics;
            const active = fm && fm.lastProd > 0;
            this.facSteamPuffs.forEach((pf) => {
              pf.mesh.visible = active;
              if (active) {
                const u = (pf.phase + timeSec * 0.28 * Math.max(0.5, runMult)) % 1;
                pf.mesh.position.set(-2.4 + u * 0.55, 4.95 + u * 1.95, -1.4 - u * 0.25);
                pf.mesh.scale.setScalar(0.65 + u * 1.15);
                pf.mat.opacity = Math.max(0, (1 - u) * 0.55);
              }
            });
          }
          if (typeof this.animateNodeIndustryInteriors === 'function') {
            this.animateNodeIndustryInteriors(simState, timeSec, dt, runMult);
          }
          if (typeof this.animateSimsEffects === 'function') {
            this.animateSimsEffects(simState, timeSec, dt, runMult, turnProgress);
          }

          // Smart Wall Culling for active interior cutaway (always hides front walls facing camera)
          if (simState.focusedInteriorId) {
            const walls = this.interiorWalls[simState.focusedInteriorId];
            if (walls) {
              const sinT = Math.sin(this.orbit.theta);
              const cosT = Math.cos(this.orbit.theta);
              walls.wallN.visible = cosT >= 0;
              walls.wallS.visible = cosT < 0;
              walls.wallW.visible = sinT >= 0;
              walls.wallE.visible = sinT < 0;
            }
          }

          // Interior Cutaway Animations
          if (this.interiors.RAW_TERMINAL && this.interiors.RAW_TERMINAL.visible) {
            const isDisrupted = Boolean(simState.disruption);
            if (this.anim.rawWarnBulb) {
              this.anim.rawWarnBulb.mesh.visible = isDisrupted;
              if (isDisrupted) {
                this.anim.rawWarnBulb.mat.emissiveIntensity = 0.8 + 1.8 * (0.5 + 0.5 * Math.sin(timeSec * 8.5));
              }
            }
            if (this.anim.rawGateArm) {
              const targetRotZ = isDisrupted ? 0.0 : -Math.PI * 0.42;
              this.anim.rawGateArm.rotation.z += (targetRotZ - this.anim.rawGateArm.rotation.z) * Math.min(1, dt * 7.5);
            }
            const rawSpeed = isDisrupted ? 0.0 : Math.max(0.5, runMult);
            this.anim.rawBeltItems.forEach((it) => {
              const u = (it.phase + timeSec * 0.24 * rawSpeed) % 1;
              it.mesh.position.z = 0.65 - u * 2.55;
            });
            if (this.anim.rawTruck) {
              if (isDisrupted) {
                // Held before closed barrier
                this.anim.rawTruck.position.z += (0.55 - this.anim.rawTruck.position.z) * Math.min(1, dt * 4.5);
              } else {
                const cyc = (timeSec * 0.18 * Math.max(0.5, runMult)) % 1;
                if (cyc < 0.35) {
                  const p = cyc / 0.35;
                  this.anim.rawTruck.position.z = 1.95 - p * 1.85;
                } else if (cyc < 0.58) {
                  // Weighing & inspection pause on weighbridge
                  this.anim.rawTruck.position.z = 0.10;
                } else {
                  const p = (cyc - 0.58) / 0.42;
                  this.anim.rawTruck.position.z = 0.10 - p * 2.15;
                }
              }
            }
          }

          if (this.interiors.SUPPLIER && this.interiors.SUPPLIER.visible && this.anim.supCrane) {
            const isDisrupted = Boolean(simState.disruption);
            if (this.anim.supWarnBulb) {
              this.anim.supWarnBulb.mesh.visible = isDisrupted;
              if (isDisrupted) {
                this.anim.supWarnBulb.mat.emissiveIntensity = 0.8 + 1.6 * (0.5 + 0.5 * Math.sin(timeSec * 8.0));
              }
            }
            if (!isDisrupted) {
              const moqBoost = 1 + (simState.supMetrics.moq / 80);
              const cyc = (timeSec * 0.22 * moqBoost * Math.max(0.5, runMult)) % 1;
              let cx, hy, carry;
              if (cyc < 0.14) {
                // Lower hook to pick coil from Yard
                cx = -2.1; hy = 1.92 - (cyc / 0.14) * 0.62; carry = cyc > 0.10;
              } else if (cyc < 0.26) {
                // Lift coil
                cx = -2.1; hy = 1.30 + ((cyc - 0.14) / 0.12) * 0.62; carry = true;
              } else if (cyc < 0.56) {
                // Carry coil across to Bulk Dock
                const p = (cyc - 0.26) / 0.30;
                cx = -2.1 + p * 4.2; hy = 1.92; carry = true;
              } else if (cyc < 0.70) {
                // Lower & release coil at Dock
                const p = (cyc - 0.56) / 0.14;
                cx = 2.1; hy = 1.92 - Math.sin(p * Math.PI) * 0.55; carry = p < 0.5;
              } else {
                // Return empty hook to Yard
                const p = (cyc - 0.70) / 0.30;
                cx = 2.1 - p * 4.2; hy = 1.92; carry = false;
              }
              this.anim.supCrane.group.position.x = cx;
              this.anim.supCrane.hook.position.y = hy;
              this.anim.supCrane.loadCoil.visible = carry;
            }
          }

          if (this.interiors.FACTORY && this.interiors.FACTORY.visible) {
            this.animateFactoryInterior(simState, timeSec, dt, runMult);
          }

          if (this.interiors.DISTRIBUTOR && this.interiors.DISTRIBUTOR.visible) {
            this.animateDcInterior(simState, timeSec, dt, runMult);
          }

          if (this.interiors.WHOLESALER && this.interiors.WHOLESALER.visible) {
            const act = simState.whMetrics.activityMult;
            // Forklift X-axis shuttle between Pallet Zone (-1.2) and Packing Table (+0.85)
            this.anim.whForklifts.forEach((f) => {
              const cyc = (timeSec * 0.24 * act * Math.max(0.5, runMult) + f.phase) % 1;
              let fx, fy, heading, carry;
              if (cyc < 0.45) {
                const p = cyc / 0.45;
                fx = -1.15 + p * 1.95;
                fy = 0.22 + Math.sin(p * Math.PI) * 0.16;
                heading = 0;
                carry = true;
              } else if (cyc < 0.55) {
                fx = 0.80; fy = 0.14; heading = 0; carry = false;
              } else {
                const p = (cyc - 0.55) / 0.45;
                fx = 0.80 - p * 1.95;
                fy = 0.14;
                heading = Math.PI;
                carry = false;
              }
              f.group.position.set(fx, 0.24, f.laneZ);
              f.group.rotation.y = heading;
              f.fork.position.y = fy;
              f.cargo.visible = carry;
            });
          }

          if (this.interiors.RETAILER && this.interiors.RETAILER.visible) {
            const retNode = simState.nodes.RETAILER;
            const rm = simState.retMetrics;
            const isStockout = Boolean(retNode && (retNode.backlog > 0 || rm.lastLostSales > 0));
            const exitFrac = isStockout ? (rm.lostSalesRate / 100) : 0;
            let someoneCheckingOut = false;

            this.anim.retShoppers.forEach((s, idx) => {
              const shouldExit = exitFrac > 0.05 && ((idx + 1) / this.anim.retShoppers.length <= exitFrac + 0.15);
              const cyc = (timeSec * (shouldExit ? 0.22 : 0.14) * Math.max(0.5, runMult) + s.phase) % 1;
              let x = 0.65, z = 2.35, dirX = 0, dirZ = -1, hasBag = false;
              if (shouldExit) {
                if (cyc < 0.45) {
                  const p = cyc / 0.45;
                  x = 0.65 + (s.aisleX - 0.65) * p; z = 2.35 + (-0.6 - 2.35) * p;
                  dirX = s.aisleX - 0.65; dirZ = -2.95;
                } else {
                  const p = (cyc - 0.45) / 0.55;
                  x = s.aisleX + (0.65 - s.aisleX) * p; z = -0.6 + (2.4 - (-0.6)) * p;
                  dirX = 0.65 - s.aisleX; dirZ = 3.0;
                }
              } else {
                if (cyc < 0.26) {
                  const p = cyc / 0.26;
                  x = 0.65 + (s.aisleX - 0.65) * p; z = 2.35 + (-0.85 - 2.35) * p;
                  dirX = s.aisleX - 0.65; dirZ = -3.2;
                } else if (cyc < 0.56) {
                  const p = (cyc - 0.26) / 0.30;
                  x = s.aisleX + (1.98 - s.aisleX) * p; z = -0.85 + (0.35 - (-0.85)) * p;
                  dirX = 1.98 - s.aisleX; dirZ = 1.2;
                } else if (cyc < 0.70) {
                  x = 1.98; z = 0.35; dirX = 1; dirZ = 0; hasBag = cyc > 0.63;
                  someoneCheckingOut = true;
                } else {
                  const p = (cyc - 0.70) / 0.30;
                  x = 1.98 + (0.65 - 1.98) * p; z = 0.35 + (2.35 - 0.35) * p;
                  dirX = 0.65 - 1.98; dirZ = 2.0; hasBag = true;
                }
              }
              s.mesh.position.set(x, 0.24, z);
              s.mesh.rotation.y = Math.atan2(dirX, dirZ);
              if (s.bag) s.bag.visible = hasBag;
              const isStanding = !shouldExit && cyc >= 0.56 && cyc < 0.70;
              const walk = isStanding ? 0 : Math.sin(timeSec * (shouldExit ? 9.5 : 6.5) + idx) * 0.26;
              s.mesh.userData.legL.rotation.x = walk; s.mesh.userData.legR.rotation.x = -walk;
            });

            // POS Scanner flash + Rising POS Data Sharing Pulses
            if (this.anim.retPosScanner) {
              this.anim.retPosScanner.mat.emissiveIntensity = someoneCheckingOut
                ? (1.2 + 1.4 * Math.abs(Math.sin(timeSec * 12.0)))
                : 0.35;
            }
            const showPosPulses = Boolean(simState.posSharing);
            this.anim.retPosPulses.forEach((pp) => {
              pp.mesh.visible = showPosPulses;
              if (showPosPulses) {
                const u = (timeSec * 0.65 + pp.phase) % 1;
                pp.mesh.position.set(2.55, 1.15 + u * 2.2, 0.35);
                pp.mat.opacity = (1 - u) * 0.9;
              }
            });
          }

          this.renderer.render(this.scene, this.camera);
          this.updateLabels();
        }
      }


Object.assign(
  SupplyChain3D.prototype,
  materialMethods,
  siteAndExteriorMethods,
  interiorMethods,
  factoryInteriorMethods,
  dcInteriorMethods,
  nodeIndustryInteriorMethods,
  modelTheme3dMethods,
  simsEffectMethods,
  labelAndControlMethods
);
