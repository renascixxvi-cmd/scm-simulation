// 3D 재질, 절차적 텍스처, 조명 및 공통 메쉬 헬퍼
const THREE = globalThis.THREE;

export const materialMethods = {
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
  },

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
  },

  initLights() {
          this.hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.85);
          this.scene.add(this.hemiLight);

          // Warm daylight key light for crisp architectural shadows
          this.dirLight = new THREE.DirectionalLight(0xfffbeb, 1.02);
          this.dirLight.position.set(28, 48, 26);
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

          // Cool sky rim/fill light from opposite side for rich 3D depth
          this.fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.36);
          this.fillLight.position.set(-30, 26, -24);
          this.scene.add(this.fillLight);
  },

  addEdges(mesh, opacity = 0.26) {
          const edges = new THREE.EdgesGeometry(mesh.geometry);
          const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x475569, transparent: true, opacity }));
          mesh.add(line);
  },

  addContactShadow(parent, w, d, x, y, z, opacity = 0.38) {
          const geo = new THREE.PlaneGeometry(w, d);
          geo.rotateX(-Math.PI / 2);
          const mat = new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: opacity * 0.28, depthWrite: false });
          const m = new THREE.Mesh(geo, mat);
          m.position.set(x, y, z);
          parent.add(m);
  },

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
  },

};
