import * as THREE from '../vendor/three.module.min.js';
import { LANES, COLS, ROAM_X, ROAM_Y } from './config.js';
import { clamp, damp } from './utils.js';
import { ZipModel } from './zip.js';

const FRESNEL_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  varying float vH;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    vUv = uv;
    vH = normalize(position).y;
    gl_Position = projectionMatrix * mv;
  }
`;
// Fresnel bubble with a faint hexagon lattice and a ripple when it changes.
const FRESNEL_FRAG = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  uniform float time;
  uniform float pop;
  uniform float hex;
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  varying float vH;
  float hexEdge(vec2 p) {
    p.x *= 1.1547;
    p.y += mod(floor(p.x), 2.0) * 0.5;
    p = abs(fract(p) - 0.5);
    return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0);
  }
  void main() {
    float f = pow(1.0 - abs(dot(vN, vV)), 2.2);
    float bands = 0.5 + 0.5 * sin(vN.y * 18.0 + time * 5.0);
    float h = 1.0 - smoothstep(0.0, 0.08, hexEdge(vUv * vec2(28.0, 14.0)));
    float shimmer = 0.5 + 0.5 * sin(time * 3.0 + vUv.x * 30.0 + vUv.y * 12.0);
    float ripple = pop * (1.0 - smoothstep(0.0, 0.18, abs(vH - (1.0 - pop * 2.0))));
    float a = (f * 0.95 + 0.06 + bands * 0.04 + h * hex * (0.12 + f * 0.35) * shimmer + ripple * 0.8) * opacity;
    gl_FragColor = vec4(color * (f * 1.3 + 0.08 + h * hex * 0.6 + ripple * 1.5), a);
  }
`;

const MAGNET_FRAG = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  uniform float time;
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  varying float vH;
  void main() {
    float f = pow(1.0 - abs(dot(vN, vV)), 3.0);
    float waves = 0.5 + 0.5 * sin(vH * 20.0 - time * 8.0);
    float a = (f * 0.7 + waves * f * 0.5) * opacity;
    gl_FragColor = vec4(color * (0.6 + waves * 0.6), a);
  }
`;

// "Zip" — a little jetpack pilot in an orange flight suit.
export class Player {
  constructor(scene) {
    this.root = new THREE.Group();
    scene.add(this.root);
    // Body: the shared character model, posed flying forward.
    this.model = new ZipModel();
    this.body = this.model.group;
    this.root.add(this.body);

    // Shield bubble
    this.shieldUniforms = {
      color: { value: new THREE.Color(0x4fd8ff) },
      opacity: { value: 0 },
      time: { value: 0 },
      pop: { value: 0 },
      hex: { value: 1 },
    };
    this.shield = new THREE.Mesh(
      new THREE.SphereGeometry(1.25, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: this.shieldUniforms,
        vertexShader: FRESNEL_VERT,
        fragmentShader: FRESNEL_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.shield.scale.set(1, 1, 1.3);
    this.root.add(this.shield);
    // Second layer for a double shield: a golden geodesic cage around the bubble.
    this.shieldCage = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.42, 1),
      new THREE.MeshBasicMaterial({
        color: 0xffd23f, wireframe: true, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    this.shieldCage.scale.set(1, 1, 1.25);
    this.root.add(this.shieldCage);
    this.shieldBlue = new THREE.Color(0x4fd8ff);
    this.shieldGold = new THREE.Color(0xffc23a);
    this.shieldLevel = 0; // smoothed 0..2
    this.shieldPop = 0;

    // Magnet aura: two counter-rotating rings
    this.magnet = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff4d6d, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.035, 6, 48), ringMat);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.03, 6, 48), ringMat.clone());
    r2.material.color.set(0xffffff);
    this.magnet.add(r1, r2);
    this.magnetRings = [r1, r2];
    // Pulsing field around the rings
    this.magnetU = { color: { value: new THREE.Color(0xff4d6d) }, opacity: { value: 0.3 }, time: { value: 0 } };
    this.magnetField = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 24, 16),
      new THREE.ShaderMaterial({
        uniforms: this.magnetU, vertexShader: FRESNEL_VERT, fragmentShader: MAGNET_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    this.magnet.add(this.magnetField);
    this.root.add(this.magnet);

    this.tmp = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.tx = COLS[1]; // where the player is steering to (free, not locked to cells)
    this.ty = LANES[1];
    this.y = LANES[1];
    this.x = COLS[1];
    this.vy = 0;
    this.vx = 0;
    this.root.position.set(this.x, this.y, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.visible = true;
    this.shield.visible = false;
    this.magnet.visible = false;
    this.shieldUniforms.opacity.value = 0;
    this.shieldCage.material.opacity = 0;
    this.shieldCage.visible = false;
    this.shieldLevel = 0;
    this.shieldPop = 0;
    this.lastShields = 0;
  }

  // dx: -1 left / +1 right, dy: -1 up / +1 down. Returns true if anything changed.
  // A flick: glide to the next cell centre in that direction, measured from
  // (fromX, fromY) — normally where the target was when the gesture started.
  move(dx, dy, fromX = this.tx, fromY = this.ty) {
    const next = (centres, from, dir) => {
      if (!dir) return from;
      const ahead = centres.filter((c) => (dir > 0 ? c > from + 0.15 : c < from - 0.15));
      if (!ahead.length) return dir > 0 ? Math.max(...centres) : Math.min(...centres);
      return dir > 0 ? Math.min(...ahead) : Math.max(...ahead);
    };
    // Rows are listed top to bottom, so "down" (+1) means a lower y.
    const nx = clamp(next(COLS, fromX, dx), -ROAM_X, ROAM_X);
    const ny = clamp(next(LANES, fromY, -dy), -ROAM_Y, ROAM_Y);
    const moved = Math.abs(nx - this.tx) > 0.01 || Math.abs(ny - this.ty) > 0.01;
    this.tx = nx;
    this.ty = ny;
    return moved;
  }

  // A drag or held key: steer freely by a small amount, in world units.
  nudge(ddx, ddy) {
    this.tx = clamp(this.tx + ddx, -ROAM_X, ROAM_X);
    this.ty = clamp(this.ty + ddy, -ROAM_Y, ROAM_Y);
  }

  get targetY() {
    return this.ty;
  }

  get targetX() {
    return this.tx;
  }

  // Nearest grid cell (row 0 = top, col 0 = left) to where the player is heading.
  get lane() {
    return LANES.reduce((b, y, i) => (Math.abs(y - this.ty) < Math.abs(LANES[b] - this.ty) ? i : b), 0);
  }

  get col() {
    return COLS.reduce((b, x, i) => (Math.abs(x - this.tx) < Math.abs(COLS[b] - this.tx) ? i : b), 0);
  }

  // Critically damped spring: eases in and out with no overshoot, and keeps
  // momentum when the target changes mid-move, so direction changes are fluid.
  spring(dt) {
    const w = 17;
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.vx += (w * w * (this.targetX - this.x) - 2 * w * this.vx) * h;
      this.vy += (w * w * (this.targetY - this.y) - 2 * w * this.vy) * h;
      this.x += this.vx * h;
      this.y += this.vy * h;
    }
  }

  update(dt, t, o) {
    this.spring(dt);

    const bob = Math.sin(t * 5.2) * 0.07;
    this.root.position.set(this.x + Math.sin(t * 1.7) * 0.03, this.y + bob, 0);

    // Pitch with vertical velocity, bank and yaw into sideways moves.
    const tilt = clamp(this.vy * 0.045, -0.45, 0.45);
    this.body.rotation.x = damp(this.body.rotation.x, -1.22 + tilt, 10, dt);
    this.body.rotation.z = Math.sin(t * 2.1) * 0.07;
    this.body.rotation.y = Math.sin(t * 1.3) * 0.05;
    const bank = clamp(-this.vx * 0.07, -0.6, 0.6);
    this.root.rotation.z = damp(this.root.rotation.z, bank, 12, dt);
    const slope = o.slope || { x: 0, y: 0 };
    this.root.rotation.y = damp(this.root.rotation.y, clamp(-this.vx * 0.025, -0.25, 0.25) - Math.atan(slope.x), 12, dt);
    this.root.rotation.x = damp(this.root.rotation.x, Math.atan(slope.y), 6, dt);

    this.model.animate(dt, t, { speed: o.speed, vx: this.vx, vy: this.vy, boost: o.boost });

    // Shield bubble: blue with one charge, gold with a golden cage with two.
    const shields = o.shields || 0;
    if (shields !== this.lastShields) {
      this.shieldPop = 1;
      this.lastShields = shields;
    }
    this.shieldPop = Math.max(0, this.shieldPop - dt * 3);
    this.shieldLevel = damp(this.shieldLevel, shields, 8, dt);
    this.shieldUniforms.time.value = t;
    this.shieldUniforms.pop.value = this.shieldPop;
    const so = this.shieldUniforms.opacity;
    so.value = damp(so.value, shields > 0 ? 1 : 0, 10, dt);
    this.shield.visible = so.value > 0.02;
    const gold = clamp(this.shieldLevel - 1, 0, 1);
    this.shieldUniforms.color.value.copy(this.shieldBlue).lerp(this.shieldGold, gold);
    const pop = 1 + Math.sin(this.shieldPop * Math.PI) * 0.18;
    this.shield.scale.set(pop, pop, 1.3 * pop);
    const cage = this.shieldCage;
    cage.material.opacity = gold * (0.4 + Math.sin(t * 6) * 0.1);
    cage.visible = cage.material.opacity > 0.02;
    cage.rotation.set(t * 0.6, t * 0.9, 0);
    cage.scale.set(pop, pop, 1.25 * pop);

    // Magnet aura
    this.magnet.visible = o.magnet;
    if (o.magnet) {
      this.magnetRings[0].rotation.set(t * 2.2, t * 1.4, 0);
      this.magnetRings[1].rotation.set(-t * 1.6, 0, t * 2.4);
      const p = 1 + Math.sin(t * 8) * 0.05;
      this.magnet.scale.setScalar(p);
      this.magnetU.time.value = t;
      this.magnetField.scale.setScalar(1 + Math.sin(t * 4) * 0.06);
    }

    // Flicker while temporarily invulnerable.
    this.root.visible = o.dead ? false : !(o.grace && Math.sin(t * 45) > 0.3);
  }

  thrusterWorld(i, out) {
    return this.model.thrusterWorld(i, out);
  }

  setSkin(skin) {
    this.model.applySkin(skin);
  }

  get skin() {
    return this.model.skin;
  }
}
