import * as THREE from '../vendor/three.module.min.js';

// Pooled additive particles. Particles can "drift" with the world so they
// stream past the player like everything else.
export class Particles {
  constructor(scene, count, size, texture) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.base = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.drift = new Float32Array(count);
    this.grav = new Float32Array(count);
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -9999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size, map: texture, vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.cursor = 0;
    this.tmpColor = new THREE.Color();
  }

  emit(x, y, z, vx, vy, vz, color, life, drift = 1, grav = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    const o = i * 3;
    this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z;
    this.vel[o] = vx; this.vel[o + 1] = vy; this.vel[o + 2] = vz;
    const c = typeof color === 'number' ? this.tmpColor.set(color) : color;
    this.base[o] = c.r; this.base[o + 1] = c.g; this.base[o + 2] = c.b;
    this.life[i] = this.maxLife[i] = life;
    this.drift[i] = drift;
    this.grav[i] = grav;
  }

  burst(x, y, z, color, n, speed = 8, life = 0.8, drift = 1) {
    for (let k = 0; k < n; k++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const s = speed * (0.4 + Math.random() * 0.6);
      this.emit(x, y, z, r * Math.cos(a) * s, u * s, r * Math.sin(a) * s, color, life * (0.6 + Math.random() * 0.6), drift, -6);
    }
  }

  clear() {
    for (let i = 0; i < this.count; i++) {
      this.life[i] = 0;
      this.pos[i * 3 + 1] = -9999;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  update(dt, worldSpeed) {
    const { pos, vel, col, base, life, maxLife } = this;
    for (let i = 0; i < this.count; i++) {
      if (life[i] <= 0) continue;
      const o = i * 3;
      life[i] -= dt;
      if (life[i] <= 0) {
        pos[o + 1] = -9999;
        col[o] = col[o + 1] = col[o + 2] = 0;
        continue;
      }
      vel[o + 1] += this.grav[i] * dt;
      pos[o] += vel[o] * dt;
      pos[o + 1] += vel[o + 1] * dt;
      pos[o + 2] += (vel[o + 2] + worldSpeed * this.drift[i]) * dt;
      const k = life[i] / maxLife[i];
      col[o] = base[o] * k; col[o + 1] = base[o + 1] * k; col[o + 2] = base[o + 2] * k;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

// Pooled expanding rings (coin pickups, power-ups, shield hits). Rings face the
// camera and drift with the world like the particles.
export class Rings {
  constructor(scene, count = 16) {
    this.items = [];
    const geo = new THREE.RingGeometry(0.82, 1, 40);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.items.push({ mesh, life: 0, max: 1, size: 1, grow: 1, drift: 1 });
    }
    this.cursor = 0;
  }

  spawn(x, y, z, color, size = 0.6, grow = 2.2, life = 0.35, drift = 1) {
    const r = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    r.mesh.position.set(x, y, z);
    r.mesh.material.color.set(color);
    r.mesh.visible = true;
    r.life = r.max = life;
    r.size = size;
    r.grow = grow;
    r.drift = drift;
  }

  clear() {
    for (const r of this.items) {
      r.life = 0;
      r.mesh.visible = false;
    }
  }

  update(dt, worldSpeed, camera) {
    for (const r of this.items) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const k = 1 - r.life / r.max; // 0 -> 1
      const ease = 1 - (1 - k) * (1 - k);
      r.mesh.scale.setScalar(r.size * (1 + (r.grow - 1) * ease));
      r.mesh.material.opacity = (1 - k) * 0.9;
      r.mesh.position.z += worldSpeed * r.drift * dt;
      r.mesh.quaternion.copy(camera.quaternion);
    }
  }
}
