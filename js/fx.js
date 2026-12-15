/**
 * @fileoverview Effects: tyre marks, particles, post-processing (bloom, AO,
 * tilt-shift, grade) and speed lines.
 */
(function(root) {
'use strict';
const AX = root.AX;
const THREE = root.THREE;
const {clamp} = AX;

// ---------------------------------------- Tyre marks (ring buffer of quads).
// A full ring gives way out of sight (free()): from the oldest quad on, the
// first that lies BEHIND m or more behind the camera (view(), each frame)
// takes the new one, else one out of the picture, never one in it. Not
// simply the oldest: with a buffer of about a lap, that one lay where the
// rider is again, and the lines went just as he came back to them. Those
// passed over stay till the ring comes round again.
// tools/circuit/skid_evict.check.js
//
// On the wet road six bikes lay 10 000 - 11 000 quads a lap on the Waldring
// (keyboard style), so the buffer holds 48 000: a wet race of three laps and
// more, nine laps dry and hard (tools/circuit/skid_laps.check.js).
//
// The ring is drawn in blocks of CHUNK quads, a mesh each, and only blocks
// with quads in them are drawn. What was laid since the last flush goes to
// the GPU as its whole block (3000 quads, 190 KB), not the whole ring every
// frame. Never updateRange: a part of a buffer the GPU is still drawing
// from made ANGLE on Metal wait for it (19 -> 90 ms GPU a frame, measured),
// while a whole buffer is simply replaced.
const CHUNK = 3000;
const BEHIND = 10;
/**
 * Tyre marks: a ring buffer of quads, one channel per wheel.
 *
 * opts.hair: N gives a second buffer of N quads (this.hair) for the
 * hair-thin lines of knee sliders, elbows and boots. A line of a centimetre
 * is under a pixel a few metres off, and a quad under a pixel is drawn in
 * broken dots; so a hair line is never drawn narrower than about 1.5 pixels:
 * wider by as much as it has to be and fainter by as much, the same ink
 * either way. It fades out between 25 and 45 m (opts.thin marks the buffer
 * that does this).
 */
class SkidMarks {
  /**
   * @param {!THREE.Scene} scene The scene to draw in.
   * @param {number=} maxQuads Quads in the ring (default 48 000), rounded up
   *     to whole blocks.
   * @param {!Object=} opts Options: hair (quads of a second buffer for hair
   *     lines), thin (this is such a buffer), far ([m] a line is not seen
   *     beyond, default 400).
   */
  constructor(scene, maxQuads, opts) {
    opts = opts || {};
    const thin = this.thin = !!opts.thin;
    // A whole number of blocks.
    const C = Math.min(CHUNK, maxQuads || 48000);
    const NB = Math.ceil((maxQuads || 48000) / C);
    const Q = this.Q = NB * C;
    // used: quads in use (drawn), from 0 up; last: the quad written last.
    this.cur = 0;
    this.ch = {};
    this.used = 0;
    this.C = C;
    this.last = -1;
    // The camera (view()): where, which way (level). mode: what free() looks
    // for (0 behind, 1 out of the picture, 2 nothing: the oldest). far: [m]
    // a line is not seen beyond.
    this.vx = 0;
    this.vz = 0;
    this.fx = 0;
    this.fz = 0;
    this.tanH = 1;
    this.vOn = false;
    this.mode = 0;
    this.far = opts.far || 400;
    // side: each corner's offset from the line's middle.
    this.pos = new Float32Array(Q * 12);
    this.alpha = new Float32Array(Q * 4);
    if (thin) this.side = new Float32Array(Q * 12);
    // The same in every block: one copy, shared.
    const uv = new Float32Array(C * 8);
    const idx = new Uint16Array(C * 6);
    for (let q = 0; q < C; q++) {
      uv.set([0, 0, 1, 0, 0, 1, 1, 1], q * 8);
      const v = q * 4;
      idx.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], q * 6);
    }
    const uvA = new THREE.BufferAttribute(uv, 2);
    const idxA = new THREE.BufferAttribute(idx, 1);
    const tex = AX.worldTex.canvasTex(32, 4, (c, W, H) => {
      const gr = c.createLinearGradient(0, 0, W, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(0.22, 'rgba(255,255,255,1)');
      gr.addColorStop(0.78, 'rgba(255,255,255,1)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = gr;
      c.fillRect(0, 0, W, H);
    });
    // uH: the height of what is drawn into [px].
    const mat = AX.decalMaterial(tex, new THREE.Color(0x060607), -3);
    const uH = {value: 1080};
    if (thin) {
      const base = mat.onBeforeCompile;
      mat.onBeforeCompile = (sh) => {
        base(sh);
        sh.uniforms.uH = uH;
        sh.vertexShader =
            sh.vertexShader
                .replace(
                    '#include <common>',
                    '#include <common>\nattribute vec3 aSide; uniform float uH;')
                .replace(
                    'vDecalA = aAlpha;',
                    'vDecalA = aAlpha; { vec3 mid = transformed - aSide; float dz = max(0.05, -(modelViewMatrix * vec4(mid, 1.0)).z); float px = 2.0 * dz / (projectionMatrix[1][1] * uH);' +
                        ' float w = max(1.0, 0.75 * px / max(1e-4, length(aSide))); transformed = mid + aSide * w; vDecalA *= (1.0 - smoothstep(25.0, 45.0, dz)) / w; }');
      };
      mat.customProgramCacheKey = () => 'apex-decal-hair';
    }
    const hairH = thin ? (r) => {
      const sz = r.getDrawingBufferSize ? r.getDrawingBufferSize(_sz) : null;
      const h = sz ? sz.y : r.domElement.height;
      const tg = r.getRenderTarget && r.getRenderTarget();
      uH.value = tg && tg.height ? tg.height : h || 1080;
    } : null;
    this.mesh = new THREE.Group();
    this.mesh.renderOrder = 2;
    this.blocks = [];
    this.dirtyB = new Uint8Array(NB);
    for (let k = 0; k < NB; k++) {
      const g = new THREE.BufferGeometry();
      const v0 = k * C;
      g.setAttribute(
          'position',
          new THREE.BufferAttribute(
              this.pos.subarray(v0 * 12, (v0 + C) * 12), 3));
      g.setAttribute(
          'aAlpha',
          new THREE.BufferAttribute(
              this.alpha.subarray(v0 * 4, (v0 + C) * 4), 1));
      if (thin) {
        g.setAttribute(
            'aSide',
            new THREE.BufferAttribute(
                this.side.subarray(v0 * 12, (v0 + C) * 12), 3));
      }
      g.setAttribute('uv', uvA);
      g.setIndex(idxA);
      const m = new THREE.Mesh(g, mat);
      m.frustumCulled = false;
      m.renderOrder = 2;
      m.visible = false;
      if (hairH) m.onBeforeRender = hairH;
      this.mesh.add(m);
      this.blocks.push(m);
    }
    scene.add(this.mesh);
    this.hair = opts.hair ?
        new SkidMarks(scene, opts.hair, {thin: true, far: 50}) :
        null;
    this.dirty = false;
  }
  /**
   * Lays the next piece of a wheel's line. Call every frame; a = 0 lifts the
   * "pen".
   * @param {number} id Channel, one per wheel.
   * @param {number} x Contact point x [m].
   * @param {number} z Contact point z [m].
   * @param {number} width Line width [m].
   * @param {number} a Opacity 0..1; 0.02 or less lifts the pen.
   * @param {number=} y Height of the mark [m] (default 0.031).
   */
  mark(id, x, z, width, a, y) {
    let c = this.ch[id];
    if (!c) {
      c = this.ch[id] =
          {on: false, x: 0, z: 0, lx: 0, lz: 0, rx: 0, rz: 0, a: 0};
    }
    if (a <= 0.02) {
      c.on = false;
      return;
    }
    if (!c.on) {
      c.on = true;
      c.x = x;
      c.z = z;
      c.has = false;
      c.a = a;
      c.y = null;
      return;
    }
    const dx = x - c.x;
    const dz = z - c.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.22) return;
    if (d > 6) {
      c.x = x;
      c.z = z;
      c.has = false;
      return;
    }
    const nx = -dz / d * width * 0.5;
    const nz = dx / d * width * 0.5;
    const yy = y || 0.031;
    const py = c.y != null ? c.y : yy;
    const lx = x + nx;
    const lz = z + nz;
    const rx = x - nx;
    const rz = z - nz;
    if (c.has) {
      const q = this.used >= this.Q ? this.free() : this.cur;
      this.cur = (q + 1) % this.Q;
      this.last = q;
      const p = this.pos;
      const o = q * 12;
      if (q >= this.used) this.used = q + 1;
      this.dirtyB[(q / this.C) | 0] = 1;
      p[o] = c.lx;
      p[o + 1] = py;
      p[o + 2] = c.lz;
      p[o + 3] = c.rx;
      p[o + 4] = py;
      p[o + 5] = c.rz;
      p[o + 6] = lx;
      p[o + 7] = yy;
      p[o + 8] = lz;
      p[o + 9] = rx;
      p[o + 10] = yy;
      p[o + 11] = rz;
      const al = this.alpha;
      const k = q * 4;
      al[k] = c.a;
      al[k + 1] = c.a;
      al[k + 2] = a;
      al[k + 3] = a;
      this.dirty = true;
      if (this.thin) {
        const sd = this.side;
        sd[o] = c.nx;
        sd[o + 1] = 0;
        sd[o + 2] = c.nz;
        sd[o + 3] = -c.nx;
        sd[o + 4] = 0;
        sd[o + 5] = -c.nz;
        sd[o + 6] = nx;
        sd[o + 7] = 0;
        sd[o + 8] = nz;
        sd[o + 9] = -nx;
        sd[o + 10] = 0;
        sd[o + 11] = -nz;
      }
    }
    c.lx = lx;
    c.lz = lz;
    c.rx = rx;
    c.rz = rz;
    c.x = x;
    c.z = z;
    c.a = a;
    c.y = yy;
    c.nx = nx;
    c.nz = nz;
    c.has = true;
  }
  /**
   * Takes the camera, once a frame: a full ring gives way out of its sight
   * (see free()).
   * @param {!THREE.PerspectiveCamera} cam The camera that draws the marks.
   */
  view(cam) {
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    const fx = -e[8];
    const fz = -e[10];
    const l = Math.hypot(fx, fz);
    this.vOn = l > 0.2;
    if (this.vOn) {
      this.fx = fx / l;
      this.fz = fz / l;
    }
    this.vx = cam.position.x;
    this.vz = cam.position.z;
    this.mode = 0;
    // Half the picture's width as a slope off straight ahead, 15 degrees
    // wider (the camera swings) and never quite a half-plane.
    this.tanH = Math.tan(Math.min(
        1.45,
        Math.atan(
            Math.tan((cam.fov || 60) * Math.PI / 360) * (cam.aspect || 1.78)) +
            0.26));
    if (this.hair) this.hair.view(cam);
  }
  /**
   * The quad to write when the ring is full. From the oldest on: the first
   * one at least BEHIND m behind the camera; if none is, the first one out
   * of the picture (beside it, or farther than this.far: a line that thin is
   * under a pixel there, the knee lines fade out by 45 m); only if none is
   * either, the oldest. A quad counts by both its ends. Once a frame a search
   * may go round the whole ring (48 000 quads, about 0.1 ms); what it found
   * holds until the camera moves (mode).
   * @return {number} The quad's index.
   */
  free() {
    if (!this.vOn || this.mode === 2) return this.cur;
    const Q = this.Q;
    const p = this.pos;
    const vx = this.vx;
    const vz = this.vz;
    const fx = this.fx;
    const fz = this.fz;
    const tH = this.tanH;
    const F2 = this.far * this.far;
    const out = (x, z) => {
      const dx = x - vx;
      const dz = z - vz;
      const f = dx * fx + dz * fz;
      return f < -BEHIND || dx * dx + dz * dz > F2 ||
          Math.abs(dx * fz - dz * fx) > f * tH + 6;
    };
    let first = -1;
    for (let k = 0, q = this.cur; k < Q; k++, q = q + 1 === Q ? 0 : q + 1) {
      const o = q * 12;
      if (this.mode === 0) {
        if ((p[o] - vx) * fx + (p[o + 2] - vz) * fz < -BEHIND &&
            (p[o + 6] - vx) * fx + (p[o + 8] - vz) * fz < -BEHIND) {
          return q;
        }
        if (first < 0 && out(p[o], p[o + 2]) && out(p[o + 6], p[o + 8])) {
          first = q;
        }
      } else if (out(p[o], p[o + 2]) && out(p[o + 6], p[o + 8])) {
        return q;
      }
    }
    // Nothing behind: out of the picture from now on (till the camera moves).
    if (this.mode === 0 && first >= 0) {
      this.mode = 1;
      return first;
    }
    // Everything in sight: the oldest.
    this.mode = 2;
    return this.cur;
  }
  /**
   * Uploads the blocks laid in since the last flush, each whole; a block is
   * drawn as far as it is in use.
   */
  flush() {
    if (this.dirty) {
      for (let k = 0; k < this.blocks.length; k++) {
        const m = this.blocks[k];
        const n = Math.min(this.C, this.used - k * this.C);
        m.visible = n > 0;
        if (n > 0) m.geometry.setDrawRange(0, n * 6);
        if (!this.dirtyB[k]) continue;
        this.dirtyB[k] = 0;
        const A = m.geometry.attributes;
        A.position.needsUpdate = true;
        A.aAlpha.needsUpdate = true;
        if (this.thin) A.aSide.needsUpdate = true;
      }
      this.dirty = false;
    }
    if (this.hair) this.hair.flush();
  }
  /**
   * Removes all marks. The buffers are not cleared: nothing is drawn, and a
   * quad is written again before it is drawn again.
   */
  clear() {
    this.ch = {};
    this.cur = 0;
    this.used = 0;
    this.last = -1;
    this.dirtyB.fill(0);
    for (const m of this.blocks) {
      m.visible = false;
    }
    if (this.hair) this.hair.clear();
  }
}
// Scratch vector for the hair buffer's getDrawingBufferSize.
const _sz = new THREE.Vector2();

// ------------------------------------------------------------- Particles.
/** Point particles (smoke, sparks, spray) in a ring buffer; one draw call. */
class Particles {
  /**
   * @param {!THREE.Scene} scene The scene to draw in.
   * @param {number=} max Particles in the ring (default 1400).
   * @param {boolean=} additive Additive blending (sparks) instead of normal.
   * @param {!Object=} opts opts.crisp: hard-edged droplets (the spray off a
   *     wet road) instead of soft puffs. Below two pixels a droplet is drawn
   *     at two and fainter by as much (a one-pixel dot would twinkle as it
   *     crosses pixels), and close to the lens it fades out.
   */
  constructor(scene, max, additive, opts) {
    const N = this.N = max || 1400;
    this.cur = 0;
    const crisp = !!(opts && opts.crisp);
    this.p = new Float32Array(N * 3);
    this.c = new Float32Array(N * 4);
    this.s = new Float32Array(N);
    this.v = new Float32Array(N * 3);
    this.life = new Float32Array(N);
    this.max = new Float32Array(N);
    this.grow = new Float32Array(N);
    this.drag = new Float32Array(N);
    this.grav = new Float32Array(N);
    this.a0 = new Float32Array(N);
    this.fl = new Float32Array(N);
    this.floor = null;
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.c, 4));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.s, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {uScale: {value: 600}},
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: crisp ?
          'attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vC; void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); float s=aSize*uScale/max(0.1,-mv.z); vC.a*=clamp(s*0.5,0.0,1.0)*smoothstep(0.6,2.0,-mv.z); gl_PointSize=max(s,2.0); gl_Position=projectionMatrix*mv; }' :
          'attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vC; void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*uScale/max(0.1,-mv.z); gl_Position=projectionMatrix*mv; }',
      fragmentShader: crisp ?
          'varying vec4 vC; void main(){ float r=length(gl_PointCoord-0.5)*2.0; float a=1.0-smoothstep(0.62,1.0,r); if(a<=0.0) discard; gl_FragColor=vec4(vC.rgb*(1.1-0.2*r), vC.a*a); }' :
          'varying vec4 vC; void main(){ vec2 d=gl_PointCoord-0.5; float r=dot(d,d)*4.0; if(r>1.0) discard; float a=' +
              (additive ? '(1.0-r)' : 'smoothstep(1.0,0.25,r)') +
              '; gl_FragColor=vec4(vC.rgb, vC.a*a); }',
    });
    this.mesh = new THREE.Points(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    this.live = 0;
  }
  /**
   * Throws one particle; the oldest gives way when the ring is full.
   * @param {number} x Position x [m].
   * @param {number} y Position y [m].
   * @param {number} z Position z [m].
   * @param {number} vx Velocity x [m/s].
   * @param {number} vy Velocity y [m/s].
   * @param {number} vz Velocity z [m/s].
   * @param {number} life Lifetime [s].
   * @param {number} size Size [m].
   * @param {number} r Red, 0..1.
   * @param {number} g Green, 0..1.
   * @param {number} b Blue, 0..1.
   * @param {number} a Opacity, 0..1.
   * @param {?number=} grow Growth of the size [m/s] (default 1).
   * @param {?number=} drag Drag [1/s] (default 1.5).
   * @param {number=} grav Gravity [m/s^2] (default 0).
   */
  spawn(x, y, z, vx, vy, vz, life, size, r, g, b, a, grow, drag, grav) {
    const i = this.cur;
    this.cur = (this.cur + 1) % this.N;
    const o = i * 3;
    const k = i * 4;
    this.p[o] = x;
    this.p[o + 1] = y;
    this.p[o + 2] = z;
    this.v[o] = vx;
    this.v[o + 1] = vy;
    this.v[o + 2] = vz;
    this.life[i] = life;
    this.max[i] = life;
    this.s[i] = size;
    this.c[k] = r;
    this.c[k + 1] = g;
    this.c[k + 2] = b;
    this.c[k + 3] = a;
    this.a0[i] = a;
    this.grow[i] = grow == null ? 1 : grow;
    this.drag[i] = drag == null ? 1.5 : drag;
    this.grav[i] = grav || 0;
    // The ground it bounces on: set by whoever throws it (floor), else just
    // under where it starts.
    this.fl[i] = (this.floor != null ? this.floor : y - 0.2) + 0.03;
  }
  /**
   * Moves the particles on and fades them out, once a frame.
   * @param {number} dt Time step [s].
   * @param {number} scale Pixels per metre at 1 m from the camera (the
   *     drawing buffer's height / (2 tan(fov / 2))).
   */
  update(dt, scale) {
    this.mat.uniforms.uScale.value = scale;
    let live = 0;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const o = i * 3;
      if (this.life[i] <= 0) {
        this.c[i * 4 + 3] = 0;
        this.s[i] = 0;
        continue;
      }
      live++;
      const dr = Math.exp(-this.drag[i] * dt);
      this.v[o] *= dr;
      this.v[o + 2] *= dr;
      this.v[o + 1] = this.v[o + 1] * dr - this.grav[i] * dt;
      this.p[o] += this.v[o] * dt;
      this.p[o + 1] += this.v[o + 1] * dt;
      this.p[o + 2] += this.v[o + 2] * dt;
      if (this.p[o + 1] < this.fl[i]) {
        this.p[o + 1] = this.fl[i];
        this.v[o + 1] *= -0.35;
      }
      this.s[i] += this.grow[i] * dt;
      const f = this.life[i] / this.max[i];
      this.c[i * 4 + 3] = this.a0[i] * Math.min(1, f * 1.6);
    }
    this.live = live;
    const a = this.geo.attributes;
    a.position.needsUpdate = true;
    a.aColor.needsUpdate = true;
    a.aSize.needsUpdate = true;
  }
  /** Removes all particles. */
  clear() {
    this.life.fill(0);
    this.c.fill(0);
    this.s.fill(0);
  }
}

// ----------------------- Post: MSAA target, soft bloom, tilt-shift, grade.
/**
 * Post-processing: the scene into an MSAA target, then soft bloom, optional
 * screen-space AO, tilt-shift blur, heat haze and a colour grade.
 */
class PostFX {
  /** @param {!THREE.WebGLRenderer} renderer The game's renderer. */
  constructor(renderer) {
    this.r = renderer;
    this.enabled = true;
    this.tilt = 1;
    this.focusY = 0.5;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.scene.add(this.quad);
    const vs =
        'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
    this.mBright = new THREE.ShaderMaterial({
      uniforms: {t: {value: null}},
      vertexShader: vs,
      depthTest: false,
      depthWrite: false,
      fragmentShader:
          'uniform sampler2D t; varying vec2 vUv; void main(){ vec3 c=texture2D(t,vUv).rgb; float l=max(c.r,max(c.g,c.b)); if(!(l==l)||l>65000.0){ c=vec3(0.0); l=0.0; } gl_FragColor=vec4(c*smoothstep(0.80,1.0,l),1.0); }',
    });
    this.mCopy = new THREE.ShaderMaterial({
      uniforms: {t: {value: null}},
      vertexShader: vs,
      depthTest: false,
      depthWrite: false,
      fragmentShader:
          'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb,1.0); }',
    });
    this.mBlur = new THREE.ShaderMaterial({
      uniforms: {t: {value: null}, d: {value: new THREE.Vector2()}},
      vertexShader: vs,
      depthTest: false,
      depthWrite: false,
      fragmentShader:
          'uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 c=texture2D(t,vUv).rgb*0.227; c+=(texture2D(t,vUv+d*1.385).rgb+texture2D(t,vUv-d*1.385).rgb)*0.316; c+=(texture2D(t,vUv+d*3.231).rgb+texture2D(t,vUv-d*3.231).rgb)*0.070; gl_FragColor=vec4(c,1.0); }',
    });
    this.mFinal = new THREE.ShaderMaterial({
      uniforms: {
        t: {value: null},
        b: {value: null},
        ao: {value: null},
        uAO: {value: 0},
        px: {value: new THREE.Vector2()},
        uTilt: {value: 1},
        uFocus: {value: 0.5},
        uBloom: {value: 0.5},
        uVig: {value: 0.32},
        uSat: {value: 1.12},
        uHz: {value: new THREE.Vector4()},
        uHzR: {value: new THREE.Vector4(0.02, 0.05, 0, 1.6)},
        uHzA: {value: 0},
        uRes: {value: 1},
      },
      vertexShader: vs,
      depthTest: false,
      depthWrite: false,
      fragmentShader:
          `uniform float uRes; uniform sampler2D t; uniform sampler2D b; uniform sampler2D ao; uniform float uAO; uniform vec2 px; uniform float uTilt; uniform float uFocus; uniform float uBloom; uniform float uVig; uniform float uSat; uniform vec4 uHz; uniform vec4 uHzR; uniform float uHzA; varying vec2 vUv;
          void main(){
            float r = uTilt * smoothstep(0.24, 0.6, abs(vUv.y - uFocus)) * 1.7;
            // heat haze: the air behind a hot exhaust bends the picture. uHz = plume start/end on screen, uHzR = radius at start/end, time, aspect; uHzA = how far it bends
            vec2 hz = vec2(0.0);
            if (uHzA > 0.0) {
              vec2 ha = vec2((vUv.x - uHz.x) * uHzR.w, vUv.y - uHz.y), hd = vec2((uHz.z - uHz.x) * uHzR.w, uHz.w - uHz.y);
              float hh = clamp(dot(ha, hd) / max(dot(hd, hd), 1e-7), 0.0, 1.0), hm = 1.0 - length(ha - hd * hh) / mix(uHzR.x, uHzR.y, hh);
              if (hm > 0.0) {
                hm = hm * hm * (3.0 - 2.0 * hm) * (1.0 - 0.7 * hh) * smoothstep(0.0, 0.12, hh);
                vec2 hs = ha / uHzR.x * 2.6; float ht = uHzR.z;
                hz = vec2(sin(hs.y * 3.3 - ht * 13.0 + sin(hs.x * 2.6 + ht * 7.0) * 1.8) / uHzR.w, sin(hs.x * 3.9 + ht * 10.0 + sin(hs.y * 2.9 - ht * 9.0) * 1.6)) * uHzA * hm;
              }
            }
            vec3 c = texture2D(t, vUv + hz).rgb;
            if (r > 0.05) {
              c *= 0.2; vec2 o = px * r * uRes;      // the miniature blur is as wide on a sharp screen as on a plain one
              c += texture2D(t, vUv + o * vec2( 1.0,  0.35)).rgb * 0.1; c += texture2D(t, vUv + o * vec2(-1.0, -0.35)).rgb * 0.1;
              c += texture2D(t, vUv + o * vec2( 0.35, -1.0)).rgb * 0.1; c += texture2D(t, vUv + o * vec2(-0.35,  1.0)).rgb * 0.1;
              c += texture2D(t, vUv + o * vec2( 1.9,  -1.3)).rgb * 0.1; c += texture2D(t, vUv + o * vec2(-1.9,   1.3)).rgb * 0.1;
              c += texture2D(t, vUv + o * vec2( 1.3,   1.9)).rgb * 0.1; c += texture2D(t, vUv + o * vec2(-1.3,  -1.9)).rgb * 0.1;
            }
            if (uAO > 0.0) c *= mix(1.0, texture2D(ao, vUv).r, uAO);
            c += texture2D(b, vUv).rgb * uBloom;
            float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, uSat);
            // split toning: cool shadows, warm highlights (filmic, a little like late afternoon)
            float lt = clamp(l, 0.0, 1.0);
            c *= mix(vec3(0.93, 0.98, 1.07), vec3(1.0), smoothstep(0.0, 0.45, lt));
            c *= mix(vec3(1.0), vec3(1.05, 1.0, 0.93), smoothstep(0.45, 1.0, lt));
            c = (c - 0.5) * 1.04 + 0.5;
            vec2 q = vUv - 0.5; c *= 1.0 - uVig * smoothstep(0.25, 0.95, dot(q, q) * 2.0);
            gl_FragColor = vec4(c, 1.0);
          }`,
    });
    // Screen-space ambient occlusion: depth pre-pass (near field only) at
    // half resolution, SAO-style sampling, small blur.
    this.aoOn = false;
    this.aoFar = 220;
    this.depthMat =
        new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking});
    this.mAO = new THREE.ShaderMaterial({
      uniforms: {
        d: {value: null},
        invP: {value: new THREE.Matrix4()},
        P: {value: new THREE.Matrix4()},
        near: {value: 0.3},
        far: {value: 220},
        rad: {value: 1.1},
        px: {value: new THREE.Vector2()},
      },
      vertexShader: vs,
      depthTest: false,
      depthWrite: false,
      fragmentShader: `#include <packing>
          uniform sampler2D d; uniform mat4 invP; uniform mat4 P; uniform float near; uniform float far; uniform float rad; uniform vec2 px; varying vec2 vUv;
          float depthAt(vec2 uv){ return unpackRGBAToDepth(texture2D(d, uv)); }
          vec3 viewPos(vec2 uv, float dz){ vec4 c = vec4(uv * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0); vec4 v = invP * c; return v.xyz / v.w; }
          void main(){
            float dz = depthAt(vUv); if (dz >= 0.9999) { gl_FragColor = vec4(1.0); return; }
            vec3 p = viewPos(vUv, dz);
            vec3 pr = viewPos(vUv + vec2(px.x, 0.0), depthAt(vUv + vec2(px.x, 0.0))), pu = viewPos(vUv + vec2(0.0, px.y), depthAt(vUv + vec2(0.0, px.y)));
            vec3 n = normalize(cross(pr - p, pu - p));
            // projected sampling radius (pixels shrink with distance)
            float sr = rad * P[0][0] / max(0.5, -p.z) * 0.5;
            float occ = 0.0; float ang = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
            for (int i = 0; i < 10; i++) {
              float fi = (float(i) + 0.5) / 10.0; float a = ang + fi * 6.2832 * 3.0; vec2 o = vec2(cos(a), sin(a)) * sr * fi;
              vec2 su = vUv + o; float sd = depthAt(su); if (sd >= 0.9999) continue;
              vec3 q = viewPos(su, sd) - p; float l2 = dot(q, q);
              occ += max(0.0, dot(n, q) / sqrt(l2 + 1e-4) - 0.06) * max(0.0, 1.0 - l2 / (rad * rad * 4.0));
            }
            float a = clamp(1.0 - occ / 10.0 * 2.2, 0.0, 1.0);
            gl_FragColor = vec4(vec3(a), 1.0);
          }`,
    });
    this.mAOBlur = new THREE.ShaderMaterial({
      uniforms: {t: {value: null}, d: {value: new THREE.Vector2()}},
      vertexShader: vs,
      depthTest: false,
      depthWrite: false,
      fragmentShader:
          'uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ float c = texture2D(t, vUv).r * 0.4; c += (texture2D(t, vUv + d).r + texture2D(t, vUv - d).r) * 0.2; c += (texture2D(t, vUv + d * 2.0).r + texture2D(t, vUv - d * 2.0).r) * 0.1; gl_FragColor = vec4(vec3(c), 1.0); }',
    });
    this.setSize(1, 1, 1);
  }
  /**
   * Sizes the render targets.
   * @param {number} w Width of the drawing buffer [px].
   * @param {number} h Height of the drawing buffer [px].
   * @param {number=} samples MSAA samples (WebGL2 only); 1 or less: none.
   */
  setSize(w, h, samples) {
    const r = this.r;
    if (this.rt) {
      this.rt.dispose();
      this.a.dispose();
      this.bb.dispose();
      this.h1.dispose();
      if (this.h2) this.h2.dispose();
    }
    // stencilBuffer: true is there for the depth buffer. Without it three.js
    // gives a render target a 16-bit depth buffer; with the camera's range
    // (0.3 m to 9 km) that tells surfaces apart only to about 0.5 m at
    // 100 m, 5 m at 300 m and 18 m at 600 m. Far trees, slopes and the ground
    // under them then swap places from frame to frame: flicker in the
    // distance. With it the buffer has 24 bits, 256 times finer (2 cm at
    // 300 m).
    const opt = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      encoding: THREE.sRGBEncoding,
      depthBuffer: true,
      stencilBuffer: true,
    };
    if (r.capabilities.isWebGL2 && samples > 1 &&
        THREE.WebGLMultisampleRenderTarget) {
      this.rt = new THREE.WebGLMultisampleRenderTarget(w, h, opt);
      this.rt.samples = Math.min(samples, r.capabilities.maxSamples || 4);
    } else {
      this.rt = new THREE.WebGLRenderTarget(w, h, opt);
    }
    const o2 = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
    };
    // Glow: the picture is halved step by step down to a small buffer (every
    // source pixel counts in every step, so a small highlight never flickers
    // in and out), and that buffer stays about 180-270 lines high whatever
    // the render size is, so the glow is as wide on a Retina screen as on a
    // plain one.
    const div = (h >> 2) > 270 ? 8 : 4;
    const bw = Math.max(2, Math.round(w / div));
    const bh = Math.max(2, Math.round(h / div));
    this.a = new THREE.WebGLRenderTarget(bw, bh, o2);
    this.bb = new THREE.WebGLRenderTarget(bw, bh, o2);
    this.h1 = new THREE.WebGLRenderTarget(
        Math.max(2, w >> 1), Math.max(2, h >> 1), o2);
    this.h2 = div === 8 ? new THREE.WebGLRenderTarget(
                              Math.max(2, w >> 2), Math.max(2, h >> 2), o2) :
                          null;
    this.w = w;
    this.h = h;
    this.bw = bw;
    this.bh = bh;
    this.mFinal.uniforms.px.value.set(1 / w, 1 / h);
    this.mFinal.uniforms.uRes.value = Math.max(1, h / 720);
    this.aoTargets();
  }
  /**
   * Makes or drops the AO's buffers (half size: depth, two for the blur):
   * they exist only while AO is on. The golden-hour look never uses it, and
   * they were some 8 MB at 1920 x 1080 (20 MB on a Retina screen), made
   * again at every change of size. render() makes them if aoOn comes on
   * later.
   */
  aoTargets() {
    const hw = Math.max(2, this.w >> 1);
    const hh = Math.max(2, this.h >> 1);
    if (this.dRT && (!this.aoOn || this.hw !== hw || this.hh !== hh)) {
      this.dRT.dispose();
      this.aoA.dispose();
      this.aoB.dispose();
      this.dRT = this.aoA = this.aoB = null;
    }
    this.hw = hw;
    this.hh = hh;
    if (!this.aoOn || this.dRT) return;
    const o2 = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.dRT = new THREE.WebGLRenderTarget(hw, hh, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.aoA = new THREE.WebGLRenderTarget(hw, hh, o2);
    this.aoB = new THREE.WebGLRenderTarget(hw, hh, o2);
  }
  /**
   * Draws a full-screen quad with a material into a target.
   * @param {!THREE.Material} mat The pass's material.
   * @param {?THREE.WebGLRenderTarget} target The target; null: the screen.
   */
  pass(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.scene, this.cam);
  }
  /**
   * Draws the scene through the post effects to the screen; plainly when
   * enabled is false.
   * @param {!THREE.Scene} scene The scene.
   * @param {!THREE.Camera} camera The camera.
   */
  render(scene, camera) {
    const r = this.r;
    if (!this.enabled) {
      r.setRenderTarget(null);
      r.render(scene, camera);
      return;
    }
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    const sh = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    if (this.aoOn) {
      if (!this.dRT) this.aoTargets();
      // Near-field depth only: a short far plane culls the distant world from
      // this extra pass.
      const far0 = camera.far;
      const fog = scene.fog;
      const bg = scene.background;
      camera.far = this.aoFar;
      camera.updateProjectionMatrix();
      scene.overrideMaterial = this.depthMat;
      scene.fog = null;
      const cc = r.getClearColor(new THREE.Color());
      const ca = r.getClearAlpha();
      r.setClearColor(0xffffff, 1);
      const vis = [];
      scene.traverse((o) => {
        if ((o.isPoints || o.isSprite ||
             (o.material && o.material.transparent && !o.isInstancedMesh)) &&
            o.visible) {
          vis.push(o);
          o.visible = false;
        }
      });
      r.setRenderTarget(this.dRT);
      r.clear();
      r.render(scene, camera);
      vis.forEach((o) => {
        o.visible = true;
      });
      r.setClearColor(cc, ca);
      scene.overrideMaterial = null;
      scene.fog = fog;
      const u = this.mAO.uniforms;
      u.d.value = this.dRT.texture;
      u.P.value.copy(camera.projectionMatrix);
      u.invP.value.copy(camera.projectionMatrixInverse);
      u.near.value = camera.near;
      u.far.value = camera.far;
      u.px.value.set(1 / this.hw, 1 / this.hh);
      camera.far = far0;
      camera.updateProjectionMatrix();
      this.pass(this.mAO, this.aoA);
      this.mAOBlur.uniforms.t.value = this.aoA.texture;
      this.mAOBlur.uniforms.d.value.set(1.2 / this.hw, 0);
      this.pass(this.mAOBlur, this.aoB);
      this.mAOBlur.uniforms.t.value = this.aoB.texture;
      this.mAOBlur.uniforms.d.value.set(0, 1.2 / this.hh);
      this.pass(this.mAOBlur, this.aoA);
    }
    this.mBright.uniforms.t.value = this.rt.texture;
    this.pass(this.mBright, this.h1);
    if (this.h2) {
      this.mCopy.uniforms.t.value = this.h1.texture;
      this.pass(this.mCopy, this.h2);
    }
    this.mCopy.uniforms.t.value = (this.h2 || this.h1).texture;
    this.pass(this.mCopy, this.a);
    const bs = this.bh / 180;
    const nb = bs > 1.25 ? 3 : 2;
    for (let k = 0; k < nb; k++) {
      const st = (1 + k) * (nb === 3 ? bs * 0.6 : bs);
      this.mBlur.uniforms.t.value = this.a.texture;
      this.mBlur.uniforms.d.value.set(st / this.bw, 0);
      this.pass(this.mBlur, this.bb);
      this.mBlur.uniforms.t.value = this.bb.texture;
      this.mBlur.uniforms.d.value.set(0, st / this.bh);
      this.pass(this.mBlur, this.a);
    }
    const u = this.mFinal.uniforms;
    u.t.value = this.rt.texture;
    u.b.value = this.a.texture;
    u.ao.value = this.aoOn ? this.aoA.texture : null;
    u.uAO.value = this.aoOn ? 0.85 : 0;
    u.uTilt.value = this.tilt;
    u.uFocus.value = this.focusY;
    this.pass(this.mFinal, null);
    r.shadowMap.autoUpdate = sh;
  }
}

/**
 * Speed lines: a few faint streaks of air past the edges of the view, only
 * fast. They are real streaks in front of the camera, at a fixed place off
 * its axis, flying at the bike's speed towards it: so they come from the
 * middle distance and slide out past the edges, longer the faster you go,
 * and never in the middle of the picture. One draw call, a few dozen lines.
 */
class SpeedLines {
  /**
   * @param {!THREE.Scene} scene The scene to draw in.
   * @param {number=} n Number of streaks (default 40).
   */
  constructor(scene, n) {
    this.n = n = n || 40;
    const g = new THREE.BufferGeometry();
    // Each streak a slim strip: two corners at its near end (the bright one),
    // two at its tail, drawn as two triangles.
    this.pos = new Float32Array(n * 12);
    this.al = new Float32Array(n * 4);
    const idx = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++) {
      const v = i * 4;
      const o = i * 6;
      idx[o] = v;
      idx[o + 1] = v + 1;
      idx[o + 2] = v + 2;
      idx[o + 3] = v + 2;
      idx[o + 4] = v + 1;
      idx[o + 5] = v + 3;
    }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setAttribute(
        'position',
        new THREE.BufferAttribute(this.pos, 3)
            .setUsage(THREE.DynamicDrawUsage));
    g.setAttribute(
        'alpha',
        new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {uOp: {value: 0}, uCol: {value: new THREE.Color(0xf6f1e6)}},
      vertexShader:
          'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
          'uniform float uOp; uniform vec3 uCol; varying float vA; void main(){ gl_FragColor = vec4(uCol, vA * uOp); }',
      // Air in front of the lens: over the scenery, as streaks would be.
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      fog: false,
      side: THREE.DoubleSide,
    });
    this.obj = new THREE.Mesh(g, this.mat);
    this.obj.frustumCulled = false;
    this.obj.matrixAutoUpdate = false;
    this.obj.renderOrder = 5;
    this.obj.visible = false;
    scene.add(this.obj);
    this.s = [];
    for (let i = 0; i < n; i++) {
      this.s.push({x: 0, y: 0, z: 0, life: 0});
    }
    this.rng = AX.RNG(97);
    this.k = 0;
    this.th = Math.tan(30 * Math.PI / 180);
    for (const q of this.s) {
      this._spawn(q, 1, true);
    }
  }
  /**
   * Places a streak anew ahead, first seen between 25 % and 70 % of the way
   * out from the middle of the picture. It then slides outwards and fades
   * before the edge. The bottom middle, where the bike and rider are, is left
   * clear: there it starts further out.
   * @param {!Object} q The streak.
   * @param {number} aspect The camera's aspect ratio.
   * @param {boolean} any True at the start: anywhere 4 to 18 m ahead, not
   *     14 to 20 m.
   * @private
   */
  _spawn(q, aspect, any) {
    const r = this.rng;
    const a = r() * Math.PI * 2;
    const low = Math.max(0, -Math.sin(a)) * (1 - Math.abs(Math.cos(a)));
    const rr = Math.max(0.25 + 0.45 * r(), 0.62 * Math.min(1, low * 2.2));
    const z = -(any ? 4 + r() * 14 : 14 + r() * 6);
    q.x = Math.cos(a) * rr * -z * this.th * aspect;
    q.y = Math.sin(a) * rr * -z * this.th;
    q.z = z;
    q.life = 0;
    q.w = 0.6 + 0.4 * r();
    q.rr = rr;
    q.z0 = z;
    // Across the streak, in the picture.
    const l = Math.hypot(q.x, q.y) || 1;
    q.px = -q.y / l;
    q.py = q.x / l;
  }
  /**
   * Moves the streaks on, once a frame.
   * @param {number} dt Time step [s].
   * @param {number} k How strong, 0..1.
   * @param {number} speed The bike's speed [m/s].
   * @param {!THREE.PerspectiveCamera} camera The camera that draws them.
   * @param {number} hPx The drawing buffer's height [px].
   */
  update(dt, k, speed, camera, hPx) {
    this.k = AX.damp(this.k, k, k > this.k ? 2.5 : 4, dt);
    const on = this.k > 0.01;
    this.obj.visible = on;
    if (!on) return;
    this.th = Math.tan(camera.fov * Math.PI / 360);
    const asp = camera.aspect;
    const len = Math.min(9, 0.07 * speed + 0.6);
    // px: one pixel at one metre; the head about 1.6 px wide (more on tall
    // screens).
    const px = 2 * this.th / Math.max(200, hPx || 900);
    const wHead = 1.6 * Math.max(1, (hPx || 900) / 1100);
    for (let i = 0; i < this.n; i++) {
      const q = this.s[i];
      q.z += speed * dt;
      q.life += dt;
      if (q.z > -0.9 || q.rr * q.z0 / Math.min(-0.5, q.z) > 1.1) {
        this._spawn(q, asp, false);
      }
      const zh = q.z;
      const zt = q.z - len;
      const hh = wHead * 0.5 * px * -zh;
      const ht = 0.15 * px * -zt;
      const o = i * 12;
      this.pos[o] = q.x + q.px * hh;
      this.pos[o + 1] = q.y + q.py * hh;
      this.pos[o + 2] = zh;
      this.pos[o + 3] = q.x - q.px * hh;
      this.pos[o + 4] = q.y - q.py * hh;
      this.pos[o + 5] = zh;
      this.pos[o + 6] = q.x + q.px * ht;
      this.pos[o + 7] = q.y + q.py * ht;
      this.pos[o + 8] = zt;
      this.pos[o + 9] = q.x - q.px * ht;
      this.pos[o + 10] = q.y - q.py * ht;
      this.pos[o + 11] = zt;
      // The near end is the bright one, the tail fades into the air; each one
      // fades in as it comes and out before the edge.
      const rNow = q.rr * q.z0 / Math.min(-0.5, q.z);
      const a = q.w * Math.min(1, q.life / 0.25) *
          (1 - AX.smoothstep(0.75, 1.05, rNow));
      this.al[i * 4] = this.al[i * 4 + 1] = a;
      this.al[i * 4 + 2] = this.al[i * 4 + 3] = 0;
    }
    this.obj.geometry.attributes.position.needsUpdate = true;
    this.obj.geometry.attributes.alpha.needsUpdate = true;
    this.mat.uniforms.uOp.value = 0.32 * this.k;
    camera.updateMatrixWorld();
    this.obj.matrix.copy(camera.matrixWorld);
    this.obj.matrixWorld.copy(camera.matrixWorld);
  }
  /** Removes the lines from the scene and frees their GPU resources. */
  dispose() {
    if (this.obj.parent) this.obj.parent.remove(this.obj);
    this.obj.geometry.dispose();
    this.mat.dispose();
  }
}

AX.SkidMarks = SkidMarks;
AX.Particles = Particles;
AX.PostFX = PostFX;
AX.SpeedLines = SpeedLines;
})(typeof globalThis !== 'undefined' ? globalThis : window);
