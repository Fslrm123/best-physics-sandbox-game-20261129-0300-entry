// main.js — Gravity Atelier game loop: fixed-step simulation, mode
// management (sandbox / challenges), screen shake, impact feedback and
// the render pass.

import { World } from './physics.js';
import { Particles, drawBackdrop, drawBody, drawField, drawRope, drawTrail, drawZone } from './render.js';
import { Camera, Tools } from './tools.js';
import { buildPreset, serializeScene, loadScene, spawnStarter, PARTS } from './scenes.js';
import { CHALLENGES, starsFor } from './challenges.js';
import { buildUI, refreshToolButtons, setStatus, showWin, showToast } from './ui.js';
import { setMuted, isMuted, sfxThud, sfxExplode, sfxBoing, sfxWin } from './audio.js';
import { applyShot } from './shots.js';

const FIXED = 1 / 60;

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.world = new World();
    this.world.groundY = 0;
    this.cam = new Camera();
    this.particles = new Particles();
    this.playing = true;
    this.mode = 'sim'; // 'build' (frozen editing) | 'sim' (physics running)
    this.slowMo = false;
    this.muted = false;
    this.shake = 0;
    this.hitstop = 0; // seconds of micro-freeze left after a hard impact
    this.acc = 0;
    this.last = performance.now();
    this.challenge = null; // {def, state, t0, partsUsed, done}
    this.partsPlaced = 0;
    this.frame = 0;
    this.initialLayout = null; // scene snapshot Reset returns to
    this.stars = this.loadStars(); // {challengeId: best stars} from localStorage

    this.tools = new Tools(this.world, this.cam, canvas, {
      onChange: () => refreshToolButtons(this),
      onSpawn: () => { this.partsPlaced++; },
      isBuildMode: () => this.mode === 'build',
    });

    this.world.onImpact = (body, strength, x, y) => {
      body.flash = Math.min(1, strength / 12);
      if (strength > 3) this.particles.dust(x, y, strength);
      if (strength > 5) sfxThud(strength);
      if (strength > 8) {
        // hard hit: wood/stone chips fly, a touch of shake and hitstop
        this.particles.debris(x, y, Math.min(12, 3 + strength), ['#b98a52', '#8d8d94', '#9fb4c4'], 200);
        this.shake = Math.min(10, this.shake + strength * 0.35);
      }
      if (strength > 11) this.hitstop = Math.max(this.hitstop, 0.03);
      if (body.kind === 'spring') sfxBoing();
    };
    this.world.onExplode = (x, y) => {
      this.particles.explosion(x, y);
      this.shake = Math.min(18, this.shake + 10);
      this.hitstop = Math.max(this.hitstop, 0.05);
      sfxExplode();
    };

    buildPreset(this.world, 'marble');
    this.captureLayout();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.canvas.style.width = window.innerWidth + 'px';
    this.canvas.style.height = window.innerHeight + 'px';
    this.dpr = dpr;
  }

  wakeAll() { for (const b of this.world.bodies) b.wake(); }
  togglePlay() {
    if (this.mode === 'build') { this.setMode('sim'); return; }
    this.playing = !this.playing;
    refreshToolButtons(this);
  }
  toggleSlow() { this.slowMo = !this.slowMo; refreshToolButtons(this); }
  toggleMute() { this.muted = !this.muted; setMuted(this.muted); refreshToolButtons(this); }
  toggleSnap() { this.tools.snap = !this.tools.snap; refreshToolButtons(this); }
  stepOnce() { this.playing = false; this.simulate(FIXED); refreshToolButtons(this); }
  setTool(key) { this.tools.mode = key; refreshToolButtons(this); }

  // ---- build / simulate modes + reset -----------------------------------
  captureLayout() { this.initialLayout = serializeScene(this.world); }

  setMode(mode) {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === 'build') {
      this.playing = false;
      setStatus('Build mode — drag, rotate (gizmo or Q/E), scale (+/−) and delete parts freely.');
    } else {
      this.playing = true;
      this.captureLayout(); // Reset returns to the layout as simulation starts
      this.wakeAll();
      setStatus('Simulating — Reset returns every part to this starting layout.');
    }
    refreshToolButtons(this);
  }

  resetScene() {
    if (this.challenge) { this.startChallenge(this.challenge.def.id); return; }
    if (!this.initialLayout) return;
    this.tools.snapshot();
    loadScene(this.world, this.initialLayout);
    this.partsPlaced = 0;
    this.wakeAll();
    setStatus('Scene reset to its starting layout.');
    refreshToolButtons(this);
  }

  // ---- star persistence ---------------------------------------------------
  loadStars() {
    try { return JSON.parse(localStorage.getItem('gravity-atelier-stars')) || {}; } catch { return {}; }
  }
  recordStars(id, stars) {
    if ((this.stars[id] || 0) < stars) {
      this.stars[id] = stars;
      try { localStorage.setItem('gravity-atelier-stars', JSON.stringify(this.stars)); } catch { /* private mode */ }
    }
  }

  retryChallenge() { if (this.challenge) this.startChallenge(this.challenge.def.id); }
  nextChallenge() {
    if (!this.challenge) return;
    const i = CHALLENGES.findIndex(c => c.id === this.challenge.def.id);
    const next = CHALLENGES[i + 1];
    if (next) this.startChallenge(next.id);
    else { this.toSandbox(); showToast('All challenges complete — free sandbox it is!'); }
  }

  // a handful of useful parts dropped near the camera, for instant play
  addStarterKit() {
    this.tools.snapshot();
    const cx = this.cam.x, gy = this.world.groundY;
    spawnStarter(this.world, cx, gy);
    this.partsPlaced += 5;
    showToast('Starter kit added — 5 parts on the floor.');
    setStatus('Starter kit added. Drag things around, then press Simulate.');
    refreshToolButtons(this);
  }

  loadPreset(key) {
    this.tools.snapshot();
    buildPreset(this.world, key);
    this.challenge = null;
    this.partsPlaced = 0;
    this.captureLayout();
    setStatus(`Loaded scene: ${key}. Press play and watch it run.`);
    refreshToolButtons(this);
    this.updateChallengePanel();
  }

  clearScene() {
    this.tools.snapshot();
    this.world.clear();
    this.challenge = null;
    this.partsPlaced = 0;
    this.captureLayout();
    setStatus('Studio floor swept clean. Build something glorious.');
    refreshToolButtons(this);
    this.updateChallengePanel();
  }

  toSandbox() {
    this.challenge = null;
    this.partsPlaced = 0;
    setStatus('Free sandbox — no goals, no judgement, just physics.');
    refreshToolButtons(this);
    this.updateChallengePanel();
  }

  startChallenge(id) {
    const def = CHALLENGES.find(c => c.id === id);
    if (!def) return;
    this.world.clear();
    def.build(this.world);
    this.challenge = { def, state: {}, t0: this.world.time, partsUsed: 0, done: false };
    this.partsPlaced = 0;
    this.mode = 'sim';
    this.playing = true;
    this.captureLayout();
    setStatus(`Challenge: ${def.title}. The clock is running.`);
    refreshToolButtons(this);
    this.updateChallengePanel();
  }

  saveScene() {
    try {
      localStorage.setItem('gravity-atelier-scene', serializeScene(this.world));
      showToast('Scene saved to this browser.');
      setStatus('Scene saved to this browser.');
    } catch {
      showToast('Save failed — browser storage is unavailable.', false);
    }
  }
  loadSavedScene() {
    const json = localStorage.getItem('gravity-atelier-scene');
    if (json && loadScene(this.world, json)) {
      this.challenge = null;
      this.captureLayout();
      showToast('Saved scene loaded.');
      setStatus('Saved scene loaded.');
    } else {
      showToast('No saved scene found in this browser.', false);
      setStatus('No saved scene found in this browser.');
    }
    refreshToolButtons(this);
    this.updateChallengePanel();
  }
  exportScene() {
    const blob = new Blob([serializeScene(this.world)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'gravity-atelier-scene.json';
    a.click();
    URL.revokeObjectURL(a.href);
    showToast('Scene exported as JSON — check your downloads.');
    setStatus('Scene exported as JSON.');
  }
  importScene() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.onchange = () => {
      const file = input.files[0];
      if (!file) return;
      file.text().then(text => {
        if (loadScene(this.world, text)) {
          this.challenge = null;
          this.captureLayout();
          showToast('Scene imported successfully.');
          setStatus('Scene imported.');
        } else {
          showToast('Import failed — that file is not a Gravity Atelier scene.', false);
          setStatus('That file was not a Gravity Atelier scene.');
        }
        refreshToolButtons(this);
        this.updateChallengePanel();
      }).catch(() => showToast('Import failed — could not read that file.', false));
    };
    input.click();
  }

  updateChallengePanel() {
    const brief = document.getElementById('challenge-brief');
    if (!brief) return;
    const par = document.getElementById('ch-par');
    if (this.challenge) {
      const def = this.challenge.def;
      brief.textContent = def.brief;
      if (par) par.textContent = `★ finish · ★★ under ${def.par.time}s · ★★★ with ≤ ${def.par.parts} parts placed`;
      const starEl = document.getElementById('ch-stars');
      const best = this.stars[def.id] || 0;
      if (starEl && !this.challenge.done) starEl.textContent = best ? '★'.repeat(best) + '☆'.repeat(3 - best) : '—';
    } else {
      brief.textContent = 'Pick a challenge, or build freely in the sandbox. Parts you place during a challenge count against your star rating.';
      if (par) par.textContent = '★ finish · ★★ beat the par time · ★★★ stay under the par parts';
    }
  }

  simulate(dt) {
    this.tools.applyGrab();
    this.world.step(dt);
    this.particles.step(dt);
    // prune dead bodies
    this.world.bodies = this.world.bodies.filter(b => !b.dead);
    this.world.fields = this.world.fields.filter(f => !f.dead);
    this.world.ropes = this.world.ropes.filter(r => !r.dead);

    // ghost trails for fast balls
    for (const b of this.world.bodies) {
      if (b.kind !== 'ball' || b.dead) continue;
      if (b.speed > 4) {
        b.trail.unshift({ x: b.cx, y: b.cy });
        if (b.trail.length > 14) b.trail.pop();
      } else if (b.trail.length) b.trail.pop();
    }

    if (this.challenge && !this.challenge.done) {
      const ch = this.challenge;
      ch.partsUsed = this.partsPlaced;
      if (ch.def.check(this.world, ch.state)) {
        ch.done = true;
        const seconds = this.world.time - ch.t0;
        const stars = starsFor(ch.def, seconds, ch.partsUsed);
        this.recordStars(ch.def.id, stars);
        showWin(ch.def.title, stars, seconds, ch.partsUsed, ch.def);
        sfxWin();
        this.particles.burst(this.cam.x, this.cam.y - 100, 60, '#f2c94c', 300, 1.2, 4, 200);
        const starEl = document.getElementById('ch-stars');
        if (starEl) starEl.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
        setStatus(`${ch.def.title} complete in ${seconds.toFixed(1)}s with ${ch.partsUsed} parts.`);
        refreshToolButtons(this); // challenge buttons gain their earned stars
      }
      // celebratory sparkles while the orb sits in the goal zone
      if (ch.state.inZone && this.frame % 6 === 0) {
        const orb = this.world.bodies.find(b => b.tag === 'orb');
        if (orb) this.particles.sparks(orb.cx, orb.cy - 10);
      }
      const timeEl = document.getElementById('ch-time');
      if (timeEl) timeEl.textContent = (this.world.time - ch.t0).toFixed(1) + 's';
      const partsEl = document.getElementById('ch-parts');
      if (partsEl) partsEl.textContent = String(ch.partsUsed);
      const prog = document.getElementById('ch-progress');
      if (prog) prog.style.width = Math.round((ch.state.progress || 0) * 100) + '%';
    }
  }

  render() {
    const { ctx, canvas, cam, world } = this;
    const w = canvas.width / this.dpr, h = canvas.height / this.dpr;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    if (this.shake > 0) this.shake *= 0.88;

    drawBackdrop(ctx, cam, w, h, world.groundY);

    ctx.save();
    ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // challenge ring
    if (this.challenge && this.challenge.def.ring) {
      const ring = this.challenge.def.ring;
      const ry = world.groundY + ring.y;
      ctx.strokeStyle = '#f2c94c';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(ring.x, ry, ring.r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(242,201,76,0.3)';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(ring.x, ry, ring.r, 0, Math.PI * 2); ctx.stroke();
    }
    // challenge goal zone (brass basket glow)
    if (this.challenge && this.challenge.def.zone) {
      drawZone(ctx, this.challenge.def.zone, world.groundY, world.time, !!this.challenge.state.inZone);
    }

    for (const f of world.fields) drawField(ctx, f, world.time);
    for (const r of world.ropes) drawRope(ctx, r);
    // joints (ropes tied between bodies)
    ctx.strokeStyle = '#d6c39a';
    ctx.lineWidth = 2.5;
    for (const j of world.joints) {
      ctx.beginPath();
      ctx.moveTo(j.a.x, j.a.y);
      ctx.lineTo(j.b.x, j.b.y);
      ctx.stroke();
    }
    for (const b of world.bodies) drawTrail(ctx, b);
    for (const b of world.bodies) drawBody(ctx, b, this.tools.selected === b);
    this.particles.draw(ctx);

    // build-mode gizmo: ring + rotate handle (top) + scale handle (corner)
    if (this.mode === 'build' && this.tools.selected && this.tools.mode === 'grab') {
      const h = this.tools.gizmoHandles(this.tools.selected);
      ctx.strokeStyle = 'rgba(94,234,212,0.55)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(h.cx, h.cy, h.R, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(h.cx, h.cy); ctx.lineTo(h.rotate.x, h.rotate.y);
      ctx.stroke();
      ctx.fillStyle = '#2dd4bf';
      ctx.beginPath(); ctx.arc(h.rotate.x, h.rotate.y, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f2e2a';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('⟳', h.rotate.x, h.rotate.y + 0.5);
      ctx.fillStyle = '#c9a45c';
      ctx.fillRect(h.scale.x - 7, h.scale.y - 7, 14, 14);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.strokeRect(h.scale.x - 7, h.scale.y - 7, 14, 14);
    }

    // launch trajectory preview
    if (this.tools.launchAim) {
      const aim = this.tools.launchAim;
      const pts = this.tools.trajectoryPoints(world.gravity, world.groundY);
      ctx.fillStyle = 'rgba(242,201,76,0.85)';
      for (let i = 1; i < pts.length; i += 2) {
        ctx.globalAlpha = 1 - i / pts.length;
        ctx.beginPath(); ctx.arc(pts[i].x, pts[i].y, 3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // muzzle + pull line
      ctx.strokeStyle = '#f2c94c';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(aim.x, aim.y, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(aim.x, aim.y);
      ctx.lineTo(this.tools.mouse.wx, this.tools.mouse.wy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ghost preview for placement
    if (this.tools.mode !== 'grab' && this.tools.mode !== 'pan' && this.tools.mode !== 'erase' && this.tools.mode !== 'rope' && this.tools.mode !== 'launch') {
      const { x: wx, y: wy } = this.tools.ghostPos();
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#5eead4';
      ctx.fillStyle = 'rgba(94,234,212,0.15)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(wx, wy, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = 1;
      if (this.tools.snap) {
        // crosshair on the snapped grid point
        ctx.strokeStyle = 'rgba(94,234,212,0.7)';
        ctx.beginPath();
        ctx.moveTo(wx - 26, wy); ctx.lineTo(wx + 26, wy);
        ctx.moveTo(wx, wy - 26); ctx.lineTo(wx, wy + 26);
        ctx.stroke();
      }
    }
    if (this.tools.ropeStart) {
      ctx.strokeStyle = '#f2c94c';
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(this.tools.ropeStart.x, this.tools.ropeStart.y);
      ctx.lineTo(this.tools.mouse.wx, this.tools.mouse.wy);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // paused / build veil (never in staged screenshots)
    if (!this.playing && !this.shotMode) {
      ctx.fillStyle = this.mode === 'build' ? 'rgba(10,14,20,0.12)' : 'rgba(10,14,20,0.25)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.mode === 'build' ? 'BUILD MODE — drag, rotate and scale parts; press Simulate to run' : 'PAUSED', w / 2, 84);
    }
  }

  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    let dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.hitstop > 0) {
      // micro-freeze after a hard impact: hold the frame, keep rendering
      this.hitstop -= dt;
    } else if (this.playing) {
      this.acc += dt * (this.slowMo ? 0.25 : 1);
      while (this.acc >= FIXED) {
        this.simulate(FIXED);
        this.acc -= FIXED;
      }
    }
    this.frame++;
    this.render();
  }
}

const canvas = document.getElementById('game');
const game = new Game(canvas);
buildUI(game);
refreshToolButtons(game);
game.updateChallengePanel();
applyShot(game);
requestAnimationFrame(t => game.loop(t));

// exposed for automated play-testing
window.__atelier = game;
