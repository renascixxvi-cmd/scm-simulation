// 3D 부지, 도로, 조경, 5단계 건물 외관, 원자재 터미널 및 온라인 허브
import { NODE_IDS, NODE_META } from '../config.js';
const THREE = globalThis.THREE;

function makePadNumberTexture(code, hexColor) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = hexColor;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(8, 8, 112, 112, 22) : ctx.rect(8, 8, 112, 112);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

export const siteAndExteriorMethods = {
  buildSiteAndRoads() {
          // Expanded 74 x 46 Plinth with crisp architectural rim
          this.plinthMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
          const plinth = new THREE.Mesh(new THREE.BoxGeometry(74, 1.4, 46), this.plinthMat);
          plinth.position.set(0, -0.7, 0);
          plinth.receiveShadow = true;
          this.addEdges(plinth, 0.32);
          this.scene.add(plinth);

          // Subtle dark architectural bevel rim around top edge of plinth for diorama depth
          const rimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });
          const rimN = new THREE.Mesh(new THREE.BoxGeometry(74.4, 0.18, 0.36), rimMat);
          rimN.position.set(0, 0.06, -23.0);
          const rimS = new THREE.Mesh(new THREE.BoxGeometry(74.4, 0.18, 0.36), rimMat);
          rimS.position.set(0, 0.06, 23.0);
          const rimW = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 46.4), rimMat);
          rimW.position.set(-37.0, 0.06, 0);
          const rimE = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 46.4), rimMat);
          rimE.position.set(37.0, 0.06, 0);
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
          this.whApronGroup = new THREE.Group();
          this.scene.add(this.whApronGroup);
          dockAprons.forEach((ap, idx) => {
            const targetParent = idx === 3 ? this.whApronGroup : this.scene;
            const m = new THREE.Mesh(new THREE.BoxGeometry(ap.w, 0.05, ap.d), apronMat);
            m.position.set(ap.x, 0.045, ap.z);
            m.receiveShadow = true;
            targetParent.add(m);

            const bays = Math.max(2, Math.floor(ap.w / 1.8));
            for (let b = 0; b <= bays; b++) {
              const gx = ap.x - ap.w * 0.42 + (b / bays) * (ap.w * 0.84);
              const line = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.015, ap.d * 0.76), guideMat);
              line.position.set(gx, 0.075, ap.z);
              targetParent.add(line);
            }
            const bZ = ap.z + (ap.dir < 0 ? -ap.d * 0.45 : ap.d * 0.45);
            const bumper = new THREE.Mesh(new THREE.BoxGeometry(ap.w * 0.88, 0.10, 0.14), bumperMat);
            bumper.position.set(ap.x, 0.10, bZ);
            targetParent.add(bumper);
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

          // Routes: 5 standard sectors + 1 D2C direct express bypass highway (DC -> RETAILER)
          this.routeGroups = {};
          const routeDefs = [
            { key: 'RAW_IN',     pipeKey: 'RAW_IN',     targetId: 'SUPPLIER',    pts: [[-24, 8.5], [-24, 0], [-24, -8.5]], bulk: true },
            { key: 'SUP_TO_FAC', pipeKey: 'SUP_TO_FAC', targetId: 'FACTORY',     pts: [[-20, -12], [-12, -12], [-4.5, -12]], bulk: true },
            { key: 'FAC_TO_DC',  pipeKey: 'FAC_TO_DC',  targetId: 'DISTRIBUTOR', pts: [[4.5, -12], [12, -12], [20, -12]], bulk: false },
            { key: 'DC_TO_WH',   pipeKey: 'DC_TO_WH',   targetId: 'WHOLESALER',  pts: [[24, -8], [24, -1], [8, -1], [-8, -1], [-8, 6]], bulk: false },
            { key: 'WH_TO_RET',  pipeKey: 'WH_TO_RET',  targetId: 'RETAILER',    pts: [[-4, 10], [8, 10], [18, 10]], bulk: false },
            { key: 'DC_TO_RET_DIRECT', pipeKey: 'WH_TO_RET', targetId: 'RETAILER', pts: [[24, -8], [24.8, -1], [23.8, 4.2], [22, 6.8]], bulk: false, isDirectBypass: true }
          ];

          // Shared geometries for streetlamps & lightweight ground glow pools (replaces 15 PointLights)
          const poleGeo = new THREE.CylinderGeometry(0.05, 0.06, 2.2, 6);
          const lampGeo = new THREE.SphereGeometry(0.12, 8, 8);
          const glowPlaneGeo = new THREE.PlaneGeometry(4.4, 4.4);
          glowPlaneGeo.rotateX(-Math.PI / 2);

          const upVec = new THREE.Vector3(0, 1, 0);
          routeDefs.forEach((rd) => {
            const routeGroup = new THREE.Group();
            routeGroup.visible = !rd.isDirectBypass;
            this.scene.add(routeGroup);
            this.routeGroups[rd.key] = routeGroup;

            const vecs = rd.pts.map(([x, z]) => new THREE.Vector3(x, 0.06, z));
            const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.25);

            const shoulder = new THREE.Mesh(
              new THREE.TubeGeometry(curve, 36, 1.12, 4, false),
              rd.isDirectBypass
                ? new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.65 })
                : this.mats.pad
            );
            shoulder.scale.y = 0.04;
            shoulder.position.y = -0.005;
            shoulder.receiveShadow = true;
            routeGroup.add(shoulder);

            const tube = new THREE.Mesh(
              new THREE.TubeGeometry(curve, 36, 0.96, 4, false),
              this.mats.road
            );
            tube.scale.y = 0.05;
            tube.receiveShadow = true;
            routeGroup.add(tube);

            const pts = curve.getPoints(28);
            const dashGeo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, 0.10, p.z)));
            const dashLine = new THREE.Line(
              dashGeo,
              new THREE.LineDashedMaterial({
                color: rd.isDirectBypass ? 0x38bdf8 : 0xf8fafc,
                dashSize: 0.7,
                gapSize: 0.6
              })
            );
            dashLine.computeLineDistances();
            routeGroup.add(dashLine);

            // Crisp directional flow chevron markers on the road surface
            const chevColor = rd.isDirectBypass ? 0x38bdf8 : new THREE.Color(NODE_META[rd.targetId].color).getHex();
            const chevMat = new THREE.MeshBasicMaterial({ color: chevColor, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
            const chevGeo = new THREE.ConeGeometry(0.32, 0.58, 3);
            chevGeo.rotateX(Math.PI / 2);
            [0.32, 0.68].forEach((u) => {
              const cp = curve.getPointAt(u);
              const ct = curve.getTangentAt(u);
              const chev = new THREE.Mesh(chevGeo, chevMat);
              chev.position.set(cp.x, 0.115, cp.z);
              chev.rotation.y = Math.atan2(ct.x, ct.z);
              chev.scale.set(1.0, 0.08, 1.0);
              routeGroup.add(chev);
            });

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
              routeGroup.add(pole, lamp, pool);
              this.nightLampPools.push(pool);
            });

            this.routes.push({
              key: rd.key,
              pipeKey: rd.pipeKey || rd.key,
              targetId: rd.targetId,
              curve,
              bulk: rd.bulk,
              isDirectBypass: Boolean(rd.isDirectBypass)
            });
          });
  },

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
  },

  buildExteriors() {
          this.facSteamPuffs = [];
          NODE_IDS.forEach((id) => {
            const meta = NODE_META[id];
            const accentHex = new THREE.Color(meta.color).getHex();
            const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.42, metalness: 0.12 });
            const g = new THREE.Group();
            g.position.set(meta.pos.x, 0, meta.pos.z);

            const pad = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.16, 5.8), this.mats.pad);
            pad.position.y = 0.08;
            pad.receiveShadow = true;
            this.addEdges(pad, 0.28);
            g.add(pad);

            // Signature color-coded base trim & corner number tile (01..05) for instant visual distinction
            const padTrim = new THREE.Mesh(new THREE.BoxGeometry(7.76, 0.08, 5.96), accentMat);
            padTrim.position.y = 0.04;
            g.add(padTrim);

            const numBadge = new THREE.Mesh(
              new THREE.PlaneGeometry(1.15, 1.15),
              new THREE.MeshBasicMaterial({ map: makePadNumberTexture(meta.code, meta.color), transparent: true })
            );
            numBadge.rotation.x = -Math.PI / 2;
            numBadge.position.set(-3.1, 0.172, 2.25);
            g.add(numBadge);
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
              const s1Cap = new THREE.Mesh(new THREE.ConeGeometry(0.70, 0.55, 14), this.mats.slate.clone());
              s1Cap.position.set(-2.3, 3.72, -0.9);
              const s2 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 3.3, 14), this.mats.metal.clone());
              s2.position.set(-2.3, 1.8, 0.7); s2.castShadow = true;
              const s2Cap = new THREE.Mesh(new THREE.ConeGeometry(0.70, 0.55, 14), this.mats.slate.clone());
              s2Cap.position.set(-2.3, 3.72, 0.7);
              const fascia = new THREE.Mesh(new THREE.BoxGeometry(4.74, 0.26, 3.34), accentMat.clone());
              fascia.position.set(0.6, 2.42, -0.4);
              // Outdoor raw material steel coil stack beside silos
              for (let ci = 0; ci < 3; ci += 1) {
                const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.42, 12), this.mats.slate.clone());
                coil.rotation.z = Math.PI / 2;
                coil.position.set(-2.45 + ci * 0.48, 0.44, 1.85);
                shell.add(coil);
              }
              const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.6, 8), this.mats.slate);
              pipe.rotation.z = Math.PI / 2;
              pipe.position.set(-1.1, 2.85, -0.3);
              const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.10, 0.75), this.mats.slate);
              canopy.position.set(0.6, 1.32, 1.48);
              addDockShutters(2, -0.1, 1.4, 0.68, 1.22);

              const winF = makeWarmWin(3.2, 0.42, 0.08, 0.6, 1.85, 1.22);
              const winS = makeWarmWin(0.08, 0.42, 1.8, 2.92, 1.75, -0.4);
              shell.add(body, s1, s1Cap, s2, s2Cap, fascia, pipe, canopy, winF, winS);
              beaconPos = { x: 2.5, y: 2.95, z: -1.6 };

            } else if (id === 'FACTORY') {
              const body = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.7, 4.2), this.mats.white.clone());
              body.position.set(0, 1.5, 0); body.castShadow = true; this.addEdges(body);
              addParapet(6.2, 4.2, 2.90, 0, 0);

              for (let i = -1; i <= 1; i++) {
                const saw = new THREE.Mesh(new THREE.ConeGeometry(1.15, 0.9, 4), this.mats.white.clone());
                saw.position.set(i * 1.9, 3.35, 0); saw.rotation.y = Math.PI / 4;
                this.addEdges(saw); shell.add(saw);
                const sky = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.25), this.mats.cyanLed.clone());
                sky.position.set(i * 1.9, 3.38, 0.62);
                shell.add(sky);
              }
              const facBand = new THREE.Mesh(new THREE.BoxGeometry(6.32, 0.28, 4.32), accentMat.clone());
              facBand.position.set(0, 2.68, 0);
              const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 2.5, 10), this.mats.slate.clone());
              stack.position.set(-2.4, 3.65, -1.4);
              const stackBand = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.32, 0.24, 10), this.mats.amber);
              stackBand.position.set(-2.4, 4.45, -1.4);
              const stack2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.9, 10), this.mats.slate.clone());
              stack2.position.set(-1.65, 3.35, -1.4);
              // Soft animated steam puffs above primary smokestack
              const puffGeo = new THREE.SphereGeometry(0.28, 8, 8);
              for (let pi = 0; pi < 3; pi += 1) {
                const pMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.55 });
                const puff = new THREE.Mesh(puffGeo, pMat);
                puff.position.set(-2.4, 5.1 + pi * 0.55, -1.4);
                shell.add(puff);
                this.facSteamPuffs.push({ mesh: puff, mat: pMat, phase: pi / 3 });
              }

              const hvac1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.72), this.mats.metal);
              hvac1.position.set(2.1, 3.16, -1.3); this.addEdges(hvac1, 0.3);
              const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 0.75), this.mats.blue);
              canopy.position.set(0, 1.32, 2.42);
              addDockShutters(3, -1.5, 1.5, 0.68, 2.12);

              const winF = makeWarmWin(4.8, 0.46, 0.08, 0, 1.95, 2.12);
              const winS = makeWarmWin(0.08, 0.46, 2.6, 3.12, 1.85, 0);
              shell.add(body, facBand, stack, stackBand, stack2, hvac1, canopy, winF, winS);
              beaconPos = { x: 2.7, y: 3.35, z: 1.7 };

            } else if (id === 'DISTRIBUTOR') {
              const body = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.9, 4.4), this.mats.white.clone());
              body.position.set(0, 1.6, 0); body.castShadow = true; this.addEdges(body);
              addParapet(6.4, 4.4, 3.10, 0, 0);

              const solarFrame = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.10, 3.8), this.mats.slate);
              solarFrame.position.set(0, 3.16, 0);
              const solar = new THREE.Mesh(new THREE.BoxGeometry(5.55, 0.12, 3.55), this.mats.solar.clone());
              solar.position.set(0, 3.22, 0);
              const dcCrown = new THREE.Mesh(new THREE.BoxGeometry(6.54, 0.28, 4.54), accentMat.clone());
              dcCrown.position.set(0, 2.86, 0);

              const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.14, 0.86), accentMat.clone());
              canopy.position.set(0, 1.34, 2.52);
              addDockShutters(4, -1.95, 1.3, 0.68, 2.22, 0.78);

              const winF = makeWarmWin(4.8, 0.40, 0.08, 0, 2.25, 2.22);
              const winS = makeWarmWin(0.08, 0.40, 2.8, -3.22, 2.15, 0);
              shell.add(body, dcCrown, solarFrame, solar, canopy, winF, winS);
              beaconPos = { x: 2.8, y: 3.55, z: -1.8 };

            } else if (id === 'WHOLESALER') {
              const body = new THREE.Mesh(new THREE.BoxGeometry(5.8, 2.3, 3.8), this.mats.white.clone());
              body.position.set(0, 1.3, 0); body.castShadow = true; this.addEdges(body);
              const roof = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.24, 4.0), accentMat.clone());
              roof.position.set(0, 2.55, 0);
              const roofCap = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.14, 3.4), this.mats.slate.clone());
              roofCap.position.set(0, 2.72, 0);
              const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.38, 0.8), this.mats.metal);
              hvac.position.set(-1.6, 2.94, -0.9); this.addEdges(hvac, 0.3);
              // Outdoor staging pallets beside wholesaler loading zone
              for (let pi = 0; pi < 3; pi += 1) {
                const pal = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.44, 0.55), this.mats.kraft.clone());
                pal.position.set(2.35, 0.38, -2.35 + pi * 0.68);
                shell.add(pal);
              }

              const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 0.78), this.mats.amber);
              canopy.position.set(0, 1.28, -2.22);
              addDockShutters(3, -1.4, 1.4, 0.66, -1.92);

              const winF = makeWarmWin(4.2, 0.38, 0.08, 0, 1.72, 1.92);
              const winS = makeWarmWin(0.08, 0.38, 2.2, 2.92, 1.68, 0);
              shell.add(body, roof, roofCap, hvac, canopy, winF, winS);
              beaconPos = { x: 2.6, y: 2.95, z: 1.6 };

            } else if (id === 'RETAILER') {
              const body = new THREE.Mesh(new THREE.BoxGeometry(5.4, 2.3, 3.1), this.mats.white.clone());
              body.position.set(0, 1.31, -0.1); body.castShadow = true; this.addEdges(body);
              addParapet(5.4, 3.1, 2.52, 0, -0.1);

              const hvac = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.34, 0.65), this.mats.metal);
              hvac.position.set(-1.6, 2.75, -0.8); this.addEdges(hvac, 0.28);

              const awning = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.20, 1.05), this.mats.green.clone());
              awning.position.set(0, 2.25, 1.62);
              const storeSign = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.42, 0.24), accentMat.clone());
              storeSign.position.set(0, 2.74, 1.35);
              // Entrance planters flanking storefront
              [-1.4, 1.4].forEach((px) => {
                const pot = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.45), this.mats.slate.clone());
                pot.position.set(px, 0.32, 1.92);
                const bush = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), this.mats.green.clone());
                bush.position.set(px, 0.62, 1.92);
                shell.add(pot, bush);
              });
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

              shell.add(body, hvac, awning, storeSign, fascia, showcase, doorFrame, doorL, doorR, welcomeMat, this.retailAlertBar);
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
  },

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
  },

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
  },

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
  },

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
  },

};
