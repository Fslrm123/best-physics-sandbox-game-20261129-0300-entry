// main.js — Gravity Atelier game loop: fixed-step simulation, mode
// management (sandbox / challenges), screen shake, impact feedback and
// the render pass.

import { World } from './physics.js';
import { Particles, drawBackdrop, drawBody, drawField, drawRope } from './render.js';
import { Camera, Tools } from './tools.js';
import { buildPreset, serializeScene, loadScene, PARTS } from './scenes.js';
import { CHALLENGES, starsFor } from './challenges.js';
import { buildUI, refreshToolButtons, setStatus, showWin } from './ui.js';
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
    this.slowMo = false;
    this.muted = false;
    this.shake = 0;
    this.acc = 0;
    this.last = performance.now();
    this.challenge = null; // {def, state, t0, partsUsed, done}
    this.partsPlaced = 0;
    this.frame = 0;

    this.tools = new Tools(this.world, this.cam, canvas, {
      onChange: () => {},
      onSpawn: () => { this.partsPlaced++; },
    });

    this.world.onImpact = (body, strength, x, y) => {
      body.flash = Math.min(1, strength / 12);
      if (strength > 3) this.particles.dust(x, y, strength);
      if (strength > 5) sfxThud(strength);
      if (body.kind === 'spring') sfxBoing();
    };
    this.world.onExplode = (x, y) => {
      this.particles.explosion(x, y);
      this.shake = Math.min(18, this.shake + 10);
      sfxExplode();
    };

    buildPreset(this.world, 'marble');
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
  togglePlay() { this.playing = !this.playing; refreshToolButtons(this); }
  toggleSlow() { this.slowMo = !this.slowMo; refreshToolButtons(this); }
  toggleMute() { this.muted = !this.muted; setMuted(this.muted); refreshToolButtons(this); }
  stepOnce() { this.playing = false; this.simulate(FIXED); refreshToolButtons(this); }
  setTool(key) { this.tools.mode = key; refreshToolButtons(this); }

  loadPreset(key) {
    this.tools.snapshot();
    buildPreset(this.world, key);
    this.challenge = null;
    this.partsPlaced = 0;
    setStatus(`Loaded scene: ${key}. Press play and watch it run.`);
    refreshToolButtons(this);
    this.updateChallengePanel();
  }

  clearScene() {
    this.tools.snapshot();
    this.world.clear();
    this.challenge = null;
    this.partsPlaced = 0;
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
    this.playing = true;
    setStatus(`Challenge: ${def.title}. The clock is running.`);
    refreshToolButtons(this);
    this.updateChallengePanel();
  }

  saveScene() {
    localStorage.setItem('gravity-atelier-scene', serializeScene(this.world));
    setStatus('Scene saved to this browser.');
  }
  loadSavedScene() {
    const json = localStorage.getItem('gravity-atelier-scene');
    if (json && loadScene(this.world, json)) { this.challenge = null; setStatus('Saved scene loaded.'); }
    else setStatus('No saved scene found in this browser.');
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
        if (loadScene(this.world, text)) { this.challenge = null; setStatus('Scene imported.'); }
        else setStatus('That file was not a Gravity Atelier scene.');
        refreshToolButtons(this);
        this.updateChallengePanel();
      });
    };
    input.click();
  }

  updateChallengePanel() {
    const brief = document.getElementById('challenge-brief');
    if (!brief) return;
    if (this.challenge) {
      brief.textContent = this.challenge.def.brief;
    } else {
      brief.textContent = 'Pick a challenge, or build freely in the sandbox. Parts you place during a challenge count against your star rating.';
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

    if (this.challenge && !this.challenge.done) {
      const ch = this.challenge;
      ch.partsUsed = this.partsPlaced;
      if (ch.def.check(this.world, ch.state)) {
        ch.done = true;
        const seconds = this.world.time - ch.t0;
        const stars = starsFor(ch.def, seconds, ch.partsUsed);
        showWin(ch.def.title, stars, seconds);
        sfxWin();
        this.particles.burst(this.cam.x, this.cam.y - 100, 60, '#f2c94c', 300, 1.2, 4, 200);
        const starEl = document.getElementById('ch-stars');
        if (starEl) starEl.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
        setStatus(`${ch.def.title} complete in ${seconds.toFixed(1)}s with ${ch.partsUsed} parts.`);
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
    for (const b of world.bodies) drawBody(ctx, b, this.tools.selected === b);
    this.particles.draw(ctx);

    // ghost preview for placement
    if (this.tools.mode !== 'grab' && this.tools.mode !== 'pan' && this.tools.mode !== 'erase' && this.tools.mode !== 'rope') {
      const { wx, wy } = this.tools.mouse;
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#5eead4';
      ctx.fillStyle = 'rgba(94,234,212,0.15)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(wx, wy, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = 1;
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

    // paused veil (never in staged screenshots)
    if (!this.playing && !this.shotMode) {
      ctx.fillStyle = 'rgba(10,14,20,0.25)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED — build mode', w / 2, 84);
    }
  }

  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    let dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.playing) {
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
