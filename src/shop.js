import * as THREE from '../vendor/three.module.min.js';
import { canvasTexture, clamp, damp, storage } from './utils.js';
import { SKINS, skinById } from './skins.js';
import { ZipModel } from './zip.js';

const $ = (id) => document.getElementById(id);
const OWNED_KEY = 'skyrush.skins';
const EQUIP_KEY = 'skyrush.skin';

// Owned / equipped skins, saved between sessions. Coins live in the game's bank.
export class SkinStore {
  constructor() {
    const owned = storage.get(OWNED_KEY, ['classic']);
    this.owned = new Set((Array.isArray(owned) ? owned : []).filter((id) => SKINS.some((s) => s.id === id)));
    this.owned.add('classic');
    const eq = storage.get(EQUIP_KEY, 'classic');
    this.equipped = this.owned.has(eq) ? eq : 'classic';
  }

  has(id) {
    return this.owned.has(id);
  }

  unlock(id) {
    this.owned.add(id);
    storage.set(OWNED_KEY, [...this.owned]);
  }

  equip(id) {
    if (!this.owned.has(id)) return false;
    this.equipped = id;
    storage.set(EQUIP_KEY, id);
    return true;
  }
}

// The model faces -z; turn it so the camera sees its front three-quarter view.
const FRONT = Math.PI + 0.55;
const easeOutBack = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2;

// The Character Shop: a 3D turntable preview plus Buy / Equip controls.
export class Shop {
  constructor(game) {
    this.game = game;
    this.store = new SkinStore();
    this.selected = this.store.equipped;
    this.open = false;

    // --- 3D preview scene ---
    const scene = (this.scene = new THREE.Scene());
    this.bg = canvasTexture(4, 256, (g, w, h) => {
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#2b1a78');
      grd.addColorStop(0.55, '#16104a');
      grd.addColorStop(1, '#0a0724');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    });
    scene.background = this.bg;
    this.camera = new THREE.PerspectiveCamera(34, 9 / 16, 0.1, 50);

    scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x2a1a50, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(2.5, 4, 4);
    scene.add(key);
    this.rim = new THREE.DirectionalLight(0x6ff7ff, 2.0);
    this.rim.position.set(-3, 2, -4);
    scene.add(this.rim);
    const fill = new THREE.PointLight(0xff3fa4, 6, 8);
    fill.position.set(2.5, -0.5, -1.5);
    scene.add(fill);

    // Pedestal with a glowing ring
    const ped = new THREE.Group();
    ped.position.y = -1.25;
    scene.add(ped);
    ped.add(new THREE.Mesh(
      new THREE.CylinderGeometry(1.0, 1.15, 0.22, 48),
      new THREE.MeshStandardMaterial({ color: 0x2a2f5a, metalness: 0.7, roughness: 0.3 }),
    ));
    const top = new THREE.Mesh(
      new THREE.CylinderGeometry(0.92, 0.92, 0.02, 48),
      new THREE.MeshStandardMaterial({ color: 0x3a3f7a, metalness: 0.5, roughness: 0.25 }),
    );
    top.position.y = 0.115;
    ped.add(top);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0x49f2ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.025, 8, 64), this.ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.1;
    ped.add(ring);
    // Soft light pool under the character
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(0.85, 40),
      new THREE.MeshBasicMaterial({ map: game.glowTex, color: 0x49f2ff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.13;
    ped.add(pool);
    this.pool = pool;
    // Flash ring used for selection / purchase transitions
    this.flash = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.04, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.flash.rotation.x = Math.PI / 2;
    this.flash.position.y = 0.12;
    ped.add(this.flash);
    this.flashT = 1;

    // Background sparkles
    const n = 60;
    const sp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      sp[i * 3] = (Math.random() - 0.5) * 9;
      sp[i * 3 + 1] = (Math.random() - 0.3) * 8;
      sp[i * 3 + 2] = -3 - Math.random() * 6;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.sparkles = new THREE.Points(sg, new THREE.PointsMaterial({
      size: 0.09, map: game.glowTex, color: 0xb8a8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    scene.add(this.sparkles);

    // The model on the turntable
    this.turn = new THREE.Group();
    scene.add(this.turn);
    this.model = new ZipModel();
    this.model.group.rotation.x = -0.22; // leaning into a flying pose
    this.model.group.position.y = 0.05;
    this.turn.add(this.model.group);
    this.yaw = FRONT;
    this.yawVel = 0;
    this.dragging = false;
    this.idleFor = 0;
    this.swap = null;
    this.t = 0;

    this.buildUi();
  }

  // ---------- UI ----------
  buildUi() {
    const list = $('shopList');
    this.cards = {};
    for (const skin of SKINS) {
      const card = document.createElement('button');
      card.className = 'skin-card';
      card.style.setProperty('--c1', skin.card[0]);
      card.style.setProperty('--c2', skin.card[1]);
      card.innerHTML = `<span class="thumb"><img alt="" /></span><span class="nm">${skin.name}</span><span class="pr"></span>`;
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        this.game.sfx.click();
        this.select(skin.id);
      });
      list.appendChild(card);
      this.cards[skin.id] = { el: card, img: card.querySelector('img'), pr: card.querySelector('.pr') };
    }
    const tap = (id, fn) => $(id).addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.sfx.unlock();
      fn();
    });
    tap('shopBack', () => {
      this.game.sfx.click();
      this.game.closeShop();
    });
    tap('shopPrev', () => this.step(-1));
    tap('shopNext', () => this.step(1));
    tap('shopAction', () => this.action());

    // Drag to rotate the preview
    const view = $('shopView');
    view.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastT = performance.now();
      view.setPointerCapture && view.setPointerCapture(e.pointerId);
    });
    view.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const now = performance.now();
      const dx = e.clientX - this.lastX;
      const d = dx * 0.012;
      this.yaw += d;
      this.yawVel = d / Math.max(0.008, (now - this.lastT) / 1000);
      this.lastX = e.clientX;
      this.lastT = now;
      this.idleFor = 0;
      $('shopHint').classList.add('gone');
    });
    const up = () => {
      this.dragging = false;
    };
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', up);
  }

  step(dir) {
    const i = SKINS.findIndex((s) => s.id === this.selected);
    const next = SKINS[(i + dir + SKINS.length) % SKINS.length];
    this.game.sfx.click();
    this.select(next.id);
  }

  select(id) {
    if (id === this.selected && !this.swap) return;
    this.selected = id;
    // Shrink and spin out, change skin, then pop back in.
    this.swap = { t: 0, id, applied: false };
    this.refresh();
  }

  action() {
    const skin = skinById(this.selected);
    const st = this.store;
    const game = this.game;
    if (st.equipped === skin.id) return;
    if (st.has(skin.id)) {
      st.equip(skin.id);
      game.sfx.equip();
      this.celebrate(skin, 'Equipped!');
    } else if (game.bank >= skin.price) {
      game.spend(skin.price);
      st.unlock(skin.id);
      st.equip(skin.id);
      game.sfx.buy();
      this.celebrate(skin, 'Unlocked!');
    } else {
      game.sfx.denied();
      const btn = $('shopAction');
      btn.classList.remove('shake');
      void btn.offsetWidth;
      btn.classList.add('shake');
      return;
    }
    game.player.setSkin(skinById(st.equipped));
    this.refresh();
  }

  celebrate(skin, text) {
    this.flashT = 0;
    this.flash.material.color.set(skin.glowA);
    this.pop = 1;
    const el = $('shopToast');
    el.textContent = text;
    el.className = '';
    void el.offsetWidth;
    el.className = 'show';
  }

  refresh() {
    const game = this.game;
    const st = this.store;
    const skin = skinById(this.selected);
    $('shopCoins').textContent = game.bank.toLocaleString();
    $('shopName').textContent = skin.name;
    $('shopBlurb').textContent = skin.blurb;
    const tier = $('shopTier');
    tier.textContent = skin.price === 0 ? 'Free' : skin.price >= 3500 ? 'Legendary' : skin.price >= 2000 ? 'Epic' : skin.price >= 1000 ? 'Rare' : 'Special';
    tier.className = `tier t-${tier.textContent.toLowerCase()}`;

    const btn = $('shopAction');
    btn.classList.remove('equipped', 'locked', 'buy');
    if (st.equipped === skin.id) {
      btn.innerHTML = 'Equipped ✓';
      btn.classList.add('equipped');
    } else if (st.has(skin.id)) {
      btn.innerHTML = 'Equip';
    } else if (game.bank >= skin.price) {
      btn.innerHTML = `Buy <i class="coin-icon"></i> ${skin.price.toLocaleString()}`;
      btn.classList.add('buy');
    } else {
      btn.innerHTML = `<i class="coin-icon"></i> ${skin.price.toLocaleString()} <small>Need ${(skin.price - game.bank).toLocaleString()} more</small>`;
      btn.classList.add('locked');
    }

    for (const s of SKINS) {
      const c = this.cards[s.id];
      c.el.classList.toggle('sel', s.id === this.selected);
      c.el.classList.toggle('owned', st.has(s.id));
      c.el.classList.toggle('eq', st.equipped === s.id);
      c.el.classList.toggle('poor', !st.has(s.id) && game.bank < s.price);
      c.pr.innerHTML = st.equipped === s.id ? 'Equipped'
        : st.has(s.id) ? 'Owned'
          : `<i class="coin-icon"></i>${s.price.toLocaleString()}`;
    }
  }

  // ---------- open / close ----------
  show() {
    this.open = true;
    this.selected = this.store.equipped;
    this.model.applySkin(skinById(this.selected));
    this.swap = null;
    this.yaw = FRONT;
    this.scene.environment = this.game.scene.environment;
    this.scene.environmentIntensity = 0.7;
    if (!this.thumbsDone) this.needThumbs = true;
    $('shopHint').classList.remove('gone');
    this.refresh();
  }

  hide() {
    this.open = false;
  }

  // Frame the character inside the preview area (between header and panel).
  layout(w, h) {
    this.w = w;
    this.h = h;
    const cam = this.camera;
    cam.aspect = w / h;
    const stage = $('stage').getBoundingClientRect();
    const r = $('shopView').getBoundingClientRect();
    let cy = h * 0.3;
    let rh = h * 0.4;
    if (r.height > 0) {
      cy = r.top - stage.top + r.height * 0.46;
      rh = r.height;
    }
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const dH = (2.9 * h) / (0.84 * rh * 2 * tan); // fit model + pedestal height
    const dW = 1.9 / (0.78 * 2 * tan * cam.aspect); // fit wingspan in the width
    const D = Math.max(dH, dW);
    cam.position.set(0, 0.55, D);
    cam.lookAt(0, -0.3, 0);
    cam.setViewOffset(w, h, 0, h / 2 - cy, w, h);
    cam.updateProjectionMatrix();
  }

  // Render a small picture of every skin for the cards (once per session).
  renderThumbs(renderer) {
    this.needThumbs = false;
    this.thumbsDone = true;
    const canvas = renderer.domElement;
    const size = Math.min(canvas.width, canvas.height);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
    cam.position.set(0, 0.25, 5.2);
    cam.lookAt(0, 0, 0);
    const out = document.createElement('canvas');
    out.width = out.height = 160;
    const g = out.getContext('2d');
    const bg = this.scene.background;
    const vis = [this.sparkles.visible];
    this.scene.background = null;
    this.sparkles.visible = false;
    const pedVisible = this.flash.parent.visible;
    this.flash.parent.visible = false;
    const prevYaw = this.turn.rotation.y;
    this.turn.rotation.y = FRONT;
    renderer.setClearColor(0x000000, 0);
    const vp = new THREE.Vector4();
    renderer.getViewport(vp);
    const pr = renderer.getPixelRatio();
    for (const skin of SKINS) {
      this.model.applySkin(skin);
      this.model.animate(0, 1.2, { idle: true, speed: 12 });
      renderer.setViewport(0, 0, size / pr, size / pr);
      renderer.clear();
      renderer.render(this.scene, cam);
      g.clearRect(0, 0, 160, 160);
      g.drawImage(canvas, 0, canvas.height - size, size, size, 0, 0, 160, 160);
      try {
        this.cards[skin.id].img.src = out.toDataURL('image/png');
      } catch {
        /* tainted or unsupported: the card keeps its colour swatch */
      }
    }
    renderer.setViewport(vp);
    this.scene.background = bg;
    this.sparkles.visible = vis[0];
    this.flash.parent.visible = pedVisible;
    this.turn.rotation.y = prevYaw;
    this.model.applySkin(skinById(this.selected));
  }

  update(dt, renderer) {
    if (this.needThumbs) this.renderThumbs(renderer);
    this.t += dt;
    const t = this.t;
    // Turntable: inertia after a drag, then slow auto-rotation.
    if (!this.dragging) {
      this.idleFor += dt;
      this.yaw += this.yawVel * dt;
      this.yawVel = damp(this.yawVel, this.idleFor > 1.5 ? 0.5 : 0, 3, dt);
    }
    let scale = 1;
    let spin = 0;
    if (this.swap) {
      const s = this.swap;
      s.t += dt / 0.5;
      if (s.t >= 0.5 && !s.applied) {
        s.applied = true;
        const skin = skinById(s.id);
        this.model.applySkin(skin);
        this.flashT = 0;
        this.flash.material.color.set(skin.glowA);
      }
      if (s.t < 0.5) {
        const k = s.t / 0.5;
        scale = 1 - k * k * 0.85;
        spin = k * k * 3;
      } else {
        const k = clamp((s.t - 0.5) / 0.5, 0, 1);
        scale = 0.15 + 0.85 * easeOutBack(k);
        spin = (1 - k) * (1 - k) * -3;
      }
      if (s.t >= 1) this.swap = null;
    }
    this.pop = Math.max(0, (this.pop || 0) - dt * 2);
    scale *= 1 + Math.sin(this.pop * Math.PI) * 0.12;
    this.turn.rotation.y = this.yaw + spin;
    this.turn.scale.setScalar(scale);
    this.turn.position.y = Math.sin(t * 1.6) * 0.06;
    this.model.animate(dt, t, { idle: true, speed: 12, vx: Math.sin(t * 0.9) * 2, vy: Math.sin(t * 0.7) * 3 });

    const skin = skinById(this.swap && !this.swap.applied ? this.selected : this.model.skin.id);
    this.ringMat.color.lerp(new THREE.Color(skin.glowA), 1 - Math.exp(-dt * 6));
    this.pool.material.color.copy(this.ringMat.color);
    this.rim.color.copy(this.ringMat.color).lerp(new THREE.Color(0xffffff), 0.3);
    this.flashT = Math.min(1, this.flashT + dt * 1.6);
    this.flash.scale.setScalar(1 + this.flashT * 1.4);
    this.flash.material.opacity = (1 - this.flashT) * 0.9;
    this.sparkles.rotation.y = Math.sin(t * 0.1) * 0.2;
  }
}
