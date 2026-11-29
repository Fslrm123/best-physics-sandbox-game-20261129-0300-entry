// tools.js — camera and pointer input for Gravity Atelier: placing parts,
// dragging bodies with a spring grab, rotating, cloning, deleting,
// tying ropes between bodies, and undo history.

import { spawnPart, serializeScene, loadScene } from './scenes.js';
import { makeBall, makeBox, makeStaticBox } from './physics.js';
import { sfxPlace, sfxClick } from './audio.js';

export class Camera {
  constructor() { this.x = 0; this.y = -160; this.zoom = 1; }
  toWorld(sx, sy, w, h) {
    return {
      x: this.x + (sx - w / 2) / this.zoom,
      y: this.y + (sy - h / 2) / this.zoom,
    };
  }
  panBy(dx, dy) { this.x -= dx / this.zoom; this.y -= dy / this.zoom; }
  zoomAt(factor) { this.zoom = Math.max(0.35, Math.min(2.6, this.zoom * factor)); }
}

export class Tools {
  constructor(world, cam, canvas, hooks) {
    this.world = world;
    this.cam = cam;
    this.canvas = canvas;
    this.hooks = hooks; // {onChange(), onSpawn(), isPlaying()}
    this.mode = 'grab'; // 'grab' | part key | 'rope' | 'erase' | 'pan' | 'launch'
    this.ghostAngle = 0;
    this.dragging = null;   // {body, offsets:[{p,dx,dy}], mx, my} (simulate-mode spring grab)
    this.buildDrag = null;  // {body, offX, offY} (build-mode kinematic move)
    this.gizmo = null;      // {type:'rotate'|'scale', body, cx, cy, lastAngle, lastDist}
    this.launchAim = null;  // {x, y, vx, vy} while aiming the launch tool
    this.panning = null;
    this.ropeStart = null;  // {body, particle}
    this.selected = null;
    this.snap = false;      // snap-to-grid for placement + build moves
    this.snapSize = 20;
    this.history = [];
    this.mouse = { x: 0, y: 0, wx: 0, wy: 0 };
    this.bind();
  }

  snapshot() {
    this.history.push(serializeScene(this.world));
    if (this.history.length > 40) this.history.shift();
  }
  undo() {
    const prev = this.history.pop();
    if (prev) { loadScene(this.world, prev); this.selected = null; this.hooks.onChange(); }
  }

  bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => this.onDown(e));
    c.addEventListener('pointermove', e => this.onMove(e));
    c.addEventListener('pointerup', e => this.onUp(e));
    c.addEventListener('wheel', e => { e.preventDefault(); this.cam.zoomAt(e.deltaY < 0 ? 1.1 : 0.9); }, { passive: false });
    c.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('keydown', e => this.onKey(e));
  }

  get buildMode() { return this.hooks.isBuildMode && this.hooks.isBuildMode(); }

  snapPt(x, y) {
    if (!this.snap) return { x, y };
    const s = this.snapSize;
    return { x: Math.round(x / s) * s, y: Math.round(y / s) * s };
  }

  // where the placement ghost sits (snapped when snap is on)
  ghostPos() { return this.snapPt(this.mouse.wx, this.mouse.wy); }

  rotateBody(b, angle) {
    const cx = b.cx, cy = b.cy;
    const c = Math.cos(angle), s = Math.sin(angle);
    for (const p of b.parts) {
      const dx = p.x - cx, dy = p.y - cy;
      p.x = cx + dx * c - dy * s;
      p.y = cy + dx * s + dy * c;
      p.px = p.x; p.py = p.y; // build edits leave the body at rest
    }
    b.angle = (b.angle || 0) + angle;
    b.wake();
  }

  scaleBody(b, factor) {
    factor = Math.max(0.5, Math.min(2, factor));
    const cx = b.cx, cy = b.cy;
    for (const p of b.parts) {
      p.x = cx + (p.x - cx) * factor;
      p.y = cy + (p.y - cy) * factor;
      p.px = p.x; p.py = p.y;
    }
    for (const l of b.links) l.rest *= factor;
    if (b.kind === 'ball') b.radius *= factor;
    else { b.w *= factor; b.h *= factor; }
    b.wake();
  }

  // gizmo geometry for the selected body (build mode): a ring with a
  // rotate handle on top and a scale handle at the lower-right diagonal
  gizmoHandles(b) {
    const cx = b.cx, cy = b.cy;
    const R = (b.kind === 'ball' ? b.radius : Math.hypot(b.w, b.h) / 2) + 22;
    return {
      cx, cy, R,
      rotate: { x: cx, y: cy - R },
      scale: { x: cx + R * 0.707, y: cy + R * 0.707 },
    };
  }

  onKey(e) {
    if (e.key === 'q' || e.key === 'Q') {
      if (this.buildMode && this.selected) { this.snapshot(); this.rotateBody(this.selected, -Math.PI / 12); this.hooks.onChange(); }
      else this.ghostAngle -= Math.PI / 12;
    }
    if (e.key === 'e' || e.key === 'E') {
      if (this.buildMode && this.selected) { this.snapshot(); this.rotateBody(this.selected, Math.PI / 12); this.hooks.onChange(); }
      else this.ghostAngle += Math.PI / 12;
    }
    if (this.buildMode && this.selected && (e.key === '+' || e.key === '=' || e.key === ']')) {
      this.snapshot(); this.scaleBody(this.selected, 1.12); this.hooks.onChange();
    }
    if (this.buildMode && this.selected && (e.key === '-' || e.key === '_' || e.key === '[')) {
      this.snapshot(); this.scaleBody(this.selected, 1 / 1.12); this.hooks.onChange();
    }
    if (e.key === 'g' || e.key === 'G') { this.snap = !this.snap; this.hooks.onChange(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selected) {
      this.snapshot();
      this.world.remove(this.selected);
      this.selected = null;
      this.hooks.onChange();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); this.undo(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && this.selected) {
      e.preventDefault();
      this.cloneSelected();
    }
  }

  cloneSelected() {
    const b = this.selected;
    if (!b) return;
    this.snapshot();
    const nx = b.cx + 34, ny = b.cy - 34;
    const nb = b.kind === 'ball'
      ? this.world.add(makeBall(nx, ny, b.radius, b.mat))
      : this.world.add(b.isStatic
          ? makeStaticBox(nx, ny, b.w, b.h, b.mat, b.getAngle(), b.kind)
          : makeBox(nx, ny, b.w, b.h, b.mat, b.getAngle(), b.kind));
    nb.bouncePad = b.bouncePad || 0;
    this.selected = nb;
    sfxPlace();
    this.hooks.onChange();
  }

  bodyAt(wx, wy) {
    // topmost body whose shape contains the point (or near it)
    for (let i = this.world.bodies.length - 1; i >= 0; i--) {
      const b = this.world.bodies[i];
      if (b.dead) continue;
      if (b.kind === 'ball') {
        if (Math.hypot(wx - b.cx, wy - b.cy) <= b.radius + 4) return b;
      } else {
        // point in rotated rect via inverse transform around center
        const ang = b.getAngle();
        const dx = wx - b.cx, dy = wy - b.cy;
        const lx = dx * Math.cos(-ang) - dy * Math.sin(-ang);
        const ly = dx * Math.sin(-ang) + dy * Math.cos(-ang);
        if (Math.abs(lx) <= b.w / 2 + 4 && Math.abs(ly) <= b.h / 2 + 4) return b;
      }
    }
    return null;
  }

  fieldAt(wx, wy) {
    for (const f of this.world.fields) {
      if (!f.dead && Math.hypot(wx - f.x, wy - f.y) < 26) return f;
    }
    return null;
  }

  onDown(e) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const { x: wx, y: wy } = this.cam.toWorld(sx, sy, rect.width, rect.height);
    this.mouse = { x: sx, y: sy, wx, wy };

    if (e.button === 1 || this.mode === 'pan') {
      this.panning = { sx, sy };
      return;
    }
    if (e.button === 2) {
      // right click: erase whatever is under the cursor
      const b = this.bodyAt(wx, wy);
      const f = this.fieldAt(wx, wy);
      if (b || f) { this.snapshot(); if (b) this.world.remove(b); if (f) f.dead = true; this.hooks.onChange(); }
      return;
    }

    if (this.mode === 'erase') {
      const b = this.bodyAt(wx, wy);
      const f = this.fieldAt(wx, wy);
      if (b || f) { this.snapshot(); if (b) this.world.remove(b); if (f) f.dead = true; this.hooks.onChange(); }
      return;
    }

    if (this.mode === 'launch') {
      // slingshot: drag back from the muzzle, release to fire
      this.launchAim = { x: wx, y: wy, vx: 0, vy: 0 };
      return;
    }

    // build mode: gizmo handles of the selected body win over everything
    if (this.buildMode && this.selected && this.mode === 'grab') {
      const h = this.gizmoHandles(this.selected);
      if (Math.hypot(wx - h.rotate.x, wy - h.rotate.y) < 14) {
        this.snapshot();
        this.gizmo = { type: 'rotate', body: this.selected, cx: h.cx, cy: h.cy, lastAngle: Math.atan2(wy - h.cy, wx - h.cx) };
        return;
      }
      if (Math.hypot(wx - h.scale.x, wy - h.scale.y) < 14) {
        this.snapshot();
        this.gizmo = { type: 'scale', body: this.selected, cx: h.cx, cy: h.cy, lastDist: Math.max(8, Math.hypot(wx - h.cx, wy - h.cy)) };
        return;
      }
    }

    if (this.mode === 'rope') {
      const b = this.bodyAt(wx, wy);
      if (!b) return;
      if (!this.ropeStart) {
        this.ropeStart = { body: b, x: wx, y: wy };
        sfxClick();
      } else {
        this.snapshot();
        const a = this.ropeStart.body;
        const pa = a.parts[0], pb = b.parts[0];
        const rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        this.world.joints.push({ a: pa, b: pb, rest, stiff: 0.9, maxOnly: true });
        this.ropeStart = null;
        sfxPlace();
        this.hooks.onChange();
      }
      return;
    }

    if (this.mode !== 'grab') {
      // place a part (snapped to the grid when snap is on)
      this.snapshot();
      const pt = this.snapPt(wx, wy);
      const placed = spawnPart(this.world, this.mode, pt.x, pt.y, this.ghostAngle);
      if (placed) { sfxPlace(); this.hooks.onSpawn(); this.hooks.onChange(); }
      return;
    }

    // grab mode
    const b = this.bodyAt(wx, wy);
    this.selected = b;
    if (b && this.buildMode) {
      // kinematic move: the body follows the cursor exactly, at rest
      this.buildDrag = { body: b, offX: b.cx - wx, offY: b.cy - wy };
      b.wake();
    } else if (b && !b.isStatic) {
      b.wake();
      this.dragging = {
        body: b,
        offsets: b.parts.map(p => ({ p, dx: p.x - wx, dy: p.y - wy })),
        mx: wx, my: wy,
      };
    }
  }

  onMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const { x: wx, y: wy } = this.cam.toWorld(sx, sy, rect.width, rect.height);
    this.mouse = { x: sx, y: sy, wx, wy };
    if (this.panning) {
      this.cam.panBy(sx - this.panning.sx, sy - this.panning.sy);
      this.panning = { sx, sy };
      return;
    }
    if (this.launchAim) {
      const POWER = 0.05; // per-substep velocity per pixel of pull
      let vx = (this.launchAim.x - wx) * POWER;
      let vy = (this.launchAim.y - wy) * POWER;
      const sp = Math.hypot(vx, vy);
      if (sp > 16) { vx *= 16 / sp; vy *= 16 / sp; }
      this.launchAim.vx = vx; this.launchAim.vy = vy;
      return;
    }
    if (this.gizmo) {
      const g = this.gizmo;
      if (g.type === 'rotate') {
        const a = Math.atan2(wy - g.cy, wx - g.cx);
        let d = a - g.lastAngle;
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        this.rotateBody(g.body, d);
        g.lastAngle = a;
      } else {
        const dist = Math.max(8, Math.hypot(wx - g.cx, wy - g.cy));
        this.scaleBody(g.body, Math.max(0.85, Math.min(1.18, dist / g.lastDist)));
        g.lastDist = dist;
      }
      return;
    }
    if (this.buildDrag) {
      const { body, offX, offY } = this.buildDrag;
      const target = this.snapPt(wx + offX, wy + offY);
      const dx = target.x - body.cx, dy = target.y - body.cy;
      for (const p of body.parts) { p.x += dx; p.y += dy; p.px = p.x; p.py = p.y; }
      body.wake();
      return;
    }
    if (this.dragging) {
      this.dragging.mx = wx; this.dragging.my = wy;
    }
  }

  onUp() {
    if (this.launchAim) {
      const { x, y, vx, vy } = this.launchAim;
      this.launchAim = null;
      if (Math.hypot(vx, vy) > 0.8) {
        this.snapshot();
        const ball = this.world.add(makeBall(x, y, 14, 'steel'));
        ball.setVel(vx, vy);
        sfxPlace();
        this.hooks.onSpawn();
        this.hooks.onChange();
      }
    }
    this.dragging = null;
    this.buildDrag = null;
    this.gizmo = null;
    this.panning = null;
  }

  // predicted flight path for the launch tool (per-second integration)
  trajectoryPoints(gravity, groundY, steps = 48) {
    if (!this.launchAim) return [];
    const { x, y, vx, vy } = this.launchAim;
    let px = x, py = y;
    let pvx = vx * 120, pvy = vy * 120; // per-substep -> px/s
    const dt = 1 / 30;
    const pts = [{ x: px, y: py }];
    for (let i = 0; i < steps; i++) {
      pvy += gravity * dt;
      px += pvx * dt; py += pvy * dt;
      pts.push({ x: px, y: py });
      if (py >= groundY) break;
    }
    return pts;
  }

  // called each physics tick: spring-grab toward the mouse
  applyGrab() {
    if (!this.dragging) return;
    const { body, offsets, mx, my } = this.dragging;
    body.wake();
    for (const o of offsets) {
      const tx = mx + o.dx, ty = my + o.dy;
      o.p.fx += (tx - o.p.x) * 60;
      o.p.fy += (ty - o.p.y) * 60;
      // damp so it doesn't fling wildly
      o.p.px += (o.p.x - o.p.px) * 0.12;
      o.p.py += (o.p.y - o.p.py) * 0.12;
    }
  }
}
