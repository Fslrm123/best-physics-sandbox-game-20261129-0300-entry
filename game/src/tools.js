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
    this.mode = 'grab'; // 'grab' | part key | 'rope' | 'erase' | 'pan'
    this.ghostAngle = 0;
    this.dragging = null;   // {body, offsets:[{p,dx,dy}], mx, my}
    this.panning = null;
    this.ropeStart = null;  // {body, particle}
    this.selected = null;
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

  onKey(e) {
    if (e.key === 'q' || e.key === 'Q') this.ghostAngle -= Math.PI / 12;
    if (e.key === 'e' || e.key === 'E') this.ghostAngle += Math.PI / 12;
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
      // place a part
      this.snapshot();
      const placed = spawnPart(this.world, this.mode, wx, wy, this.ghostAngle);
      if (placed) { sfxPlace(); this.hooks.onSpawn(); this.hooks.onChange(); }
      return;
    }

    // grab mode
    const b = this.bodyAt(wx, wy);
    this.selected = b;
    if (b && !b.isStatic) {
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
    if (this.dragging) {
      this.dragging.mx = wx; this.dragging.my = wy;
    }
  }

  onUp() {
    this.dragging = null;
    this.panning = null;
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
