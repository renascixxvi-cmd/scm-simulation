// 3D 부지, 건물 컷어웨이, 트럭, 라벨.
// simState를 읽어 그림만 갱신합니다. 턴을 진행하지 않습니다.
// 라벨 클릭은 main.js가 넘긴 selectNode / focusInterior를 부릅니다.

import { NODE_IDS, NODE_META } from '../config.js';
import { simState, getPipeSum } from '../engine/simulation.js';
import { getNodeBullwhip } from '../engine/kpi.js';

const THREE = globalThis.THREE;

function getNodeBWE(id) {
  return getNodeBullwhip(simState.history, id);
}

export class SupplyChain3D {
        constructor(canvas, hooks = {}) {
          this._selectNode = hooks.selectNode;
          this._focusInterior = hooks.focusInterior;
          this.canvas = canvas;
          this.scene = new THREE.Scene();
          this.scene.background = new THREE.Color(0xf1f5f9);
          this.scene.fog = new THREE.Fog(0xf1f5f9, 85, 190);

          this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
          this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
          this.renderer.shadowMap.enabled = true;
          this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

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
          this.initLabels();
          this.bindPointerControls();
          this.handleResize();
        }

        makeProceduralTexture(type) {
          const c = document.createElement('canvas');
          if (type === 'lampGlow') {
            c.width = 128; c.height = 128;
            const ctx = c.getContext('2d');
            const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
            grad.addColorStop(0.0, 'rgba(254, 240, 138, 0.72)');
            grad.addColorStop(0.35, 'rgba(253, 224, 71, 0.30)');
            grad.addColorStop(0.7, 'rgba(251, 191, 36, 0.08)');
            grad.addColorStop(1.0, 'rgba(251, 191, 36, 0.0)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, 128, 128);
            return new THREE.CanvasTexture(c);
          }

          c.width = 256; c.height = 256;
          const ctx = c.getContext('2d');
          if (type === 'asphalt') {
            ctx.fillStyle = '#334155'; ctx.fillRect(0, 0, 256, 256);
            for (let i = 0; i < 1600; i++) {
              ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
              ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
            }
          } else if (type === 'floor') {
            ctx.fillStyle = '#e2e8f0'; ctx.fillRect(0, 0, 256, 256);
            ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2;
            for (let x = 0; x <= 256; x += 32) {
              ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
              ctx.beginPath(); ctx.moveTo(0, x); ctx.lineTo(256, x); ctx.stroke();
            }
            ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 6;
            ctx.strokeRect(8, 8, 240, 240);
          } else if (type === 'kraft') {
            ctx.fillStyle = '#d6a56e'; ctx.fillRect(0, 0, 256, 256);
            ctx.fillStyle = '#b4834c'; ctx.fillRect(114, 0, 28, 256);
            ctx.fillStyle = '#f8fafc'; ctx.fillRect(24, 24, 52, 34);
          } else if (type === 'solar') {
            ctx.fillStyle = '#1e3a8a'; ctx.fillRect(0, 0, 256, 256);
            ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 2;
            for (let i = 0; i <= 256; i += 32) {
              ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
              ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
            }
          }
          const tex = new THREE.CanvasTexture(c);
          tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
          return tex;
        }

        initMaterials() {
          const asphaltTex = this.makeProceduralTexture('asphalt');
          const floorTex = this.makeProceduralTexture('floor');
          const kraftTex = this.makeProceduralTexture('kraft');
          const solarTex = this.makeProceduralTexture('solar');
          const lampGlowTex = this.makeProceduralTexture('lampGlow');

          this.mats = {
            white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.05 }),
            offWhite: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72, metalness: 0.04 }),
            pad:   new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 }),
            slate: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 }),
            darkSlate: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.68 }),
            metal: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.55 }),
            glass: new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.15, metalness: 0.2 }),
            blue:  new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 }),
            amber: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 }),
            green: new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.45 }),
            red:   new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 }),
            cyanLed: new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.9 }),
            road:  new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.9 }),
            floor: new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 }),
            kraft: new THREE.MeshStandardMaterial({ map: kraftTex, roughness: 0.8 }),
            solar: new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.25, metalness: 0.35 }),
            lampGlow: new THREE.MeshBasicMaterial({
              map: lampGlowTex, transparent: true, opacity: 0.0,
              depthWrite: false, blending: THREE.AdditiveBlending
            })
          };

          this.streetLampMat = new THREE.MeshStandardMaterial({
            color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.4, roughness: 0.2
          });
        }

        initLights() {
          this.hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 0.82);
          this.scene.add(this.hemiLight);

          this.dirLight = new THREE.DirectionalLight(0xffffff, 0.90);
          this.dirLight.position.set(28, 46, 26);
          this.dirLight.castShadow = true;
          this.dirLight.shadow.mapSize.set(2048, 2048);
          this.dirLight.shadow.camera.left = -45;
          this.dirLight.shadow.camera.right = 45;
          this.dirLight.shadow.camera.top = 34;
          this.dirLight.shadow.camera.bottom = -34;
          this.dirLight.shadow.camera.near = 5;
          this.dirLight.shadow.camera.far = 140;
          this.dirLight.shadow.bias = -0.0005;
          this.scene.add(this.dirLight);
        }

        addEdges(mesh, opacity = 0.26) {
          const edges = new THREE.EdgesGeometry(mesh.geometry);
          const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x475569, transparent: true, opacity }));
          mesh.add(line);
        }

        addContactShadow(parent, w, d, x, y, z, opacity = 0.38) {
          const geo = new THREE.PlaneGeometry(w, d);
          geo.rotateX(-Math.PI / 2);
          const mat = new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: opacity * 0.28, depthWrite: false });
          const m = new THREE.Mesh(geo, mat);
          m.position.set(x, y, z);
          parent.add(m);
        }

        createWorkerMesh(coatHex = 0x2563eb) {
          const g = new THREE.Group();
          const coatMat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.6 });
          const headMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.5 });
          const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });

          const torso = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.16), coatMat);
          torso.position.y = 0.44;
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), headMat);
          head.position.y = 0.72;
          const legL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.10), legMat);
          legL.position.set(-0.06, 0.14, 0);
          const legR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.10), legMat);
          legR.position.set(0.06, 0.14, 0);
          g.add(torso, head, legL, legR);
          g.userData = { legL, legR };
          return g;
        }

        buildSiteAndRoads() {
          // Expanded 74 x 46 Plinth with crisp architectural rim
          const plinth = new THREE.Mesh(new THREE.BoxGeometry(74, 1.4, 46), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 }));
          plinth.position.set(0, -0.7, 0);
          plinth.receiveShadow = true;
          this.addEdges(plinth, 0.32);
          this.scene.add(plinth);

          // Subtle perimeter trim around top edge of plinth for stronger board silhouette
          const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.8 });
          const rimN = new THREE.Mesh(new THREE.BoxGeometry(74.2, 0.08, 0.24), rimMat);
          rimN.position.set(0, 0.04, -23.0);
          const rimS = new THREE.Mesh(new THREE.BoxGeometry(74.2, 0.08, 0.24), rimMat);
          rimS.position.set(0, 0.04, 23.0);
          const rimW = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 46.2), rimMat);
          rimW.position.set(-37.0, 0.04, 0);
          const rimE = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 46.2), rimMat);
          rimE.position.set(37.0, 0.04, 0);
          this.scene.add(rimN, rimS, rimW, rimE);

          // Rectangular 72 x 44 Line Grid with refined contrast
          const halfW = 36, halfD = 22, step = 2;
          const gridPositions = [];
          const gridColors = [];
          const majorCol = new THREE.Color(0x94a3b8);
          const minorCol = new THREE.Color(0xcbd5e1);
          const pushLine = (x1, z1, x2, z2, isMajor) => {
            gridPositions.push(x1, 0.015, z1, x2, 0.015, z2);
            const c = isMajor ? majorCol : minorCol;
            gridColors.push(c.r, c.g, c.b, c.r, c.g, c.b);
          };
          for (let x = -halfW; x <= halfW; x += step) {
            pushLine(x, -halfD, x, halfD, x === 0 || Math.abs(x) === halfW);
          }
          for (let z = -halfD; z <= halfD; z += step) {
            pushLine(-halfW, z, halfW, z, z === 0 || Math.abs(z) === halfD);
          }
          const gridGeo = new THREE.BufferGeometry();
          gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPositions, 3));
          gridGeo.setAttribute('color', new THREE.Float32BufferAttribute(gridColors, 3));
          this.gridMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72 });
          const rectGrid = new THREE.LineSegments(gridGeo, this.gridMat);
          this.scene.add(rectGrid);

          // Dock Aprons with stop lines & safety bumpers
          const apronMat = this.mats.road;
          const guideMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.88 });
          const bumperMat = this.mats.amber;
          const dockAprons = [
            { x: -24, z: -8.6, w: 4.8, d: 2.6, dir: -1 },
            { x:   0, z: -8.6, w: 5.6, d: 2.6, dir: -1 },
            { x:  24, z: -8.6, w: 5.8, d: 2.6, dir: -1 },
            { x:  -8, z:  6.6, w: 5.2, d: 2.6, dir:  1 },
            { x:  22, z:  6.6, w: 5.0, d: 2.6, dir:  1 }
          ];
          dockAprons.forEach((ap) => {
            const m = new THREE.Mesh(new THREE.BoxGeometry(ap.w, 0.05, ap.d), apronMat);
            m.position.set(ap.x, 0.045, ap.z);
            m.receiveShadow = true;
            this.scene.add(m);

            const bays = Math.max(2, Math.floor(ap.w / 1.8));
            for (let b = 0; b <= bays; b++) {
              const gx = ap.x - ap.w * 0.42 + (b / bays) * (ap.w * 0.84);
              const line = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, ap.d * 0.76), guideMat);
              line.position.set(gx, 0.075, ap.z);
              this.scene.add(line);
            }
            const bZ = ap.z + (ap.dir < 0 ? -ap.d * 0.45 : ap.d * 0.45);
            const bumper = new THREE.Mesh(new THREE.BoxGeometry(ap.w * 0.88, 0.10, 0.14), bumperMat);
            bumper.position.set(ap.x, 0.10, bZ);
            this.scene.add(bumper);
          });

          // Retailer Front Crosswalk, Parking Stripes & Pedestrian Bollards
          const stripeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
          for (let i = 0; i < 7; i++) {
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.02, 1.8), stripeMat);
            stripe.position.set(18.2 + i * 0.65, 0.072, 12.8);
            this.scene.add(stripe);
          }
          const stallLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
          for (let i = 0; i < 4; i++) {
            const stall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 2.8), stallLineMat);
            stall.position.set(24.2 + i * 1.6, 0.072, 13.2);
            this.scene.add(stall);
          }
          [17.7, 22.8, 24.0].forEach((bx) => {
            const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.42, 8), this.mats.slate);
            bol.position.set(bx, 0.21, 12.1);
            this.scene.add(bol);
          });

          // Routes: 5 interconnected sectors
          const routeDefs = [
            { key: 'RAW_IN',     targetId: 'SUPPLIER',    pts: [[-24, 8.5], [-24, 0], [-24, -8.5]], bulk: true },
            { key: 'SUP_TO_FAC', targetId: 'FACTORY',     pts: [[-20, -12], [-12, -12], [-4.5, -12]], bulk: true },
            { key: 'FAC_TO_DC',  targetId: 'DISTRIBUTOR', pts: [[4.5, -12], [12, -12], [20, -12]], bulk: false },
            { key: 'DC_TO_WH',   targetId: 'WHOLESALER',  pts: [[24, -8], [24, -1], [8, -1], [-8, -1], [-8, 6]], bulk: false },
            { key: 'WH_TO_RET',  targetId: 'RETAILER',    pts: [[-4, 10], [8, 10], [18, 10]], bulk: false }
          ];

          // Shared geometries for streetlamps & lightweight ground glow pools (replaces 15 PointLights)
          const poleGeo = new THREE.CylinderGeometry(0.05, 0.06, 2.2, 6);
          const lampGeo = new THREE.SphereGeometry(0.12, 8, 8);
          const glowPlaneGeo = new THREE.PlaneGeometry(4.4, 4.4);
          glowPlaneGeo.rotateX(-Math.PI / 2);

          const upVec = new THREE.Vector3(0, 1, 0);
          routeDefs.forEach((rd) => {
            const vecs = rd.pts.map(([x, z]) => new THREE.Vector3(x, 0.06, z));
            const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.25);

            const shoulder = new THREE.Mesh(
              new THREE.TubeGeometry(curve, 36, 1.12, 4, false),
              this.mats.pad
            );
            shoulder.scale.y = 0.04;
            shoulder.position.y = -0.005;
            shoulder.receiveShadow = true;
            this.scene.add(shoulder);

            const tube = new THREE.Mesh(
              new THREE.TubeGeometry(curve, 36, 0.96, 4, false),
              this.mats.road
            );
            tube.scale.y = 0.05;
            tube.receiveShadow = true;
            this.scene.add(tube);

            const pts = curve.getPoints(28);
            const dashGeo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, 0.10, p.z)));
            const dashLine = new THREE.Line(dashGeo, new THREE.LineDashedMaterial({ color: 0xf8fafc, dashSize: 0.7, gapSize: 0.6 }));
            dashLine.computeLineDistances();
            this.scene.add(dashLine);

            [0.25, 0.55, 0.8].forEach((u) => {
              const p = curve.getPointAt(u);
              const tan = curve.getTangentAt(u);
              const normal = new THREE.Vector3().crossVectors(upVec, tan);
              normal.y = 0;
              if (normal.lengthSq() < 1e-6) normal.set(0, 0, -1);
              normal.normalize();
              const lx = p.x + normal.x * 1.48;
              const lz = p.z + normal.z * 1.48;

              const pole = new THREE.Mesh(poleGeo, this.mats.slate);
              pole.position.set(lx, 1.1, lz);
              const lamp = new THREE.Mesh(lampGeo, this.streetLampMat);
              lamp.position.set(lx, 2.22, lz);

              // Lightweight additive ground light pool decal (zero shader light overhead)
              const pool = new THREE.Mesh(glowPlaneGeo, this.mats.lampGlow);
              pool.position.set(lx - normal.x * 0.45, 0.09, lz - normal.z * 0.45);
              pool.visible = false;
              this.scene.add(pole, lamp, pool);
              this.nightLampPools.push(pool);
            });

            this.routes.push({ key: rd.key, targetId: rd.targetId, curve, bulk: rd.bulk });
          });
        }

        buildArchitecturalTrees() {
          const planterMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 });
          const trunkMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
          const crownLowerMat = new THREE.MeshStandardMaterial({ color: 0x52796f, roughness: 0.82 });
          const crownUpperMat = new THREE.MeshStandardMaterial({ color: 0x6b9080, roughness: 0.78 });

          const planterGeo = new THREE.CylinderGeometry(0.52, 0.56, 0.14, 10);
          const trunkGeo = new THREE.CylinderGeometry(0.11, 0.15, 0.85, 7);
          const crownLowerGeo = new THREE.ConeGeometry(0.82, 1.35, 8);
          const crownUpperGeo = new THREE.ConeGeometry(0.58, 1.10, 8);

          const spots = [
            [-33.0, -18.5, 1.05], [-33.5, -3.0, 0.95], [-32.5, 15.5, 1.1], [-19.5, 18.0, 0.9],
            [-11.0, -18.5, 1.0],  [-3.5, 18.5, 1.05],  [12.5, -18.5, 0.95], [29.5, -15.5, 1.1],
            [32.5, -1.5, 1.0],    [33.5, 12.0, 0.92],  [5.5, 19.0, 0.9],    [-21.0, -2.0, 0.88],
            [10.0, -1.0, 0.96]
          ];
          spots.forEach(([x, z, sc]) => {
            const tg = new THREE.Group();
            const planter = new THREE.Mesh(planterGeo, planterMat);
            planter.position.y = 0.07;
            planter.receiveShadow = true;

            const trunk = new THREE.Mesh(trunkGeo, trunkMat);
            trunk.position.y = 0.52;
            trunk.castShadow = true;

            const crownLower = new THREE.Mesh(crownLowerGeo, crownLowerMat);
            crownLower.position.y = 1.45;
            crownLower.castShadow = true;

            const crownUpper = new THREE.Mesh(crownUpperGeo, crownUpperMat);
            crownUpper.position.y = 2.15;
            crownUpper.castShadow = true;

            this.addContactShadow(tg, 1.5, 1.5, 0, 0.02, 0, 0.55);
            tg.add(planter, trunk, crownLower, crownUpper);
            tg.scale.setScalar(sc);
            tg.position.set(x, 0, z);
            this.scene.add(tg);
          });
        }

        buildExteriors() {
          NODE_IDS.forEach((id) => {
            const meta = NODE_META[id];
            const g = new THREE.Group();
            g.position.set(meta.pos.x, 0, meta.pos.z);

            const pad = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.16, 5.8), this.mats.pad);
            pad.position.y = 0.08;
            pad.receiveShadow = true;
            this.addEdges(pad, 0.28);
            g.add(pad);
            this.addContactShadow(g, 8.2, 6.4, 0, 0.02, 0, 0.72);

            const ringGeo = new THREE.RingGeometry(4.1, 4.38, 4);
            ringGeo.rotateX(-Math.PI / 2);
            ringGeo.rotateY(Math.PI / 4);
            const ringMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.80, side: THREE.DoubleSide });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.position.y = 0.035;
            g.add(ring);
            this.ringMeshes[id] = ring;

            const shell = new THREE.Group();
            const makeWarmWin = (w, h, d, x, y, z) => {
              const mat = new THREE.MeshStandardMaterial({
                color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 0.3, roughness: 0.2
              });
              const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
              m.position.set(x, y, z);
              m.userData.nightGlow = 'warm';
              this.nightWarmMats.push(mat);
              return m;
            };

            const addDockShutters = (count, startX, stepX, y, z, width = 0.82) => {
              for (let i = 0; i < count; i++) {
                const sh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.92, 0.08), this.mats.slate);
                sh.position.set(startX + i * stepX, y, z);
                shell.add(sh);
              }
            };

            const addParapet = (w, d, y, cx = 0, cz = 0) => {
              const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.14, d + 0.18), this.mats.offWhite);
              trim.position.set(cx, y, cz);
              this.addEdges(trim, 0.28);
              shell.add(trim);
            };

            let beaconPos = { x: 2.6, y: 3.1, z: -1.6 };

            if (id === 'SUPPLIER') {
              const body = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.4, 3.2), this.mats.white.clone());
              body.position.set(0.6, 1.36, -0.4);
              body.castShadow = true; this.addEdges(body);
              addParapet(4.6, 3.2, 2.62, 0.6, -0.4);

              const s1 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 3.3, 14), this.mats.metal.clone());
              s1.position.set(-2.3, 1.8, -0.9); s1.castShadow = true;
              const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 3.3, 14), this.mats.metal.clone());
              s2.position.set(-2.3, 1.8, 0.7); s2.castShadow = true;
              const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.6, 8), this.mats.slate);
              pipe.rotation.z = Math.PI / 2;
              pipe.position.set(-1.1, 2.85, -0.3);
              const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.10, 0.75), this.mats.slate);
              canopy.position.set(0.6, 1.32, 1.48);
              addDockShutters(2, -0.1, 1.4, 0.68, 1.22);

              const winF = makeWarmWin(3.2, 0.42, 0.08, 0.6, 1.85, 1.22);
              const winS = makeWarmWin(0.08, 0.42, 1.8, 2.92, 1.75, -0.4);
              shell.add(body, s1, s2, pipe, canopy, winF, winS);
              beaconPos = { x: 2.5, y: 2.95, z: -1.6 };

            } else if (id === 'FACTORY') {
              const body = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.7, 4.2), this.mats.white.clone());
              body.position.set(0, 1.5, 0); body.castShadow = true; this.addEdges(body);
              addParapet(6.2, 4.2, 2.90, 0, 0);

              for (let i = -1; i <= 1; i++) {
                const saw = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.9, 4), this.mats.white.clone());
                saw.position.set(i * 1.9, 3.35, 0); saw.rotation.y = Math.PI / 4;
                this.addEdges(saw); shell.add(saw);
              }
              const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 2.5, 10), this.mats.slate.clone());
              stack.position.set(-2.4, 3.65, -1.4);
              const stackBand = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.32, 0.24, 10), this.mats.amber);
              stackBand.position.set(-2.4, 4.45, -1.4);

              const hvac1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.72), this.mats.metal);
              hvac1.position.set(2.1, 3.16, -1.3); this.addEdges(hvac1, 0.3);
              const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 0.75), this.mats.blue);
              canopy.position.set(0, 1.32, 2.42);
              addDockShutters(3, -1.5, 1.5, 0.68, 2.12);

              const winF = makeWarmWin(4.8, 0.46, 0.08, 0, 1.95, 2.12);
              const winS = makeWarmWin(0.08, 0.46, 2.6, 3.12, 1.85, 0);
              shell.add(body, stack, stackBand, hvac1, canopy, winF, winS);
              beaconPos = { x: 2.7, y: 3.35, z: 1.7 };

            } else if (id === 'DISTRIBUTOR') {
              const body = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.9, 4.4), this.mats.white.clone());
              body.position.set(0, 1.6, 0); body.castShadow = true; this.addEdges(body);
              addParapet(6.4, 4.4, 3.10, 0, 0);

              const solarFrame = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.10, 3.8), this.mats.slate);
              solarFrame.position.set(0, 3.16, 0);
              const solar = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.12, 3.55), this.mats.solar.clone());
              solar.position.set(0, 3.22, 0);

              const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 0.78), this.mats.slate);
              canopy.position.set(0, 1.34, 2.52);
              addDockShutters(4, -1.95, 1.3, 0.68, 2.22, 0.78);

              const winF = makeWarmWin(4.8, 0.40, 0.08, 0, 2.25, 2.22);
              const winS = makeWarmWin(0.08, 0.40, 2.8, -3.22, 2.15, 0);
              shell.add(body, solarFrame, solar, canopy, winF, winS);
              beaconPos = { x: 2.8, y: 3.55, z: -1.8 };

            } else if (id === 'WHOLESALER') {
              const body = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.3, 3.8), this.mats.white.clone());
              body.position.set(0, 1.3, 0); body.castShadow = true; this.addEdges(body);
              const roof = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.22, 4.0), this.mats.slate.clone());
              roof.position.set(0, 2.55, 0);
              const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.38, 0.8), this.mats.metal);
              hvac.position.set(-1.6, 2.84, -0.9); this.addEdges(hvac, 0.3);

              const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.11, 0.72), this.mats.amber);
              canopy.position.set(0, 1.28, -2.22);
              addDockShutters(3, -1.4, 1.4, 0.66, -1.92);

              const winF = makeWarmWin(4.2, 0.38, 0.08, 0, 1.72, 1.92);
              const winS = makeWarmWin(0.08, 0.38, 2.2, 2.92, 1.68, 0);
              shell.add(body, roof, hvac, canopy, winF, winS);
              beaconPos = { x: 2.6, y: 2.95, z: 1.6 };

            } else if (id === 'RETAILER') {
              const body = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.3, 3.1), this.mats.white.clone());
              body.position.set(0, 1.31, -0.1); body.castShadow = true; this.addEdges(body);
              addParapet(5.4, 3.1, 2.52, 0, -0.1);

              const hvac = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.34, 0.65), this.mats.metal);
              hvac.position.set(-1.6, 2.75, -0.8); this.addEdges(hvac, 0.28);

              const awning = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 0.95), this.mats.green.clone());
              awning.position.set(0, 2.25, 1.6);
              const fascia = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.14, 0.10), this.mats.darkSlate);
              fascia.position.set(0, 2.42, 1.48);

              const showcaseMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.55 });
              const showcase = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 0.12), showcaseMat);
              showcase.position.set(0, 0.82, 1.48);
              showcase.userData.nightGlow = 'warm';
              this.nightWarmMats.push(showcaseMat);

              const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.38, 0.16), this.mats.slate);
              doorFrame.position.set(0, 0.86, 1.50);
              const doorMatGlass = new THREE.MeshStandardMaterial({
                color: 0xbae6fd, emissive: 0xfef3c7, emissiveIntensity: 0.35,
                transparent: true, opacity: 0.78, roughness: 0.15
              });
              this.nightWarmMats.push(doorMatGlass);
              const doorL = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.24, 0.06), doorMatGlass);
              doorL.position.set(-0.29, 0.82, 1.55);
              const doorR = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.24, 0.06), doorMatGlass);
              doorR.position.set(0.29, 0.82, 1.55);
              const welcomeMat = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.03, 0.55), this.mats.slate);
              welcomeMat.position.set(0, 0.175, 1.85);
              this.retailDoorLeft = doorL;
              this.retailDoorRight = doorR;

              this.retailAlertBar = new THREE.Mesh(
                new THREE.BoxGeometry(4.0, 0.22, 0.22),
                new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.75 })
              );
              this.retailAlertBar.position.set(0, 2.66, 1.48);
              this.retailAlertBar.visible = false;

              shell.add(body, hvac, awning, fascia, showcase, doorFrame, doorL, doorR, welcomeMat, this.retailAlertBar);
              beaconPos = { x: 2.3, y: 2.86, z: -1.2 };

              for (let i = 0; i < 8; i++) {
                const ped = this.createWorkerMesh(0x475569);
                ped.position.set(-1.65 + (i % 4) * 0.55, 0.16, 2.35 + Math.floor(i / 4) * 0.62);
                ped.rotation.y = Math.PI;
                ped.visible = false;
                shell.add(ped);
                this.retailExtPeds.push(ped);
              }

              const walkerCoats = [0x2563eb, 0x10b981, 0xf59e0b, 0x7c3aed, 0x0ea5e9, 0xec4899];
              for (let i = 0; i < 6; i++) {
                const w = this.createWorkerMesh(walkerCoats[i % walkerCoats.length]);
                const bag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.20, 0.12), this.mats.kraft);
                bag.position.set(-0.18, 0.34, 0.06);
                bag.visible = false;
                w.add(bag);
                shell.add(w);
                const fromCrosswalk = i % 2 === 0;
                this.retailExtWalkers.push({
                  mesh: w,
                  bag,
                  startX: fromCrosswalk ? (-3.8 + (i % 3) * 0.4) : (-1.6 + (i % 3) * 1.6),
                  startZ: fromCrosswalk ? (0.4 + (i % 3) * 0.5) : 4.2,
                  entryX: -0.22 + (i % 3) * 0.22,
                  phase: i / 6,
                  speed: 0.14 + (i % 3) * 0.025
                });
              }
            }

            // Rooftop Status Beacon (post + glowing LED orb)
            const bPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.42, 8), this.mats.slate);
            bPost.position.set(beaconPos.x, beaconPos.y - 0.18, beaconPos.z);
            const bMat = new THREE.MeshStandardMaterial({
              color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.55, roughness: 0.2
            });
            const bOrb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 10), bMat);
            bOrb.position.set(beaconPos.x, beaconPos.y + 0.08, beaconPos.z);
            shell.add(bPost, bOrb);
            this.statusBeacons[id] = { mesh: bOrb, mat: bMat, state: 'ok' };

            const hit = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.8, 5.8), new THREE.MeshBasicMaterial({ visible: false }));
            hit.position.y = 1.9;
            hit.userData.nodeId = id;
            g.add(hit, shell);
            this.hitTargets.push(hit);

            // Collect dedicated materials per exterior shell for smooth opacity fade
            const extMatList = [];
            const clonedMap = new Map();
            const sharedSet = new Set(Object.values(this.mats));
            shell.traverse((obj) => {
              if (!obj.material) return;
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              const nextMats = mats.map((m) => {
                if (sharedSet.has(m)) {
                  if (!clonedMap.has(m)) {
                    const cm = m.clone();
                    clonedMap.set(m, cm);
                    extMatList.push({ mat: cm, baseOpacity: cm.opacity, baseTransparent: cm.transparent });
                  }
                  return clonedMap.get(m);
                }
                if (!clonedMap.has(m)) {
                  clonedMap.set(m, m);
                  extMatList.push({ mat: m, baseOpacity: m.opacity, baseTransparent: m.transparent });
                }
                return m;
              });
              obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
            });
            this.exteriorMats[id] = extMatList;

            this.scene.add(g);
            this.exteriors[id] = shell;
            this.fadeStates[id] = 1.0;
          });
        }

        registerExteriorMaterials(id, shell) {
          const extMatList = [];
          const clonedMap = new Map();
          const sharedSet = new Set(Object.values(this.mats));
          shell.traverse((obj) => {
            if (!obj.material) return;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            const nextMats = mats.map((m) => {
              if (sharedSet.has(m)) {
                if (!clonedMap.has(m)) {
                  const cm = m.clone();
                  clonedMap.set(m, cm);
                  extMatList.push({ mat: cm, baseOpacity: cm.opacity, baseTransparent: cm.transparent });
                }
                return clonedMap.get(m);
              }
              if (!clonedMap.has(m)) {
                clonedMap.set(m, m);
                extMatList.push({ mat: m, baseOpacity: m.opacity, baseTransparent: m.transparent });
              }
              return m;
            });
            obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
          });
          this.exteriorMats[id] = extMatList;
        }

        buildAllInteriors() {
          this.buildRawTerminalInterior();
          this.buildSupplierInterior();
          this.buildFactoryInterior();
          this.buildDcInterior();
          this.buildWholesalerInterior();
          this.buildRetailerInterior();
          this.initInteriorStockPools();
          this.cutawayIds.forEach((id) => {
            if (this.interiors[id]) this.interiors[id].visible = false;
          });
        }

        // Pre-allocate all interior stock meshes once with shared geometries (eliminates GPU leak & GC spikes)
        initInteriorStockPools() {
          const supYardGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.42, 8);
          for (let i = 0; i < 18; i++) {
            const m = new THREE.Mesh(supYardGeo, this.mats.metal);
            m.position.set(-2.5 + (i % 3) * 0.55, 0.45 + Math.floor(i / 6) * 0.44, -1.6 + Math.floor((i % 6) / 3) * 0.65);
            m.visible = false;
            this.anim.supYardGroup.add(m);
            this.stockPools.supYard.push(m);
          }

          const supDockGeo = new THREE.BoxGeometry(0.45, 0.35, 0.45);
          for (let i = 0; i < 8; i++) {
            const b = new THREE.Mesh(supDockGeo, this.mats.kraft);
            b.position.set(2.0 + (i % 2) * 0.55, 0.42 + Math.floor(i / 4) * 0.38, 0.4 + Math.floor((i % 4) / 2) * 0.55);
            b.visible = false;
            this.anim.supDockGroup.add(b);
            this.stockPools.supDock.push(b);
          }

          const facWipGeo = new THREE.BoxGeometry(0.32, 0.24, 0.32);
          for (let i = 0; i < 12; i++) {
            const b = new THREE.Mesh(facWipGeo, this.mats.amber);
            b.position.set(-1.5 + (i % 3) * 0.36, 0.36 + Math.floor(i / 3) * 0.26, 1.35);
            b.visible = false;
            this.anim.facWipGroup.add(b);
            this.stockPools.facWip.push(b);
          }

          const dcRackGeo = new THREE.BoxGeometry(0.38, 0.28, 0.38);
          for (let i = 0; i < 20; i++) {
            const b = new THREE.Mesh(dcRackGeo, this.mats.kraft);
            const col = i % 2 === 0 ? -2.3 : -1.1;
            b.position.set(col, 0.5 + Math.floor(i / 6) * 0.42, -1.5 + (Math.floor(i / 2) % 3) * 1.1);
            b.visible = false;
            this.anim.dcRackStockGroup.add(b);
            this.stockPools.dcRack.push(b);
          }

          const whPalletGeo = new THREE.BoxGeometry(0.55, 0.36, 0.55);
          for (let i = 0; i < 16; i++) {
            const b = new THREE.Mesh(whPalletGeo, this.mats.kraft);
            b.position.set(-2.5 + (i % 3) * 0.7, 0.42 + Math.floor(i / 6) * 0.38, -1.2 + Math.floor((i % 6) / 3) * 0.8);
            b.visible = false;
            this.anim.whPalletGroup.add(b);
            this.stockPools.whPallet.push(b);
          }

          const retShelfGeo = new THREE.BoxGeometry(0.24, 0.22, 0.28);
          const aisles = [-0.4, 0.65, 1.7];
          for (let i = 0; i < 18; i++) {
            const b = new THREE.Mesh(retShelfGeo, this.mats.green);
            b.position.set(aisles[i % 3], 0.55 + (Math.floor(i / 9) * 0.35), -1.2 + (Math.floor(i / 3) % 3) * 0.85);
            b.visible = false;
            this.anim.retShelfStockGroup.add(b);
            this.stockPools.retShelf.push(b);
          }

          // Factory D-station defect/reject boxes (driven by Quality Q)
          const rejectGeo = new THREE.BoxGeometry(0.28, 0.22, 0.28);
          for (let i = 0; i < 8; i++) {
            const b = new THREE.Mesh(rejectGeo, this.mats.red);
            b.position.set(1.0 + (i % 2) * 0.34, 0.35 + Math.floor(i / 4) * 0.24, 1.45 + Math.floor((i % 4) / 2) * 0.34);
            b.visible = false;
            this.anim.facRejectGroup.add(b);
            this.stockPools.facReject.push(b);
          }

          // Wholesaler Review-Period R accumulated order boxes on packing table
          const accumGeo = new THREE.BoxGeometry(0.30, 0.24, 0.30);
          for (let i = 0; i < 8; i++) {
            const b = new THREE.Mesh(accumGeo, this.mats.amber);
            b.position.set(1.75 + (i % 2) * 0.45, 1.02 + Math.floor(i / 4) * 0.26, -0.75 + Math.floor((i % 4) / 2) * 0.55);
            b.visible = false;
            this.anim.whAccumGroup.add(b);
            this.stockPools.whAccum.push(b);
          }

          // Retailer online-picking parcel boxes (driven by onlineShare)
          const onlineBoxGeo = new THREE.BoxGeometry(0.34, 0.26, 0.34);
          for (let i = 0; i < 9; i++) {
            const b = new THREE.Mesh(onlineBoxGeo, this.mats.blue);
            b.position.set(-2.65 + (i % 3) * 0.42, 0.37 + Math.floor(i / 3) * 0.28, -1.6 + (i % 2) * 0.45);
            b.visible = false;
            this.anim.retOnlineGroup.add(b);
            this.stockPools.retOnline.push(b);
          }

          // Raw Material Terminal bulk staging buffer cylinders (driven by RAW_IN & supplier replenishment)
          const rawBufGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.46, 10);
          for (let i = 0; i < 12; i++) {
            const m = new THREE.Mesh(rawBufGeo, this.mats.metal);
            m.position.set(-2.45 + (i % 3) * 0.56, 0.47 + Math.floor(i / 6) * 0.48, 0.85 + Math.floor((i % 6) / 3) * 0.62);
            m.visible = false;
            this.anim.rawBufferGroup.add(m);
            this.stockPools.rawBuffer.push(m);
          }
        }

        createInteriorBase(id) {
          const pos = id === 'RAW_TERMINAL' ? this.rawTerminalPos : NODE_META[id].pos;
          const g = new THREE.Group();
          g.position.set(pos.x, 0, pos.z);
          const floor = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.12, 5.4), this.mats.floor);
          floor.position.y = 0.18; floor.receiveShadow = true;

          // 4 cutaway walls for camera-angle smart wall culling
          const wallN = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.2, 0.14), this.mats.white);
          wallN.position.set(0, 1.3, -2.65); this.addEdges(wallN, 0.2);

          const wallS = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.2, 0.14), this.mats.white);
          wallS.position.set(0, 1.3, 2.65); this.addEdges(wallS, 0.2);
          wallS.visible = false;

          const wallW = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 5.4), this.mats.white);
          wallW.position.set(-3.55, 1.3, 0); this.addEdges(wallW, 0.2);

          const wallE = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.2, 5.4), this.mats.white);
          wallE.position.set(3.55, 1.3, 0); this.addEdges(wallE, 0.2);
          wallE.visible = false;

          g.add(floor, wallN, wallS, wallW, wallE);
          this.scene.add(g);
          this.interiors[id] = g;
          this.interiorWalls[id] = { wallN, wallS, wallW, wallE };
          return g;
        }

        buildRawTerminalInterior() {
          const g = this.createInteriorBase('RAW_TERMINAL');

          // 1. Center Truck Weighbridge & Automated Gate Barrier (northbound toward Supplier)
          const weighPad = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.08, 3.8), this.mats.slate);
          weighPad.position.set(0.0, 0.26, 0.1);
          this.addEdges(weighPad, 0.3);
          const weighStripeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 3.6), this.mats.amber);
          weighStripeL.position.set(-0.72, 0.31, 0.1);
          const weighStripeR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 3.6), this.mats.amber);
          weighStripeR.position.set(0.72, 0.31, 0.1);
          g.add(weighPad, weighStripeL, weighStripeR);

          // Automated Barrier Post + Pivoting Gate Arm
          const gatePost = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.85, 0.24), this.mats.slate);
          gatePost.position.set(0.95, 0.66, -1.75);
          const armPivot = new THREE.Group();
          armPivot.position.set(0.95, 0.96, -1.75);
          const armBar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.10, 0.10), this.mats.red);
          armBar.position.set(-0.95, 0, 0);
          armPivot.add(armBar);
          g.add(gatePost, armPivot);
          this.anim.rawGateArm = armPivot;

          // Disruption warning beacon beside gate
          const warnMat = new THREE.MeshStandardMaterial({
            color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.0, roughness: 0.25
          });
          const warnBulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), warnMat);
          warnBulb.position.set(0.95, 1.32, -1.75);
          warnBulb.visible = false;
          g.add(warnBulb);
          this.anim.rawWarnBulb = { mesh: warnBulb, mat: warnMat };

          // Mini bulk truck passing over weighbridge
          const miniTruck = new THREE.Group();
          const mCargo = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.56, 1.25), this.mats.slate);
          mCargo.position.set(0, 0.44, 0.22); this.addEdges(mCargo, 0.3);
          const mCab = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.48, 0.44), this.mats.amber);
          mCab.position.set(0, 0.40, -0.68);
          miniTruck.add(mCargo, mCab);
          miniTruck.position.set(0, 0.30, 0.6);
          g.add(miniTruck);
          this.anim.rawTruck = miniTruck;

          // 2. Left Silo Discharge Hoppers & Bulk Conveyor Belt
          [-1.25, -0.05].forEach((sz) => {
            const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.28, 1.25, 12), this.mats.metal);
            hopper.position.set(-2.3, 1.25, sz); this.addEdges(hopper, 0.25);
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.12, 12), this.mats.slate);
            leg.position.set(-2.3, 1.88, sz);
            g.add(hopper, leg);
          });
          const belt = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.18, 2.7), this.mats.darkSlate);
          belt.position.set(-1.38, 0.48, -0.65);
          g.add(belt);
          const beltItemGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.24, 8);
          for (let i = 0; i < 5; i++) {
            const item = new THREE.Mesh(beltItemGeo, this.mats.kraft);
            item.position.set(-1.38, 0.68, -1.8 + (i / 5) * 2.4);
            g.add(item);
            this.anim.rawBeltItems.push({ mesh: item, phase: i / 5 });
          }

          // 3. Right Inspection & Customs Control Office
          const desk = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.64, 1.9), this.mats.white);
          desk.position.set(2.35, 0.56, 0.55); this.addEdges(desk, 0.25);
          const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.34, 0.56), this.mats.blue);
          monitor.position.set(2.15, 1.06, 0.55);
          const glassPart = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 1.25, 2.3),
            new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.45, roughness: 0.15 })
          );
          glassPart.position.set(1.52, 0.88, 0.55);
          const inspector = this.createWorkerMesh(0x2563eb);
          inspector.position.set(2.85, 0.24, 0.55);
          inspector.rotation.y = -Math.PI / 2;
          g.add(desk, monitor, glassPart, inspector);

          g.add(this.anim.rawBufferGroup);
          this.stationAnchors.RAW_TERMINAL = {
            WEIGH:  { label: '차량 계근대 & 게이트', pos: new THREE.Vector3(0.0, 1.75, -0.5) },
            SILO:   { label: '사일로 하역 컨베이어', pos: new THREE.Vector3(-2.1, 2.2, -0.6) },
            OFFICE: { label: '입고 검수 사무실', pos: new THREE.Vector3(2.35, 1.65, 0.55) }
          };
        }

        buildSupplierInterior() {
          const g = this.createInteriorBase('SUPPLIER');
          const crane = new THREE.Group();
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 4.4), this.mats.amber);
          beam.position.set(0, 2.35, 0);
          const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 8), this.mats.slate);
          hook.position.set(0, 1.8, 0);
          // Carried raw-material coil under crane hook
          const loadCoil = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.44, 10), this.mats.metal);
          loadCoil.position.set(0, -0.58, 0);
          hook.add(loadCoil);
          crane.add(beam, hook);
          g.add(crane);
          this.anim.supCrane = { group: crane, hook, loadCoil };

          // Disruption warning beacon at bulk loading dock
          const warnMat = new THREE.MeshStandardMaterial({
            color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.0, roughness: 0.25
          });
          const warnBulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), warnMat);
          warnBulb.position.set(2.6, 1.85, 1.2);
          warnBulb.visible = false;
          g.add(warnBulb);
          this.anim.supWarnBulb = { mesh: warnBulb, mat: warnMat };

          g.add(this.anim.supYardGroup, this.anim.supDockGroup);
          this.stationAnchors.SUPPLIER = {
            YARD: { label: '원자재 야적장', pos: new THREE.Vector3(-2.1, 1.5, -1.0) },
            CRANE: { label: '갠트리 크레인 (MOQ)', pos: new THREE.Vector3(0.2, 2.6, 0.0) },
            DOCK: { label: '벌크 상차 도크', pos: new THREE.Vector3(2.3, 1.5, 0.8) }
          };
        }

        buildFactoryInterior() {
          const g = this.createInteriorBase('FACTORY');
          const conv = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.22, 0.72), this.mats.slate);
          conv.position.set(0, 0.52, 0.2);
          g.add(conv);

          const xs = [-2.4, -1.2, 0.0, 1.2, 2.4];
          xs.forEach((sx, idx) => {
            const st = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.05, 0.95), idx === 1 ? this.mats.amber : this.mats.white);
            st.position.set(sx, 0.78, -1.1); this.addEdges(st, 0.28);
            g.add(st);
            if (idx === 0 || idx === 2) {
              const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.65, 0.14), this.mats.blue);
              arm.position.set(sx, 1.55, -0.75);
              g.add(arm);
              this.anim.facRobotArms.push(arm);
            }
          });

          // Station B setup/bottleneck warning light
          const warnBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
          warnBulb.position.set(-1.2, 1.65, -1.1);
          const warnLight = new THREE.PointLight(0xef4444, 0.6, 6.5, 1.6);
          warnLight.position.set(-1.2, 1.85, -1.1);
          g.add(warnBulb, warnLight);
          this.anim.facWarnLight = { bulb: warnBulb, light: warnLight };

          // Material starvation warning beacon at Station A intake
          const starveMat = new THREE.MeshStandardMaterial({
            color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.0, roughness: 0.25
          });
          const starveBulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 10), starveMat);
          starveBulb.position.set(-2.4, 1.72, -1.1);
          starveBulb.visible = false;
          g.add(starveBulb);
          this.anim.facStarveBulb = { mesh: starveBulb, mat: starveMat };

          // Overtime overhead work-light bar + 2 extra floor technicians
          const otLampMat = new THREE.MeshStandardMaterial({
            color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 0.0, roughness: 0.2
          });
          const otLamp = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.09, 0.22), otLampMat);
          otLamp.position.set(0, 2.38, -0.2);
          otLamp.visible = false;
          g.add(otLamp);
          this.anim.facOvertimeLamp = { mesh: otLamp, mat: otLampMat };

          [[-0.6, 1.15], [1.65, 1.15]].forEach(([wx, wz], idx) => {
            const worker = this.createWorkerMesh(idx === 0 ? 0xf59e0b : 0x2563eb);
            worker.position.set(wx, 0.24, wz);
            worker.rotation.y = Math.PI;
            worker.visible = false;
            g.add(worker);
            this.anim.facOvertimeWorkers.push(worker);
          });

          const boxGeo = new THREE.BoxGeometry(0.36, 0.28, 0.36);
          for (let i = 0; i < 6; i++) {
            const b = new THREE.Mesh(boxGeo, this.mats.kraft);
            b.position.set(-2.6 + i * 1.0, 0.78, 0.2);
            g.add(b);
            this.anim.facConveyorBoxes.push({ mesh: b, phase: i / 6 });
          }

          g.add(this.anim.facWipGroup, this.anim.facRejectGroup);
          this.anim.facStationXs = [-2.4, -1.2, 0.0, 1.2, 2.4];
          this.stationAnchors.FACTORY = {
            INPUT: { label: '투입', pos: new THREE.Vector3(-2.4, 1.8, -1.1) },
            MACHINE: { label: '가공', pos: new THREE.Vector3(-1.2, 2.0, -1.1) },
            ASSEMBLY: { label: '조립', pos: new THREE.Vector3(0.0, 1.8, -1.1) },
            INSPECT: { label: '검사', pos: new THREE.Vector3(1.2, 1.8, -1.1) },
            PACK: { label: '포장', pos: new THREE.Vector3(2.4, 1.8, -1.1) }
          };
        }

        buildDcInterior() {
          const g = this.createInteriorBase('DISTRIBUTOR');
          [-2.3, -1.1].forEach((rx) => {
            const rack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.9, 3.6), this.mats.metal);
            rack.position.set(rx, 1.2, -0.3); this.addEdges(rack, 0.3);
            g.add(rack);
          });
          g.add(this.anim.dcRackStockGroup);

          // AS/RS Stacker Crane running between the two automated racks (x = -1.7)
          const stacker = new THREE.Group();
          const mast = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.05, 0.14), this.mats.amber);
          mast.position.set(0, 1.26, 0);
          const carriage = new THREE.Group();
          const platform = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.10, 0.48), this.mats.slate);
          const stackBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.32), this.mats.kraft);
          stackBox.position.y = 0.17;
          carriage.add(platform, stackBox);
          carriage.position.set(0, 0.85, 0);
          stacker.add(mast, carriage);
          stacker.position.set(-1.7, 0, -0.3);
          g.add(stacker);
          this.anim.dcStacker = { group: stacker, carriage, box: stackBox };

          const sorter = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.26, 4.2), this.mats.slate);
          sorter.position.set(1.6, 0.52, 0.0);
          g.add(sorter);
          const sorterBoxGeo = new THREE.BoxGeometry(0.32, 0.24, 0.32);
          for (let i = 0; i < 12; i++) {
            const b = new THREE.Mesh(sorterBoxGeo, this.mats.kraft);
            b.position.set(1.6, 0.76, -1.8 + (i / 12) * 3.6);
            g.add(b);
            this.anim.dcSorterBoxes.push({ mesh: b, phase: i / 12 });
          }

          // AGVs carrying cargo parcels
          for (let i = 0; i < 2; i++) {
            const agv = new THREE.Group();
            const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.65), this.mats.blue);
            const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.34), this.mats.kraft);
            parcel.position.y = 0.24;
            agv.add(body, parcel);
            agv.position.set(0.2, 0.36, -1.2 + i * 2.4);
            g.add(agv);
            this.anim.dcAgvs.push({ mesh: agv, parcel, phase: i * 0.5 });
          }

          this.stationAnchors.DISTRIBUTOR = {
            ASRS:   { label: 'AS/RS 자동화 랙', pos: new THREE.Vector3(-1.7, 2.3, -0.3) },
            SORTER: { label: '고속 분류기 (Cross-Dock)', pos: new THREE.Vector3(1.6, 1.4, 0.0) }
          };
        }

        buildWholesalerInterior() {
          const g = this.createInteriorBase('WHOLESALER');
          g.add(this.anim.whPalletGroup, this.anim.whAccumGroup);

          const tbl = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.65, 2.4), this.mats.white);
          tbl.position.set(2.0, 0.56, -0.2); this.addEdges(tbl, 0.25);
          g.add(tbl);

          // Packing technician beside sorting table
          const packer = this.createWorkerMesh(0xf59e0b);
          packer.position.set(2.95, 0.24, -0.2);
          packer.rotation.y = -Math.PI / 2;
          g.add(packer);

          // 2 Forklifts shuttling along X between Pallet Zone (left) and Packing Table (right)
          for (let i = 0; i < 2; i++) {
            const fk = new THREE.Group();
            const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.55), this.mats.amber);
            body.position.y = 0.28;
            const mast = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.38), this.mats.slate);
            mast.position.set(0.40, 0.42, 0);
            const fork = new THREE.Group();
            const prongs = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.36), this.mats.slate);
            const cargo = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.30, 0.36), this.mats.kraft);
            cargo.position.set(0.05, 0.18, 0);
            fork.add(prongs, cargo);
            fork.position.set(0.58, 0.14, 0);
            fk.add(body, mast, fork);
            const laneZ = i === 0 ? -0.75 : 0.75;
            fk.position.set(-0.2, 0.24, laneZ);
            g.add(fk);
            this.anim.whForklifts.push({ group: fk, fork, cargo, phase: i * 0.5, laneZ });
          }

          this.stationAnchors.WHOLESALER = {
            PALLET: { label: '팔레트 적재 존 (배치 입고)', pos: new THREE.Vector3(-1.9, 1.8, -0.4) },
            PACK:   { label: '소분 · 피킹 작업대 (R주기)', pos: new THREE.Vector3(2.0, 1.4, -0.2) }
          };
        }

        buildRetailerInterior() {
          const g = this.createInteriorBase('RETAILER');
          [-0.4, 0.65, 1.7].forEach((sx) => {
            const gondola = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.15, 2.7), this.mats.white);
            gondola.position.set(sx, 0.82, -0.35);
            gondola.castShadow = true;
            this.addEdges(gondola, 0.25);
            g.add(gondola);

            // Stockout alert strip on top of each gondola (visible when OH === 0)
            const strip = new THREE.Mesh(
              new THREE.BoxGeometry(0.36, 0.08, 2.74),
              new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.85 })
            );
            strip.position.set(sx, 1.44, -0.35);
            strip.visible = false;
            g.add(strip);
            this.anim.retStockoutStrips.push(strip);
          });

          const posDesk = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.78, 1.6), this.mats.green);
          posDesk.position.set(2.55, 0.63, 0.35);
          g.add(posDesk);

          // POS Cashier & Scanner glow
          const cashier = this.createWorkerMesh(0x10b981);
          cashier.position.set(3.0, 0.24, 0.35);
          cashier.rotation.y = -Math.PI / 2;
          g.add(cashier);

          const scanMat = new THREE.MeshStandardMaterial({
            color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 0.4, roughness: 0.2
          });
          const scanner = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.32), scanMat);
          scanner.position.set(2.55, 1.06, 0.35);
          g.add(scanner);
          this.anim.retPosScanner = { mesh: scanner, mat: scanMat };

          // POS Data Sharing rising pulses (emitted when posSharing === true)
          const posPulseGeo = new THREE.SphereGeometry(0.11, 8, 8);
          for (let i = 0; i < 3; i++) {
            const pMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.85 });
            const pMesh = new THREE.Mesh(posPulseGeo, pMat);
            pMesh.position.set(2.55, 1.2, 0.35);
            pMesh.visible = false;
            g.add(pMesh);
            this.anim.retPosPulses.push({ mesh: pMesh, mat: pMat, phase: i / 3 });
          }

          // Online Picking Zone mat on back-left floor
          const onlineMat = new THREE.Mesh(
            new THREE.BoxGeometry(1.7, 0.03, 1.5),
            new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.35 })
          );
          onlineMat.position.set(-2.25, 0.255, -1.35);
          g.add(onlineMat);

          const entL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), this.mats.slate);
          entL.position.set(-0.15, 1.02, 2.38);
          const entR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 0.14), this.mats.slate);
          entR.position.set(1.45, 1.02, 2.38);
          const entTop = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.16, 0.18), this.mats.blue);
          entTop.position.set(0.65, 1.78, 2.38);
          const entMat = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.03, 0.55), this.mats.slate);
          entMat.position.set(0.65, 0.255, 2.22);
          g.add(entL, entR, entTop, entMat);

          g.add(this.anim.retShelfStockGroup, this.anim.retOnlineGroup);

          [
            { aisleX: 0.12, phase: 0.00, coat: 0x10b981 },
            { aisleX: 1.18, phase: 0.28, coat: 0x2563eb },
            { aisleX: 0.12, phase: 0.56, coat: 0xf59e0b },
            { aisleX: 1.18, phase: 0.82, coat: 0x7c3aed }
          ].forEach((cfg) => {
            const shopper = this.createWorkerMesh(cfg.coat);
            const bag = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.20, 0.11), this.mats.kraft);
            bag.position.set(-0.18, 0.34, 0.06);
            bag.visible = false;
            shopper.add(bag);
            shopper.position.set(0.65, 0.24, 2.4);
            g.add(shopper);
            this.anim.retShoppers.push({ mesh: shopper, bag, aisleX: cfg.aisleX, phase: cfg.phase });
          });

          this.stationAnchors.RETAILER = {
            SHELF:  { label: '매장 진열대', pos: new THREE.Vector3(0.65, 1.8, -0.5) },
            ONLINE: { label: '온라인 피킹 존', pos: new THREE.Vector3(-2.25, 1.4, -1.35) },
            POS:    { label: 'POS 결제 카운터', pos: new THREE.Vector3(2.55, 1.6, 0.35) },
            DOOR:   { label: '고객 출입구', pos: new THREE.Vector3(0.65, 2.0, 2.35) }
          };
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

          this.routes.forEach((rt, rIdx) => {
            for (let i = 0; i < 3; i++) {
              const truck = new THREE.Group();
              const cargo = new THREE.Mesh(
                new THREE.BoxGeometry(rt.bulk ? 1.52 : 1.28, 0.72, 0.68),
                rt.bulk ? this.mats.slate : this.mats.white
              );
              cargo.position.set(-0.16, 0.54, 0); cargo.castShadow = true; this.addEdges(cargo, 0.32);

              const cab = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.58, 0.64), rt.bulk ? this.mats.amber : this.mats.blue);
              cab.position.set(0.76, 0.47, 0); cab.castShadow = true; this.addEdges(cab, 0.24);

              const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.54), this.mats.glass);
              windshield.position.set(1.01, 0.56, 0);
              const deflector = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.56), rt.bulk ? this.mats.amber : this.mats.blue);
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

        buildRawMaterialTerminal() {
          const tp = this.rawTerminalPos;
          const g = new THREE.Group();
          g.position.set(tp.x, 0, tp.z);

          const pad = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, 5.6), this.mats.pad);
          pad.position.y = 0.08; pad.receiveShadow = true; this.addEdges(pad, 0.26);
          g.add(pad);
          this.addContactShadow(g, 7.6, 6.0, 0, 0.02, 0, 0.65);

          // Status ring around terminal pad
          const ringGeo = new THREE.RingGeometry(4.0, 4.26, 4);
          ringGeo.rotateX(-Math.PI / 2);
          ringGeo.rotateY(Math.PI / 4);
          const ringMat = new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.position.y = 0.035;
          g.add(ring);
          this.ringMeshes.RAW_TERMINAL = ring;

          const shell = new THREE.Group();
          const gateL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.4, 0.35), this.mats.slate);
          gateL.position.set(-1.8, 1.2, -1.6);
          const gateR = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.4, 0.35), this.mats.slate);
          gateR.position.set(1.8, 1.2, -1.6);
          const gateBeam = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.32, 0.38), this.mats.amber);
          gateBeam.position.set(0, 2.45, -1.6);
          this.addEdges(gateBeam, 0.3);
          shell.add(gateL, gateR, gateBeam);

          const office = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 2.6), this.mats.white);
          office.position.set(1.8, 0.98, 0.8); office.castShadow = true; this.addEdges(office, 0.26);
          const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 2.8), this.mats.slate);
          roof.position.set(1.8, 1.95, 0.8);
          const winMat = new THREE.MeshStandardMaterial({
            color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 0.3, roughness: 0.2
          });
          const win = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 0.06), winMat);
          win.position.set(1.8, 1.15, -0.51);
          shell.add(office, roof, win);
          this.nightWarmMats.push(winMat);

          const silo1 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 2.6, 14), this.mats.metal);
          silo1.position.set(-1.8, 1.38, 0.6); silo1.castShadow = true;
          const silo2 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 2.6, 14), this.mats.metal);
          silo2.position.set(-1.8, 1.38, 2.0); silo2.castShadow = true;
          shell.add(silo1, silo2);

          const sigMat = new THREE.MeshStandardMaterial({
            color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.65, roughness: 0.2
          });
          const sig = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), sigMat);
          sig.position.set(-1.8, 2.8, -1.6);
          shell.add(sig);
          this.rawTerminalSigMat = sigMat;

          const hit = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.4, 5.6), new THREE.MeshBasicMaterial({ visible: false }));
          hit.position.y = 1.7;
          hit.userData.nodeId = 'RAW_TERMINAL';
          g.add(hit, shell);
          this.hitTargets.push(hit);

          this.registerExteriorMaterials('RAW_TERMINAL', shell);
          this.exteriors.RAW_TERMINAL = shell;
          this.fadeStates.RAW_TERMINAL = 1.0;

          this.scene.add(g);
          this.rawTerminalGroup = g;
        }

        createDeliveryDroneMesh() {
          const d = new THREE.Group();
          const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.15, 0.46), this.mats.white);
          body.castShadow = true; this.addEdges(body, 0.35);
          const led = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), this.mats.cyanLed);
          led.position.y = 0.12;
          d.add(body, led);

          const rotors = [];
          const rotorMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.62, side: THREE.DoubleSide });
          [[-0.30, -0.30], [0.30, -0.30], [-0.30, 0.30], [0.30, 0.30]].forEach(([ax, az]) => {
            const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.40), this.mats.slate);
            arm.position.set(ax * 0.5, 0.02, az * 0.5);
            arm.rotation.y = Math.atan2(ax, az);
            const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.015, 10), rotorMat);
            disc.position.set(ax, 0.07, az);
            d.add(arm, disc);
            rotors.push(disc);
          });

          const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.24, 0.30), this.mats.kraft);
          parcel.position.y = -0.22; parcel.castShadow = true; this.addEdges(parcel, 0.25);
          d.add(parcel);
          d.userData = { rotors, parcel };
          return d;
        }

        buildOnlineConsumerHub() {
          const hp = this.onlineHubPos;
          const g = new THREE.Group();
          g.position.set(hp.x, 0, hp.z);

          const pad = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 4.6), this.mats.pad);
          pad.position.set(0, 0.07, 0); pad.receiveShadow = true; this.addEdges(pad, 0.26);
          g.add(pad);
          this.addContactShadow(g, 7.2, 5.0, 0, 0.02, 0, 0.65);

          [
            { x: -1.9, z: -0.3, w: 1.55, h: 1.65, d: 1.55 },
            { x:  0.0, z: -0.7, w: 1.85, h: 2.35, d: 1.65 },
            { x:  1.9, z:  0.2, w: 1.50, h: 1.45, d: 1.50 }
          ].forEach((hs) => {
            const b = new THREE.Mesh(new THREE.BoxGeometry(hs.w, hs.h, hs.d), this.mats.white);
            b.position.set(hs.x, 0.14 + hs.h * 0.5, hs.z);
            b.castShadow = true; b.receiveShadow = true; this.addEdges(b, 0.28);
            g.add(b);

            const winMat = new THREE.MeshStandardMaterial({
              color: 0xfef3c7, emissive: 0xfbbf24, emissiveIntensity: 0.35, roughness: 0.2
            });
            const winF = new THREE.Mesh(new THREE.BoxGeometry(hs.w * 0.64, 0.34, 0.05), winMat);
            winF.position.set(hs.x, 0.14 + hs.h * 0.62, hs.z + hs.d * 0.5 + 0.01);
            const winS = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, hs.d * 0.55), winMat);
            winS.position.set(hs.x + hs.w * 0.5 + 0.01, 0.14 + hs.h * 0.62, hs.z);
            g.add(winF, winS);
            this.onlineHubWindows.push(winMat);
          });

          const cloudBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.50, 0.55, 14), this.mats.slate);
          cloudBase.position.set(-1.6, 0.42, 1.35);
          const cloudMast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.4, 8), this.mats.metal);
          cloudMast.position.set(-1.6, 1.35, 1.35);
          const cloudOrb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), this.mats.cyanLed);
          cloudOrb.position.set(-1.6, 2.12, 1.35);
          const ringGeo = new THREE.RingGeometry(0.32, 0.42, 24);
          ringGeo.rotateX(-Math.PI / 2);
          const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65, side: THREE.DoubleSide });
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.position.set(-1.6, 2.12, 1.35);
          g.add(cloudBase, cloudMast, cloudOrb, ring);
          this.onlineHubRing = { mesh: ring, mat: ringMat };

          const dPad = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.72, 0.06, 20), this.mats.slate);
          dPad.position.set(0.3, 0.17, 1.35);
          const dRingGeo = new THREE.RingGeometry(0.46, 0.54, 24);
          dRingGeo.rotateX(-Math.PI / 2);
          const dRing = new THREE.Mesh(dRingGeo, new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }));
          dRing.position.set(0.3, 0.21, 1.35);
          g.add(dPad, dRing);

          const pl = new THREE.PointLight(0x38bdf8, 0, 12, 1.7);
          pl.position.set(0, 3.2, 0);
          g.add(pl);
          this.onlineHubLight = pl;

          this.scene.add(g);
          this.onlineHubGroup = g;

          const hubOrigin = new THREE.Vector3(hp.x - 1.6, 2.15, hp.z + 1.35);
          const dronePadWorld = new THREE.Vector3(hp.x + 0.3, 0.35, hp.z + 1.35);
          const retTarget = new THREE.Vector3(NODE_META.RETAILER.pos.x, 2.4, NODE_META.RETAILER.pos.z);
          const dcTarget = new THREE.Vector3(NODE_META.DISTRIBUTOR.pos.x, 3.0, NODE_META.DISTRIBUTOR.pos.z);

          [
            { start: hubOrigin, end: retTarget, peakY: 7.4, color: 0x0ea5e9, minShare: 1 },
            { start: hubOrigin, end: dcTarget,  peakY: 11.8, color: 0x8b5cf6, minShare: 20 }
          ].forEach((spec, idx) => {
            const mid = new THREE.Vector3((spec.start.x + spec.end.x) * 0.5, spec.peakY, (spec.start.z + spec.end.z) * 0.5);
            const curve = new THREE.QuadraticBezierCurve3(spec.start, mid, spec.end);
            const mesh = new THREE.Mesh(
              new THREE.TubeGeometry(curve, 32, 0.08, 6, false),
              new THREE.MeshBasicMaterial({ color: spec.color, transparent: true, opacity: 0.48 })
            );
            this.scene.add(mesh);
            this.onlineOrderArcs.push({ mesh, curve, minShare: spec.minShare });

            for (let p = 0; p < 2; p++) {
              const pMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), new THREE.MeshBasicMaterial({ color: spec.color }));
              this.scene.add(pMesh);
              this.onlineOrderPulses.push({ mesh: pMesh, curve, phase: p * 0.5 + idx * 0.25, minShare: spec.minShare });
            }
          });

          [
            { from: new THREE.Vector3(NODE_META.RETAILER.pos.x, 2.5, NODE_META.RETAILER.pos.z), to: dronePadWorld, peakY: 6.4, minShare: 1, phase: 0.0 },
            { from: new THREE.Vector3(NODE_META.DISTRIBUTOR.pos.x, 3.2, NODE_META.DISTRIBUTOR.pos.z), to: dronePadWorld, peakY: 10.2, minShare: 30, phase: 0.5 }
          ].forEach((dr) => {
            const mid = new THREE.Vector3((dr.from.x + dr.to.x) * 0.5, dr.peakY, (dr.from.z + dr.to.z) * 0.5);
            const curve = new THREE.QuadraticBezierCurve3(dr.from, mid, dr.to);

            const arcPts = curve.getPoints(28).map((pt) => new THREE.Vector3(pt.x, pt.y + 0.6, pt.z));
            const arcGeo = new THREE.BufferGeometry().setFromPoints(arcPts);
            const arcLine = new THREE.Line(
              arcGeo,
              new THREE.LineDashedMaterial({ color: 0x0284c7, dashSize: 0.45, gapSize: 0.35, transparent: true, opacity: 0.45 })
            );
            arcLine.computeLineDistances();
            this.scene.add(arcLine);
            this.onlineDroneArcs.push({ mesh: arcLine, minShare: dr.minShare });

            const drone = this.createDeliveryDroneMesh();
            this.scene.add(drone);
            this.onlineDrones.push({ mesh: drone, curve, minShare: dr.minShare, phase: dr.phase });
          });
        }

        initLabels() {
          const layer = document.getElementById('label-layer');
          layer.innerHTML = '';
          NODE_IDS.forEach((id) => {
            const meta = NODE_META[id];
            const el = document.createElement('div');
            el.className = 'fac-label tabular';
            el.style.left = '0px';
            el.style.top = '0px';
            el.style.willChange = 'transform';
            el.innerHTML = `
              <span class="fac-dot" style="background:${meta.color};"></span>
              <span>${meta.code}. ${meta.short}</span>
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
              ohEl: el.querySelector('.l-oh'),
              boWrapEl: el.querySelector('.l-bo-wrap'),
              boEl: el.querySelector('.l-bo'),
              lastOh: null,
              lastBo: null,
              lastDisplay: '',
              lastX: NaN,
              lastY: NaN
            };

            this.stationLabelRefs[id] = [];
            Object.entries(this.stationAnchors[id] || {}).forEach(([, st]) => {
              const sEl = document.createElement('div');
              sEl.className = 'st-label';
              sEl.textContent = st.label;
              sEl.style.left = '0px';
              sEl.style.top = '0px';
              sEl.style.willChange = 'transform';
              sEl.style.display = 'none';
              layer.appendChild(sEl);
              this.stationLabelRefs[id].push({
                el: sEl,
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
        }

        // Update label text/badges only on turn or parameter change (not 60fps)
        syncLabelData(state) {
          NODE_IDS.forEach((id) => {
            const ref = this.facLabelRefs[id];
            const n = state.nodes[id];
            if (!ref || !n) return;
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
        }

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
          this._labelsDirty = true;
        }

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
        }

        focusNode(id) {
          const pos = id === 'RAW_TERMINAL' ? this.rawTerminalPos : NODE_META[id].pos;
          this.targetOrbit.target.set(pos.x, 0.8, pos.z);
          this.targetOrbit.zoom = 3.15;
          this.targetOrbit.phi = Math.PI * 0.27;
        }

        resetCamera() {
          this.targetOrbit.target.set(0, 0, 1);
          this.targetOrbit.zoom = 1.0;
          this.targetOrbit.theta = Math.PI * 0.24;
          this.targetOrbit.phi = Math.PI * 0.28;
        }

        bindPointerControls() {
          let dragging = false, startX = 0, startY = 0, moved = false;

          const pickNode = (e) => {
            const rect = this.canvas.getBoundingClientRect();
            this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            this.raycaster.setFromCamera(this.pointer, this.camera);
            const hits = this.raycaster.intersectObjects(this.hitTargets, false);
            return hits.length > 0 ? hits[0].object.userData.nodeId : null;
          };

          this.canvas.addEventListener('pointerdown', (e) => {
            dragging = true; moved = false; startX = e.clientX; startY = e.clientY;
          });
          window.addEventListener('pointermove', (e) => {
            if (dragging) {
              const dx = e.clientX - startX; const dy = e.clientY - startY;
              if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
              startX = e.clientX; startY = e.clientY;
              this.targetOrbit.theta -= dx * 0.006;
              this.targetOrbit.phi = Math.max(0.28, Math.min(1.22, this.targetOrbit.phi - dy * 0.005));
              return;
            }
            if (!simState.focusedInteriorId && e.target === this.canvas) {
              const hitId = pickNode(e);
              if (hitId !== this.hoveredNodeId) {
                this.hoveredNodeId = hitId;
                this.canvas.style.cursor = hitId ? 'pointer' : 'grab';
              }
            }
          });
          window.addEventListener('pointerup', () => { dragging = false; });
          this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            this.targetOrbit.zoom = Math.max(0.65, Math.min(4.2, this.targetOrbit.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
          }, { passive: false });

          this.canvas.addEventListener('click', (e) => {
            if (moved) return;
            const id = pickNode(e);
            if (id) this._selectNode(id);
          });
          this.canvas.addEventListener('dblclick', (e) => {
            const id = pickNode(e);
            if (id) this._focusInterior(id);
          });
        }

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
        }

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
                  const stage = (fm.stages || [])[i];
                  let text = stRef.baseLabel || '';
                  if (fm.processOpen && stage) {
                    const flag = stage.downThisTurn
                      ? '고장'
                      : (fm.openBottleneckId === stage.id ? '병목' : '가동');
                    const wipBit = stage.id === 'INPUT' ? '' : ` ${stage.wip}`;
                    text = `${stage.name}${wipBit} ${flag}`;
                  }
                  if (stRef.el.textContent !== text) stRef.el.textContent = text;
                  stRef.el.classList.toggle('is-down', Boolean(fm.processOpen && stage && stage.downThisTurn));
                  stRef.el.classList.toggle(
                    'is-bottleneck',
                    Boolean(fm.processOpen && stage && !stage.downThisTurn && fm.openBottleneckId === stage.id)
                  );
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
        }

        // Toggle visibility on pre-allocated mesh pools (zero allocations, zero dispose leaks)
        syncDynamicInteriorStocks(state) {
          const setPoolCount = (pool, count) => {
            for (let i = 0; i < pool.length; i++) {
              pool[i].visible = i < count;
            }
          };

          const supBoxes = Math.min(18, Math.max(2, Math.round(state.nodes.SUPPLIER.oh / 14)));
          setPoolCount(this.stockPools.supYard, supBoxes);

          const dockBoxes = Math.min(8, Math.max(1, Math.round((state.supMetrics.moq + state.supMetrics.lastBatchSurge) / 25)));
          setPoolCount(this.stockPools.supDock, dockBoxes);

          const wipCount = Math.min(12, Math.max(1, Math.round(state.facMetrics.wip / 8)));
          setPoolCount(this.stockPools.facWip, wipCount);

          const cdFactor = Math.max(0.2, 1 - state.dcMetrics.crossDockRate / 120);
          const rackCount = Math.min(20, Math.max(2, Math.round((state.nodes.DISTRIBUTOR.oh / 10) * cdFactor)));
          setPoolCount(this.stockPools.dcRack, rackCount);

          const whCount = Math.min(16, Math.max(2, Math.round(state.nodes.WHOLESALER.oh / 10)));
          setPoolCount(this.stockPools.whPallet, whCount);

          const retCount = Math.min(18, Math.max(0, Math.round(state.nodes.RETAILER.oh / 7)));
          setPoolCount(this.stockPools.retShelf, retCount);

          // Factory Quality Q defect boxes (higher defect rate -> more red reject boxes)
          const openInspect = state.facMetrics.processOpen
            ? (state.facMetrics.stages || []).find((stage) => stage.hasDefect)
            : null;
          const defectRate = openInspect
            ? Math.round((openInspect.defectRate || 0) * 100)
            : Math.max(0, 100 - state.facMetrics.baseQ);
          const rejectCount = defectRate <= 1 ? 0 : Math.min(8, Math.max(1, Math.round(defectRate / 3.5)));
          setPoolCount(this.stockPools.facReject, rejectCount);

          // Factory overtime technicians & overhead work light
          const isOT = Boolean(state.facMetrics.overtime);
          this.anim.facOvertimeWorkers.forEach((w) => { w.visible = isOT; });
          if (this.anim.facOvertimeLamp) {
            this.anim.facOvertimeLamp.mesh.visible = isOT;
            this.anim.facOvertimeLamp.mat.emissiveIntensity = isOT ? 1.6 : 0.0;
          }

          // Wholesaler Review Period R accumulated demand boxes
          const accumCount = state.whMetrics.reviewPeriod > 1
            ? Math.min(8, Math.round(state.whMetrics.accumDemand / 18))
            : 0;
          setPoolCount(this.stockPools.whAccum, accumCount);

          // Retailer Online Picking Zone boxes & shelf stockout alert strips
          const onlineBoxes = Math.min(9, Math.round((state.retMetrics.onlineShare / 80) * 9));
          setPoolCount(this.stockPools.retOnline, onlineBoxes);

          const isRetEmpty = state.nodes.RETAILER.oh <= 0;
          this.anim.retStockoutStrips.forEach((s) => { s.visible = isRetEmpty; });

          // Raw Material Terminal staging buffer (driven by pendingQueue + RAW_IN pipeline)
          const rtm = state.rawMetrics || { pendingQueue: 0 };
          const rawQty = rtm.pendingQueue * 1.5 + getPipeSum('RAW_IN');
          const rawBufCount = Math.min(12, Math.max(2, Math.round(rawQty / 14)));
          setPoolCount(this.stockPools.rawBuffer, rawBufCount);
        }

        // Cache per-route simulation metrics once per turn (eliminates 60fps getPipeSum & getNodeBWE)
        cacheRouteMetrics(state) {
          for (let i = 0; i < this.routes.length; i++) {
            const rt = this.routes[i];
            const pipeQty = getPipeSum(rt.key);
            let activeTruckCount = 1;
            if (pipeQty <= 0) activeTruckCount = 0;
            else if (pipeQty > 80) activeTruckCount = 3;
            else if (pipeQty > 30) activeTruckCount = 2;

            const destNode = state.nodes[rt.targetId];
            const lastOrderQty = destNode ? destNode.lastOrder : 40;
            const bwe = rt.targetId ? getNodeBWE(rt.targetId) : 1.0;
            const pulseScale = Math.min(2.2, Math.max(0.75, (lastOrderQty / 40) * Math.sqrt(bwe)));

            this.routeCache[rt.key] = {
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
          this.syncDynamicInteriorStocks(state);
        }

        render(timeSec, dt) {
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
            const targetVis = simState.focusedInteriorId === id ? 0.0 : 1.0;
            this.fadeStates[id] += (targetVis - this.fadeStates[id]) * Math.min(1, dt * 7);
            const f = this.fadeStates[id];
            const shell = this.exteriors[id];
            if (shell) {
              shell.visible = f > 0.04;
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
              const isFocus = (this.hoveredNodeId === id || simState.selectedNodeId === id);
              const targetScale = isFocus ? 1.055 : 1.0;
              const s = ring.scale.x + (targetScale - ring.scale.x) * Math.min(1, dt * 10);
              ring.scale.set(s, s, s);
              ring.material.opacity = isFocus ? 0.96 : 0.72;
            }

            const beacon = this.statusBeacons[id];
            if (beacon) {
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
            const lastOrderQty = cached ? cached.lastOrderQty : 40;
            const isVisible = lastOrderQty > 0 && !isFocused;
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
            const fm = simState.facMetrics;
            const isStarved = fm.starvationLast > 0 || (simState.turn > 0 && fm.lastProd === 0);
            if (this.anim.facStarveBulb) {
              this.anim.facStarveBulb.mesh.visible = isStarved;
              if (isStarved) {
                this.anim.facStarveBulb.mat.emissiveIntensity = 0.7 + 1.8 * (0.5 + 0.5 * Math.sin(timeSec * 9.0));
              }
            }
            const lineDown = Boolean(fm.processOpen && (fm.stages || []).some((stage) => stage.downThisTurn));
            const speedBoost = (isStarved || lineDown) ? 0.15 : (fm.overtime ? 1.35 : 1.0);
            this.anim.facConveyorBoxes.forEach((b) => {
              const u = (b.phase + timeSec * 0.25 * speedBoost * Math.max(0.5, runMult)) % 1;
              b.mesh.position.x = -2.6 + u * 5.2;
            });
            this.anim.facRobotArms.forEach((arm, idx) => {
              arm.rotation.z = Math.sin(timeSec * 3.8 * speedBoost + idx) * (isStarved ? 0.1 : 0.45);
            });
            if (this.anim.facWarnLight) {
              const xs = this.anim.facStationXs || [-2.4, -1.2, 0, 1.2, 2.4];
              let warnIdx = 1;
              if (fm.processOpen && fm.stages && fm.stages.length) {
                const found = fm.stages.findIndex((stage) => stage.id === fm.openBottleneckId);
                if (found >= 0) warnIdx = found;
                const down = fm.stages.some((stage) => stage.downThisTurn);
                const pulse = 0.5 + 0.5 * Math.sin(timeSec * (down ? 9 : 3));
                this.anim.facWarnLight.light.intensity = down ? (1.4 * pulse) : (0.35 * pulse);
              } else {
                const freq = 2.5 + fm.setupLossPct * 0.38;
                const pulse = 0.5 + 0.5 * Math.sin(timeSec * freq);
                this.anim.facWarnLight.light.intensity = (0.3 + fm.setupLossPct * 0.09) * pulse;
              }
              const x = xs[warnIdx];
              this.anim.facWarnLight.bulb.position.x = x;
              this.anim.facWarnLight.light.position.x = x;
            }
          }

          if (this.interiors.DISTRIBUTOR && this.interiors.DISTRIBUTOR.visible) {
            const cd = simState.dcMetrics.crossDockRate;
            const visBoxes = Math.max(2, Math.round(2 + (cd / 100) * 10));
            const sSpeed = 0.22 + (cd / 100) * 0.45;
            this.anim.dcSorterBoxes.forEach((b, idx) => {
              b.mesh.visible = idx < visBoxes;
              const u = (b.phase + timeSec * sSpeed * Math.max(0.5, runMult)) % 1;
              b.mesh.position.z = -1.9 + u * 3.8;
            });
            // AS/RS Stacker Crane Z-travel + Y-lift motion (inversely active with Cross-Docking rate)
            if (this.anim.dcStacker) {
              const storageAct = Math.max(0.25, 1.0 - (cd / 130));
              const stT = timeSec * 0.9 * storageAct * Math.max(0.5, runMult);
              this.anim.dcStacker.group.position.z = -0.3 + Math.sin(stT) * 1.35;
              this.anim.dcStacker.carriage.position.y = 0.55 + (0.5 + 0.5 * Math.cos(stT * 1.7)) * 1.15;
              this.anim.dcStacker.box.visible = Math.cos(stT) > -0.2;
            }
            this.anim.dcAgvs.forEach((a) => {
              const zPos = Math.sin(timeSec * 1.3 + a.phase * Math.PI * 2) * 1.6;
              a.mesh.position.z = zPos;
              a.parcel.visible = Math.cos(timeSec * 1.3 + a.phase * Math.PI * 2) > 0;
            });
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
