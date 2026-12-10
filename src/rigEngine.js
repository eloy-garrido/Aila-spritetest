import {
  BASE_WIDTH,
  BASE_HEIGHT,
  DEFAULT_PIVOTS,
  DEFAULT_PARAMS,
  EMOTION_PRESETS,
  OUTFITS,
} from './config.js';
import { HairPendulumSystem } from './hairPhysics.js';
import { ParticleSystem } from './particles.js';

// Bend pivots for the single hair layers: everything above stays rigid, tips sway below
const BACK_HAIR_BEND_PIVOT = { x: 785, y: 520 };
const FRONT_HAIR_BEND_PIVOT = { x: 785, y: 420 };

function damp(current, target, speed, dt) {
  return current + (target - current) * (1 - Math.exp(-speed * dt));
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

// Level-3 pose sequence timing (seconds per frame going in / coming out) and blend fraction
// Seconds spent going from each frame to the next one (entering level 3). Slow-in / slow-out
// like hand-drawn animation: a beat of anticipation, quick middle frames, then the collar settles.
const POSE_STEP_TIME = {
  rig: 0.14,
  pose_shy_t0: 0.11,
  pose_shy_t1: 0.085,
  pose_shy_t1b: 0.075,
  pose_shy_t2: 0.08,
  pose_shy_t3: 0.085,
  pose_shy_t3b: 0.09,
};
const POSE_STEP_DEFAULT = 0.09;
const POSE_EXIT_SLOWDOWN = 1.2; // lowering the collar again is a bit calmer
const POSE_BLEND = 0.45;
// Collar-over-mouth step (t4 -> level 3): same arms, so it is a long smooth cross-fade instead of a cut
const POSE_SOFT_STEP = 0.26;
// Outfit change: cross-fade length (seconds)
const OUTFIT_FADE = 0.55;

// Negar (expressive "mm-mm", no head turn). Phases are fractions of the gesture duration.
const SHAKE_EYES_CLOSED = [0.06, 0.52]; // eyes shut (half-lidded just before/after)
const SHAKE_FACE = [0.04, 0.88]; // furrowed brows + pressed lips
// Side glance starts only once the eyes are fully open: the closed/half-lid frames are static
// images with centred irises, so moving the iris while they show makes it pop on opening.
const SHAKE_GLANCE = [0.6, 0.7, 0.84, 1.0];

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// 0 -> 1 between a..b, holds, 1 -> 0 between c..d
function windowEnv(x, a, b, c, d) {
  return smoothstep(a, b, x) * (1 - smoothstep(c, d, x));
}

export class RigEngine {
  constructor(canvas, assets, lipSync, onFpsUpdate, onPivotChange) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.assets = assets;
    this.lipSync = lipSync;
    this.onFpsUpdate = onFpsUpdate;
    this.onPivotChange = onPivotChange;

    // Offscreen buffer for clipping moving iris + catchlights inside eye sockets
    this.eyeBuffer = document.createElement('canvas');
    this.eyeBuffer.width = 480;
    this.eyeBuffer.height = 220;
    this.eyeCtx = this.eyeBuffer.getContext('2d');
    this.eyeBox = { x: 540, y: 460, w: 480, h: 220 };

    this.params = { ...DEFAULT_PARAMS };
    this.pivots = structuredClone(DEFAULT_PIVOTS);
    this.hairPhysics = new HairPendulumSystem();
    this.particles = new ParticleSystem();
    this.pivotEditMode = false;
    this.draggingPivotKey = null;

    this.pointerTarget = { x: 0, y: 0 };
    this.lastPointerMoveTime = performance.now() / 1000;
    this.lastModelPt = { x: 0, y: 0 };

    // Autonomous Idle Gaze
    this.idleGaze = { x: 0, y: 0, nextSwitch: 4.5 };


    // Interactivity states (Headpat, Poke, Butterfly excitement)
    this.headpat = { energy: 0, lastBurst: 0 };
    this.pokeBlushUntil = 0;
    this.butterflyExciteUntil = 0;
    // Body touch (bust / abdomen / legs) -> embarrassed levels 1..3 (click = +1 step, hold = keeps rising)
    this.shy = { meter: 0, lastTouch: -10, lastBurst: 0 };
    // While hiding at level 3 she peeks at the viewer now and then
    this.shyLook = { until: 0, next: 0 };
    // Active press: { kind: 'head' | 'body', pt } while the mouse button is held on her
    this.press = null;


    // Outfit cross-fade: the previous outfit stays under the new one while it fades in
    this.outfitFade = { from: null, start: -10 };
    // In a revealing outfit she fidgets now and then (nervous blink + small flinch)
    this.outfitFidgetAt = 0;

    // Animated Quick Gestures ('nod', 'shake', 'wink')
    this.gesture = { type: null, startTime: 0, duration: 0 };

    // Smooth mouth cross-fade state
    this.mouthFade = { currentImg: null, prevImg: null, alpha: 1 };

    this.state = {
      headX: 0,
      headY: 0,
      headRot: 0,
      headPitch: 0, // 2.5D vertical pitch: >0 = nodding/looking down, <0 = looking up
      headYaw: 0,   // 2.5D horizontal yaw: left/right spherical face turn (keeps neck rooted!)
      shyMix1: 0, // embarrassed face overlay opacities (level 1 / level 2)
      shyMix2: 0,
      shyMix3: 0, // level 3: spiral-eyed face + steam + flustered marks over the normal pose
      poseFrame: 0, // level-3 pose sequence position: 0 = layered rig, 1.. = baked frames (fractional = between)
      posePop: 0, // little squash-bounce when the final pose lands
      eyeX: 0,
      eyeY: 0,
      backHairX: 0,
      backHairY: 0,
      backHairRot: 0,
      browY: 0,
      browTilt: 0,
      eyeScaleY: 1,
      irisScale: 1,
      blushAlpha: 0,
      mouthLevel: 0,
      breathY: 0,
    };

    this.blink = {
      nextTime: 2.8,
      progress: 0,
      active: false,
      doubleQueued: false,
    };

    this.rafId = null;
    this.lastTime = performance.now() / 1000;
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.view = { scale: 1, offsetX: 0, offsetY: 0 };

    this._bindEvents();
  }

  triggerGesture(type) {
    const now = performance.now() / 1000;
    const durations = { nod: 0.9, shake: 1.6, wink: 0.9 };
    this.gesture = { type, startTime: now, duration: durations[type] || 0.75, progress: 0 };
    if (type === 'nod') {
      this.hairPhysics.impulseChest(105 * this.params.bodyPhysicsIntensity, 0);
    } else if (type === 'shake') {
      this.blink.active = false;
      this.blink.nextTime = Math.max(this.blink.nextTime, now + 1.8);
    } else if (type === 'wink') {
      this.particles.spawnBurst(896, 535, 6, 'sparkle');
    }
  }

  _shakePhaseIn([a, b]) {
    if (this.gesture.type !== 'shake') return false;
    const gt = this.gesture.progress ?? 0;
    return gt >= a && gt < b;
  }

  _startBlink(progress) {
    this.blink.active = true;
    this.blink.progress = progress;
    this.blink.doubleQueued = false;
  }

  _blinkDuration() {
    return 0.16 / Math.max(0.35, this.params.blinkSpeed);
  }

  /** Outfits that have their layers loaded ('default' is always available) */
  availableOutfits() {
    return OUTFITS.filter((o) => o.id === 'default' || this.assets[`outfit_${o.id}_body`]);
  }

  _outfitId(id = this.params.outfit) {
    return id !== 'default' && this.assets[`outfit_${id}_body`] ? id : 'default';
  }

  /**
   * Change outfit with a cross-fade and a little reaction (sparkles, bounce; she gets flustered
   * when the new outfit is revealing).
   */
  setOutfit(id) {
    const outfit = OUTFITS.find((o) => o.id === id);
    if (!outfit || this._outfitId(id) !== id) return false;
    const prev = this._outfitId();
    if (prev === id) return true;
    const now = performance.now() / 1000;
    this.outfitFade = { from: prev, start: now };
    this.params.outfit = id;
    // Sparkle swirl down the body
    for (const [x, y] of [[780, 1150], [640, 1500], [930, 1520], [700, 1950], [880, 2150]]) {
      this.particles.spawnBurst(x, y, 4, Math.random() < 0.35 ? 'butterfly' : 'sparkle');
    }
    const k = this.params.bodyPhysicsIntensity;
    this.hairPhysics.impulseChest(70 * k, (Math.random() - 0.5) * 30 * k);
    if (outfit.shy) {
      const before = this.getShyLevel();
      this.shy.meter = clamp(Math.max(this.shy.meter, 1.1), 0, 3.4);
      this.shy.lastTouch = now;
      this._shyFlinch(before);
    } else {
      this.shy.meter = Math.min(this.shy.meter, 0.6);
    }
    return true;
  }

  // 0..1 progress of the current outfit cross-fade (1 = done)
  _outfitFadeW(now) {
    if (!this.outfitFade.from) return 1;
    const t = clamp((now - this.outfitFade.start) / OUTFIT_FADE, 0, 1);
    if (t >= 1) this.outfitFade.from = null;
    return t * t * (3 - 2 * t);
  }

  resetConfig() {
    this.params = { ...DEFAULT_PARAMS };
    this.pivots = structuredClone(DEFAULT_PIVOTS);
  }

  _bindEvents() {
    window.addEventListener('pointermove', (e) => {
      const now = performance.now() / 1000;
      this.lastPointerMoveTime = now;

      if (this.draggingPivotKey) {
        this._dragPivot(e.clientX, e.clientY);
        return;
      }

      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      this.pointerTarget.x = clamp(nx, -1, 1);
      this.pointerTarget.y = clamp(ny, -1, 1);

      // Touch interactions only happen while the button is held (see pointerdown / _updatePress)
      if (!this.pivotEditMode) {
        const pt = this._clientToModel(e.clientX, e.clientY);
        if (this.press) {
          const moved = Math.hypot(pt.x - this.press.pt.x, pt.y - this.press.pt.y);
          const kind = this._getTouchKind(pt);
          if (kind) this.press.kind = kind;
          // Dragging while pressing on the head counts as extra petting
          if (this.press.kind === 'head' && kind === 'head' && moved < 160) {
            this.headpat.energy = clamp(this.headpat.energy + moved * 0.0025, 0, 1.35);
          }
          this.press.pt = pt;
          this.press.inside = !!kind;
        }
        this.lastModelPt = pt;
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      const pt = this._clientToModel(e.clientX, e.clientY);
      const now = performance.now() / 1000;

      if (this.pivotEditMode) {
        let bestKey = null;
        let bestDist = 52;
        for (const [key, p] of Object.entries(this.pivots)) {
          const d = Math.hypot(pt.x - p.x, pt.y - p.y);
          if (d < bestDist) {
            bestDist = d;
            bestKey = key;
          }
        }
        if (bestKey) {
          this.draggingPivotKey = bestKey;
          this.canvas.setPointerCapture(e.pointerId);
        }
        return;
      }

      // Interactive click zones when not editing pivots:
      const zone = this.getInteractionZone(pt);

      // 1. Purple butterfly hair ornament -> flutter + butterfly sparkles!
      if (zone === 'butterfly') {
        const bf = this.pivots.accessory_butterfly || { x: 1008, y: 274 };
        this.butterflyExciteUntil = now + 1.8;
        this.hairPhysics.impulseButterfly(0.55);
        this.particles.spawnBurst(bf.x, bf.y, 9, 'butterfly');
        return;
      }

      // 2. Cheek poke -> brief bashful reaction!
      if (zone === 'cheek') {
        const leftCheek = pt.x < 780;
        this.pokeBlushUntil = now + 2.2;
        this.particles.spawnBurst(pt.x, pt.y, 6, 'heart');
        this.hairPhysics.impulseChest(30, leftCheek ? 20 : -20);
        return;
      }

      // 3. Head pat (click or hold on her crown) / body touch (bust, abdomen, legs) -> embarrassed
      const kind = zone === 'head' || zone === 'body' ? zone : null;
      if (kind === 'head') {
        this.headpat.energy = clamp(this.headpat.energy + 0.45, 0, 1.35);
        this.headpat.lastBurst = now;
        this.particles.spawnBurst(pt.x, pt.y - 10, 4, Math.random() < 0.4 ? 'butterfly' : 'heart');
        // Petting her head calms her down
        this.shy.meter = Math.max(0, this.shy.meter - 0.5);
      } else if (kind === 'body') {
        this._bodyTouchClick(pt, now);
      }
      if (kind) {
        this.press = { kind, pt, inside: true };
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic / already released pointer */
        }
      }
    });

    window.addEventListener('pointercancel', () => {
      this.press = null;
    });

    window.addEventListener('pointerup', () => {
      this.press = null;
      if (this.draggingPivotKey && this.onPivotChange) {
        this.onPivotChange();
      }
      this.draggingPivotKey = null;
    });

    window.addEventListener('resize', () => this._resizeCanvas());
    this._resizeCanvas();
  }

  _resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  }

  _clientToModel(clientX, clientY) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const cx = (clientX - rect.left) * dpr;
    const cy = (clientY - rect.top) * dpr;
    return {
      x: (cx - this.view.offsetX) / this.view.scale,
      y: (cy - this.view.offsetY) / this.view.scale,
    };
  }

  // Returns 'bust' | 'abdomen' | 'legs' | null for a point in model space.
  _getBodyZone(pt) {
    const { x, y } = pt;
    if (x >= 500 && x <= 1100 && y >= 1000 && y < 1370) return 'bust';
    if (x >= 560 && x <= 1040 && y >= 1370 && y < 1800) return 'abdomen';
    if (x >= 330 && x <= 1170 && y >= 1800 && y <= BASE_HEIGHT) return 'legs';
    return null;
  }

  // Which interactive part of Aila is under a model-space point (same priority as pointerdown):
  // 'butterfly' | 'cheek' | 'head' | 'body' | null. Also used by the hand cursor to pick its pose.
  getInteractionZone(pt) {
    const bf = this.pivots.accessory_butterfly || { x: 1008, y: 274 };
    if (Math.hypot(pt.x - bf.x, pt.y - bf.y) < 88) return 'butterfly';
    if (Math.hypot(pt.x - 660, pt.y - 635) < 62 || Math.hypot(pt.x - 900, pt.y - 605) < 62) return 'cheek';
    return this._getTouchKind(pt);
  }

  _getTouchKind(pt) {
    if (pt.x >= 520 && pt.x <= 980 && pt.y >= 110 && pt.y <= 355) return 'head';
    return this._getBodyZone(pt) ? 'body' : null;
  }

  // Wearing a revealing outfit keeps her a little embarrassed (level 1) the whole time
  _outfitIsShy() {
    return !!OUTFITS.find((o) => o.id === this._outfitId())?.shy;
  }

  // Discrete embarrassment level from the meter: 0 none, 1 blush, 2 teary, 3 hides behind collar
  // (includeOutfit = false ignores the constant blush from a revealing outfit)
  getShyLevel(includeOutfit = true) {
    const m = this.shy.meter;
    // Level 3 only swaps the face and adds steam around the head, so it works with every outfit
    const allow3 = this.params.shyLevel3Enabled && this.assets.face_embarrassed3;
    let lvl = 0;
    if (m >= 2.6 && allow3) lvl = 3;
    else if (m >= 1.6) lvl = 2;
    else if (m > 0.05) lvl = 1;
    // Level picked in the calibration panel ('embarrassed' / 'embarrassed2' / 'embarrassed3')
    let manual = { embarrassed: 1, embarrassed2: 2, embarrassed3: 3 }[this.params.emotion] || 0;
    if (manual === 3 && !allow3) manual = 2;
    if (includeOutfit && this._outfitIsShy()) lvl = Math.max(lvl, 1);
    return Math.max(lvl, manual);
  }

  _bodyTouchClick(pt, now) {
    const before = this.getShyLevel();
    // Each click pushes her one step further (first click -> level 1)
    this.shy.meter = clamp(Math.max(this.shy.meter + 0.8, 1.0), 0, 3.4);
    this.shy.lastTouch = now;
    // Being touched there cancels the happy headpat mood
    this.headpat.energy = Math.min(this.headpat.energy, 0.3);
    this.shy.lastBurst = now;
    this.particles.spawnBurst(pt.x, pt.y, 5, 'sparkle');
    this._shyFlinch(before);
  }

  _shyFlinch(prevLevel) {
    const lvl = this.getShyLevel();
    const k = this.params.bodyPhysicsIntensity;
    this.hairPhysics.impulseChest((lvl > prevLevel ? 55 : 35) * k, (Math.random() - 0.5) * 30 * k);
    if (lvl > prevLevel && lvl >= 2) this._startBlink(0); // flustered blink on level up
  }

  // Called every frame: holding the button keeps the interaction going
  _updatePress(now, dt) {
    const p = this.press;
    if (p && p.inside && !this.pivotEditMode) {
      if (p.kind === 'head') {
        this.headpat.energy = clamp(this.headpat.energy + dt * 0.75, 0, 1.35);
        this.shy.meter = Math.max(0, this.shy.meter - dt * 0.5);
        if (this.headpat.energy > 0.45 && now - this.headpat.lastBurst > 0.42) {
          this.headpat.lastBurst = now;
          this.particles.spawnBurst(p.pt.x, p.pt.y - 10, 4, Math.random() < 0.4 ? 'butterfly' : 'heart');
        }
      } else if (p.kind === 'body') {
        const before = this.getShyLevel();
        this.shy.meter = clamp(this.shy.meter + dt * 0.55, 0, 3.4);
        this.shy.lastTouch = now;
        this.headpat.energy = Math.min(this.headpat.energy, 0.3);
        if (this.getShyLevel() !== before) this._shyFlinch(before);
        if (now - this.shy.lastBurst > 0.7) {
          this.shy.lastBurst = now;
          this.particles.spawnBurst(p.pt.x, p.pt.y, 3, 'sparkle');
        }
      }
    }
    // Calm down after a short grace period once she is no longer being touched
    if (!(p && p.kind === 'body') && now - this.shy.lastTouch > 2.2) {
      this.shy.meter = Math.max(0, this.shy.meter - dt * 0.4);
    }
  }

  _dragPivot(clientX, clientY) {
    const pt = this._clientToModel(clientX, clientY);
    this.pivots[this.draggingPivotKey].x = Math.round(clamp(pt.x, 0, BASE_WIDTH));
    this.pivots[this.draggingPivotKey].y = Math.round(clamp(pt.y, 0, BASE_HEIGHT));
  }

  start() {
    if (this.rafId) return;
    if (!this._shyWarmed) {
      this._shyWarmed = true;
      this._warmShyLayers();
    }
    this.lastTime = performance.now() / 1000;
    const loop = () => {
      const now = performance.now() / 1000;
      const dt = Math.min(now - this.lastTime, 0.05);
      this.lastTime = now;

      this._update(now, dt);
      this._render(now);

      this.fpsAccum += dt;
      this.fpsFrames++;
      if (this.fpsAccum >= 0.5) {
        const fps = Math.round(this.fpsFrames / this.fpsAccum);
        if (this.onFpsUpdate) this.onFpsUpdate(fps);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  _getEffectiveEmotion(now) {
    // A head pat can still make her smile through the outfit blush (but not when touched / flustered)
    if (this.getShyLevel(false) === 0 && this._outfitIsShy() && this.headpat.energy > 0.55) return 'happy';
    if (this.getShyLevel() > 0) return 'embarrassed';
    if (this.headpat.energy > 0.55) return 'happy';
    if (now < this.pokeBlushUntil) return 'embarrassed';
    // Panel levels 2 / 3 share the embarrassed preset (level is resolved by getShyLevel)
    if (this.params.emotion === 'embarrassed2' || this.params.emotion === 'embarrassed3') return 'embarrassed';
    return this.params.emotion;
  }

  _update(now, dt) {
    const effectiveEmotion = this._getEffectiveEmotion(now);
    const preset = EMOTION_PRESETS[effectiveEmotion] || EMOTION_PRESETS.neutral;
    const track = this.params.trackingSensitivity;

    // Decay headpat warmth smoothly
    this.headpat.energy = Math.max(0, this.headpat.energy - dt * 0.42);
    this._updatePress(now, dt);

    // Embarrassed level cross-fades (face overlays + level-3 baked pose)
    const shyLevel = this.getShyLevel();
    const emoShy = effectiveEmotion === 'embarrassed' ? 1 : 0;
    this.state.shyMix1 = damp(this.state.shyMix1, shyLevel === 1 || (shyLevel === 0 && emoShy) ? 1 : 0, 9.0, dt);
    this.state.shyMix2 = damp(this.state.shyMix2, shyLevel >= 2 ? 1 : 0, 9.0, dt);
    this.state.shyMix3 = damp(this.state.shyMix3, shyLevel >= 3 ? 1 : 0, 7.0, dt);
    // Level 3: step through the baked frames (rig -> grab jacket -> grab collar -> hide) like
    // limited anime animation: each frame holds, then a very short blend into the next one.
    const lastFrame = this._poseFrames().length - 1;
    const poseTarget = shyLevel === 3 && !this.pivotEditMode ? lastFrame : 0;
    const prevFrame = this.state.poseFrame;
    if (poseTarget > prevFrame) {
      const step = this._poseStepTime(Math.floor(prevFrame));
      this.state.poseFrame = Math.min(poseTarget, prevFrame + dt / step);
    } else if (poseTarget < prevFrame) {
      const step = this._poseStepTime(Math.ceil(prevFrame) - 1) * POSE_EXIT_SLOWDOWN;
      this.state.poseFrame = Math.max(poseTarget, prevFrame - dt / step);
    }
    if (lastFrame > 0 && prevFrame < lastFrame && this.state.poseFrame >= lastFrame) {
      this.state.posePop = 1;
      this.particles.spawnBurst(780, 520, 7, 'sparkle');
    }
    this.state.posePop = Math.max(0, this.state.posePop - dt * 4.5);
    // Level 3: a little sparkle pop when it lands, then she now and then peeks at the viewer
    if (shyLevel === 3) {
      if (!this.shyLook.active) {
        this.shyLook.active = true;
        this.shyLook.next = now + 1.8 + Math.random() * 1.5; // first peek after she settles
        this.particles.spawnBurst(780, 420, 7, 'sparkle');
      } else if (now >= this.shyLook.next) {
        this.shyLook.until = now + 0.9 + Math.random() * 0.8;
        this.shyLook.next = this.shyLook.until + 2.5 + Math.random() * 2.5;
      }
    } else {
      this.shyLook.active = false;
      this.shyLook.until = 0;
    }

    // Nervous fidget while wearing a revealing outfit (only when nothing else is going on)
    if (this._outfitIsShy() && this.getShyLevel(false) === 0 && !this.gesture.type) {
      if (!this.outfitFidgetAt) this.outfitFidgetAt = now + 5 + Math.random() * 4;
      if (now >= this.outfitFidgetAt) {
        this.outfitFidgetAt = now + 7 + Math.random() * 6;
        const k = this.params.bodyPhysicsIntensity;
        this.hairPhysics.impulseChest(28 * k, (Math.random() - 0.5) * 24 * k);
        this._startBlink(0);
        this.particles.spawnBurst(860, 470, 2, 'sparkle');
      }
    } else {
      this.outfitFidgetAt = 0;
    }

    // Autonomous Idle Gaze if pointer idle > 3.5s
    const isIdle = now - this.lastPointerMoveTime > 3.5;
    if (isIdle && now >= this.idleGaze.nextSwitch) {
      const glanceBack = Math.random() < 0.48;
      this.idleGaze.x = glanceBack ? 0 : (Math.random() - 0.5) * 1.1;
      this.idleGaze.y = glanceBack ? 0 : (Math.random() - 0.5) * 0.55;
      this.idleGaze.nextSwitch = now + 1.8 + Math.random() * 2.8;
    }
    const gazeX = isIdle ? this.idleGaze.x : this.pointerTarget.x;
    const gazeY = isIdle ? this.idleGaze.y : this.pointerTarget.y;

    // Animated Quick Gestures (neck-anchored natural 2.5D motion — never detaches from torso!)
    let gestHeadX = 0;
    let gestHeadY = 0;
    let gestHeadRot = 0;
    let gestPitch = 0;
    let gestYaw = 0;
    let eyeLeadX = 0;
    if (this.gesture.type) {
      const gt = (now - this.gesture.startTime) / this.gesture.duration;
      this.gesture.progress = gt;
      if (gt >= 1) {
        this.gesture.type = null;
      } else {
        const env = Math.sin(gt * Math.PI);
        if (this.gesture.type === 'nod') {
          // Warm organic 2.5D double-nod (down-up-down): chin & bangs pitch forward while neck stays rooted!
          const doubleNod = Math.pow(Math.sin(gt * Math.PI * 2.0), 2);
          gestPitch = doubleNod * 1.15 * env;
          gestHeadY = gestPitch * 6.5;
          gestHeadRot = 0.018 * gestPitch;
        } else if (this.gesture.type === 'shake') {
          // Expressive "mm-mm": eyes shut, brows furrow, lips press, head dips with a slight tilt;
          // then the eyes open glancing aside before settling back. (Brows/mouth/eyes in render.)
          const dip = windowEnv(gt, 0.0, 0.18, 0.54, 0.84);
          gestPitch = 0.38 * dip;
          gestHeadY = 5.0 * dip;
          gestHeadRot = -0.03 * dip;
          const aside = windowEnv(gt, ...SHAKE_GLANCE);
          eyeLeadX = -8.0 * aside;
          gestYaw = -0.25 * aside;
        } else if (this.gesture.type === 'wink') {
          gestHeadRot = 0.045 * env;
        }
      }
    }

    // Headpat soft leaning tilt
    const headpatTilt = this.headpat.energy > 0.2 ? 0.04 * Math.min(1, this.headpat.energy) : 0;
    const headpatDipY = this.headpat.energy > 0.2 ? 5 * Math.min(1, this.headpat.energy) : 0;

    // 1. Head tracking (2.5D pitch + yaw + rotation around neck base so neck never detaches)
    const targetPitch = clamp(gazeY * 0.55 * track + gestPitch, -0.7, 1.25);
    const targetYaw = clamp(gazeX * 0.45 * track + gestYaw, -1.35, 1.35);
    const targetHeadX = gazeX * 8.5 * track + gestHeadX;
    const targetHeadY = gazeY * 5.0 * track + gestHeadY + headpatDipY;
    const targetHeadRot = gazeX * 0.055 * track + preset.headTiltBias + gestHeadRot + headpatTilt;

    this.state.headPitch = damp(this.state.headPitch, targetPitch, 9.5, dt);
    this.state.headYaw = damp(this.state.headYaw, targetYaw, 11.0, dt);
    this.state.headX = damp(this.state.headX, targetHeadX, 7.5, dt);
    this.state.headY = damp(this.state.headY, targetHeadY, 7.5, dt);
    this.state.headRot = damp(this.state.headRot, targetHeadRot, 7.0, dt);

    // 2. Eye iris tracking (counters slightly upward during a nod to keep warm eye contact!)
    let eyeTargetX = clamp(gazeX * 9.5 * track + eyeLeadX, -10, 10);
    let eyeTargetY = clamp(
      (gazeY < 0 ? gazeY * 5.0 * track : gazeY * 3.2 * track) - gestPitch * 2.8,
      -5.5,
      3.5
    );
    if (effectiveEmotion === 'thinking' && Math.abs(gazeX) < 0.2) {
      eyeTargetX = -6;
      eyeTargetY = -3.5;
    }
    this.state.eyeX = damp(this.state.eyeX, eyeTargetX, 15.0, dt);
    this.state.eyeY = damp(this.state.eyeY, eyeTargetY, 15.0, dt);

    // 3. Breathing cycle (4s sinusoidal)
    const breathPhase = (now * Math.PI * 2) / 4.0;
    const breath = Math.sin(breathPhase) * this.params.breathingIntensity;
    this.state.breathY = -breath * 12.0;

    // 4. Back hair lag + Unified 2nd-order physics (hair, cloth, crosses, chest soft-body, catchlight jiggle)
    // Back hair follows the skull closely (only a tiny lag) so it never reads as a second head
    this.state.backHairX = damp(this.state.backHairX, this.state.headX, 14.0, dt);
    this.state.backHairY = damp(this.state.backHairY, this.state.headY, 14.0, dt);
    this.state.backHairRot = damp(this.state.backHairRot, this.state.headRot, 14.0, dt);
    this.hairPhysics.update(
      dt,
      now,
      this.state.headX,
      this.state.headY,
      this.state.headRot,
      this.state.breathY,
      this.state.eyeX,
      this.state.eyeY,
      this.params.windIntensity,
      this.params.bodyPhysicsIntensity
    );

    // 5. Emotion interpolation (adds warm slight eye squint during nod!)
    const nodSquint = this.gesture.type === 'nod' ? Math.max(0, this.state.headPitch) * 0.14 : 0;
    this.state.browY = damp(this.state.browY, preset.browY + Math.max(0, this.state.headPitch) * 3.5, 9.0, dt);
    this.state.browTilt = damp(this.state.browTilt, preset.browTilt, 9.0, dt);
    this.state.eyeScaleY = damp(this.state.eyeScaleY, preset.eyeScaleY - nodSquint, 10.0, dt);
    this.state.irisScale = damp(this.state.irisScale, preset.irisScale, 9.0, dt);
    const extraBlush = this.headpat.energy > 0.35 ? 0.22 * Math.min(1, this.headpat.energy) : 0;
    this.state.blushAlpha = damp(this.state.blushAlpha, clamp(preset.blushAlpha + extraBlush, 0, 1), 7.5, dt);

    // 6. Auto-blink
    if (!this.blink.active && now >= this.blink.nextTime) {
      this.blink.active = true;
      this.blink.progress = 0;
      this.blink.doubleQueued = Math.random() < 0.22;
    }
    if (this.blink.active) {
      const blinkDuration = this._blinkDuration();
      this.blink.progress += dt / blinkDuration;
      if (this.blink.progress >= 1) {
        if (this.blink.doubleQueued) {
          this.blink.doubleQueued = false;
          this.blink.progress = 0;
        } else {
          this.blink.active = false;
          this.blink.progress = 0;
          const interval = (2.5 + Math.random() * 3.5) / Math.max(0.4, this.params.blinkSpeed);
          this.blink.nextTime = now + interval;
        }
      }
    }

    // 7. Lip-sync level + Smooth mouth cross-fade
    const rawMouth = this.lipSync.sample(now, this.params.lipSyncSensitivity);
    const speakingFloor =
      effectiveEmotion === 'speaking' &&
      !this.lipSync.micActive &&
      !this.lipSync.simActive &&
      !this.lipSync.ttsActive
        ? 0.28 + 0.22 * Math.sin(now * 9.0)
        : 0;
    this.state.mouthLevel = damp(this.state.mouthLevel, Math.max(rawMouth, speakingFloor), 20.0, dt);

    const targetMouth = this._selectMouthImage(effectiveEmotion);
    // Mantener cada forma de boca un mínimo de tiempo evita el parpadeo entre imágenes
    const mouthHoldOk = now - (this.mouthFade.lastSwitch ?? 0) > 0.06;
    if (targetMouth !== this.mouthFade.currentImg && mouthHoldOk) {
      // Si el fundido anterior no terminó, conservar la boca que más se veía
      if (this.mouthFade.alpha >= 0.5 || !this.mouthFade.prevImg) {
        this.mouthFade.prevImg = this.mouthFade.currentImg;
      }
      this.mouthFade.currentImg = targetMouth;
      this.mouthFade.alpha = 0;
      this.mouthFade.lastSwitch = now;
    }
    this.mouthFade.alpha = Math.min(1, this.mouthFade.alpha + dt / 0.06);

    // 8. Particles update
    this.particles.update(dt, this.params.particlesEnabled);
  }

  _selectMouthImage(effectiveEmotion) {
    const m = this.state.mouthLevel;
    // Histéresis: cuesta más entrar a una forma que mantenerse en ella
    const cur = this.mouthFade.currentImg;
    const isOpen = cur && cur === this.assets.mouth_open;
    const isHalf = cur && cur === this.assets.mouth_half;
    if (m > (isOpen ? 0.42 : 0.55)) return this.assets.mouth_open || this.assets.mouth_closed;
    if (m > (isOpen || isHalf ? 0.13 : 0.18)) return this.assets.mouth_half || this.assets.mouth_closed;
    if (this.gesture.type === 'wink' && this.assets.mouth_happy) return this.assets.mouth_happy;
    if (this._shakePhaseIn(SHAKE_FACE) && this.assets.mouth_shake) return this.assets.mouth_shake;

    const preset = EMOTION_PRESETS[effectiveEmotion] || EMOTION_PRESETS.neutral;
    const modeMap = {
      happy: this.assets.mouth_happy,
      surprised: this.assets.mouth_surprised,
      embarrassed:
        this.getShyLevel() >= 2 && this.assets.mouth_embarrassed2 ? this.assets.mouth_embarrassed2 : this.assets.mouth_embarrassed,
      angry: this.assets.mouth_angry,
      thinking: this.assets.mouth_thinking,
    };
    return modeMap[preset.mouthMode] || this.assets.mouth_closed;
  }

  _getBlinkFactor() {
    if (!this.blink.active) return 0.0;
    return Math.sin(this.blink.progress * Math.PI);
  }

  _render(now) {
    const mainCanvasCtx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    mainCanvasCtx.clearRect(0, 0, cw, ch);

    // Ambient background lavender dust & mini-butterflies
    this.particles.renderAmbient(mainCanvasCtx, cw, ch, this.params.particlesEnabled);

    const scale = Math.min(cw / BASE_WIDTH, ch / BASE_HEIGHT) * 0.96;
    const offsetX = (cw - BASE_WIDTH * scale) * 0.5;
    const offsetY = (ch - BASE_HEIGHT * scale) * 0.5 + ch * 0.02;
    this.view = { scale, offsetX, offsetY };

    const breathPhase = (now * Math.PI * 2) / 4.0;
    const breath = Math.sin(breathPhase) * this.params.breathingIntensity;
    const breathY = this.state.breathY;
    const armBreathPhase = Math.sin(breathPhase - 0.5) * this.params.breathingIntensity;
    const effectiveEmotion = this._getEffectiveEmotion(now);
    const preset = EMOTION_PRESETS[effectiveEmotion] || EMOTION_PRESETS.neutral;

    // Level-3 embarrassment: baked full-body frames. Frame A is drawn solid, frame B fades in
    // on top during the short blend window, so the body never turns see-through.
    const pose = this._poseBlend();
    if (pose.a) {
      this._renderShyPose(mainCanvasCtx, now, pose.a, 1, !pose.b);
      if (pose.b) this._renderShyPose(mainCanvasCtx, now, pose.b, pose.w, true);
      return;
    }
    const ctx = mainCanvasCtx;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // 1. Back Hair (inverted 2.5D pitch & yaw parallax behind neck/ears!)
    const pitch = this.state.headPitch;
    const yaw = this.state.headYaw;
    ctx.save();
    ctx.translate(
      this.pivots.head.x + this.state.backHairX - yaw * 1.5,
      this.pivots.head.y + this.state.backHairY - pitch * 2.0 + breathY * 1.15
    );
    ctx.rotate(this.state.backHairRot);
    ctx.translate(-this.pivots.head.x, -this.pivots.head.y);
    if (this.assets.hair_back_base && this.assets.hair_back_left && this.assets.hair_back_right) {
      // Layered back hair: base + two locks that only bend at the tips (small angles keep the
      // faint duplicate in hair_back_base lined up under the locks)
      ctx.drawImage(this.assets.hair_back_base, 0, 0);
      this._renderHairStrand(ctx, this.assets.hair_back_left, this.pivots.hair_back_left, this.hairPhysics.getAngle('hair_back_left'));
      this._renderHairStrand(ctx, this.assets.hair_back_right, this.pivots.hair_back_right, this.hairPhysics.getAngle('hair_back_right'));
    } else if (this.assets.back_hair) {
      // Fallback: single back-hair layer bent from below the ears
      const backAng = (this.hairPhysics.getAngle('hair_back_left') + this.hairPhysics.getAngle('hair_back_right')) * 0.5;
      this._renderHairStrand(ctx, this.assets.back_hair, BACK_HAIR_BEND_PIVOT, backAng);
    }
    ctx.restore();

    // 2. Body Core + Soft-Body Chest Physics + Swaying Cords + Swaying Lower Jacket Tails
    ctx.save();
    ctx.translate(0, breathY);
    // Subtle breathing torso chest expansion
    const torsoExpand = 1 + breath * 0.0065;
    ctx.translate(820, 1450);
    ctx.scale(torsoExpand, 1 + breath * 0.004);
    ctx.translate(-820, -1450);

    const outfitId = this._outfitId();
    const outfitW = this._outfitFadeW(now);
    const outfitFrom = this.outfitFade.from;
    if (outfitFrom) this._renderBodyGroup(ctx, outfitFrom, breath);
    ctx.globalAlpha = outfitFrom ? outfitW : 1;
    this._renderBodyGroup(ctx, outfitId, breath);
    ctx.globalAlpha = 1;
    ctx.restore();

    // 3. Head Group (true 2.5D pitch foreshortening: face & bangs pitch forward while neck stays rooted!)
    ctx.save();
    ctx.translate(this.pivots.head.x + this.state.headX, this.pivots.head.y + this.state.headY + breathY * 1.15);
    ctx.rotate(this.state.headRot);
    // Subtle vertical foreshortening anchored at neck base when nodding down
    ctx.scale(1, 1 - Math.max(0, pitch) * 0.022);
    ctx.translate(-this.pivots.head.x, -this.pivots.head.y);

    if (this.assets.head_base) {
      ctx.drawImage(this.assets.head_base, 0, 0);
    }

    // Dangling silver cross earring & choker cross
    if (this.assets.earring_cross) {
      this._renderClothPart(ctx, this.assets.earring_cross, this.pivots.earring_cross, this.hairPhysics.getAngle('earring_cross'));
    }
    if (this.assets.choker_cross) {
      this._renderClothPart(ctx, this.assets.choker_cross, this.pivots.choker_cross, this.hairPhysics.getAngle('choker_cross'));
    }

    // Face features (blush, brows, eyes, mouth) get 2.5D spherical pitch + yaw parallax!
    ctx.save();
    ctx.translate(yaw * 13.0, pitch * 8.5);

    // Blush overlay
    const effBlush = clamp(this.state.blushAlpha, 0, 1);
    if (this.assets.blush_intense && effBlush > 0.01) {
      ctx.save();
      ctx.globalAlpha = effBlush;
      ctx.drawImage(this.assets.blush_intense, 0, 0);
      ctx.restore();
    }

    // Eyebrows (furrowed during Negar, angry / embarrassed variants)
    const activeBrows =
      this._shakePhaseIn(SHAKE_FACE) && this.assets.eyebrows_shake
        ? this.assets.eyebrows_shake
        : preset.browMode === 'angry' && this.assets.eyebrows_angry
          ? this.assets.eyebrows_angry
          : preset.browMode === 'embarrassed' && this.assets.eyebrows_embarrassed
            ? this.assets.eyebrows_embarrassed
            : this.assets.eyebrows;
    if (activeBrows) {
      ctx.save();
      ctx.translate(780, 475 + this.state.browY);
      ctx.rotate(this.state.browTilt);
      ctx.translate(-780, -475);
      ctx.drawImage(activeBrows, 0, 0);
      ctx.restore();
    }

    // Embarrassed face overlays (blush, sweat, tears, brows) drawn over the normal features
    const shyLayers = [
      [this.state.shyMix1, this.assets.face_embarrassed, this.assets.eyes_embarrassed],
      [this.state.shyMix2, this.assets.face_embarrassed2, this.assets.eyes_embarrassed2],
    ];
    for (const [mix, faceImg] of shyLayers) {
      if (faceImg && mix > 0.01) {
        ctx.globalAlpha = mix;
        this._drawTrimmed(ctx, faceImg);
        ctx.globalAlpha = 1;
      }
    }

    // Live2D 4-layer Eyes + Catchlight Jiggle + Wink & Shake support
    this._renderEyes(ctx, preset);

    // Teary embarrassed eyes replace the open eyes (blinks still use the normal closed-eye layers)
    if (this._getBlinkFactor() <= 0.28 && this.gesture.type !== 'wink') {
      for (const [mix, , eyesImg] of shyLayers) {
        if (eyesImg && mix > 0.01) {
          ctx.globalAlpha = mix;
          this._drawTrimmed(ctx, eyesImg);
          ctx.globalAlpha = 1;
        }
      }
    }

    // Smooth cross-faded Mouth
    this._renderMouth(ctx);

    // Level 3 face (spiral eyes, deep blush, wavy mouth) over everything on the face, then its
    // own blink (half -> shut) and the occasional peek at the viewer
    if (this.assets.face_embarrassed3 && this.state.shyMix3 > 0.01) {
      const a = this.assets;
      const blink = this._getBlinkFactor();
      let eyes = null;
      if (blink > 0.72 || this.gesture.type === 'wink') eyes = a.eyes_embarrassed3_closed;
      else if (blink > 0.28) eyes = a.eyes_embarrassed3_half;
      else if (now < this.shyLook.until) eyes = a.eyes_embarrassed3_look;
      ctx.globalAlpha = this.state.shyMix3;
      this._drawTrimmed(ctx, a.face_embarrassed3);
      if (eyes) this._drawTrimmed(ctx, eyes);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // Pivoted Front Hair Locks + Anchored Crown (extra 2.5D yaw + forward pitch parallax!)
    ctx.save();
    ctx.translate(yaw * 6.0, pitch * 5.0);
    if (
      this.assets.hair_crown &&
      this.assets.hair_bangs_center &&
      this.assets.hair_side_left &&
      this.assets.hair_side_right
    ) {
      this._renderHairStrand(ctx, this.assets.hair_side_left, this.pivots.hair_side_left, this.hairPhysics.getAngle('hair_side_left'));
      this._renderHairStrand(ctx, this.assets.hair_side_right, this.pivots.hair_side_right, this.hairPhysics.getAngle('hair_side_right'));
      this._renderHairStrand(ctx, this.assets.hair_bangs_center, this.pivots.hair_bangs_center, this.hairPhysics.getAngle('hair_bangs_center'));
      ctx.drawImage(this.assets.hair_crown, 0, 0);
    } else if (this.assets.front_hair) {
      // Fallback: single front-hair layer
      const frontAng = (this.hairPhysics.getAngle('hair_side_left') + this.hairPhysics.getAngle('hair_side_right')) * 0.5;
      this._renderHairStrand(ctx, this.assets.front_hair, FRONT_HAIR_BEND_PIVOT, frontAng);
    }

    // Purple flower hair ornament (same as the original art). Sways with the hair; when clicked it
    // pops and wobbles on its hairpin like a spring, then settles.
    // (Keys still say "butterfly" so saved pivots and the click zone keep working.)
    if (this.assets.accessories) {
      const bfPivot = this.pivots.accessory_butterfly || { x: 1008, y: 274 };
      const bfAng = this.hairPhysics.getAngle('accessory_butterfly');
      const sinceClick = now - (this.butterflyExciteUntil - 1.8);
      const excited = now < this.butterflyExciteUntil;
      const decay = excited ? Math.exp(-sinceClick * 2.6) : 0;
      const wobble = Math.sin(sinceClick * 15.0) * 0.16 * decay;
      const pop = 1 + Math.sin(Math.min(1, sinceClick * 5.0) * Math.PI) * 0.09 * decay;
      const idleSway = Math.sin(now * 1.7) * 0.012 * Math.max(0.35, this.params.windIntensity);
      ctx.save();
      ctx.translate(bfPivot.x, bfPivot.y);
      ctx.rotate(bfAng + wobble + idleSway);
      ctx.scale(pop, pop);
      ctx.translate(-bfPivot.x, -bfPivot.y);
      ctx.drawImage(this.assets.accessories, 0, 0);
      ctx.restore();
    }
    if (this.state.shyMix3 > 0.01) this._renderShySteam(ctx, now, this.state.shyMix3);
    ctx.restore();
    ctx.restore();

    // 4. Arms + Pivoted Hanging Sleeve Ribbons (default outfit only: the other outfits have their
    // bare arms baked into the body layer). Faded along with the outfit change.
    const armsAlpha =
      (outfitId === 'default' ? (outfitFrom ? outfitW : 1) : 0) +
      (outfitFrom === 'default' ? 1 - outfitW : 0);
    if (armsAlpha > 0.01) {
      ctx.globalAlpha = armsAlpha;
      this._renderArmWithRibbon(
        ctx,
        this.assets.arm_left_base || this.assets.arm_left,
        this.assets.arm_left_base ? this.assets.ribbon_left : null,
        this.pivots.arm_left,
        this.pivots.ribbon_left,
        armBreathPhase * 0.016,
        this.hairPhysics.getAngle('ribbon_left') - armBreathPhase * 0.035,
        breathY
      );
      this._renderArmWithRibbon(
        ctx,
        this.assets.arm_right_base || this.assets.arm_right,
        this.assets.arm_right_base ? this.assets.ribbon_right : null,
        this.pivots.arm_right,
        this.pivots.ribbon_right,
        -armBreathPhase * 0.016,
        this.hairPhysics.getAngle('ribbon_right') + armBreathPhase * 0.035,
        breathY
      );
      ctx.globalAlpha = 1;
    }

    // 5. Interactive Burst Sparkles / Butterflies / Hearts
    this.particles.renderBurstsInModelSpace(ctx);

    // 6. Debug Pivot Gizmos
    if (this.pivotEditMode) {
      this._renderPivotGizmos(ctx);
    }

    ctx.restore();

    // First baked frame fading in over the live rig
    if (pose.b) this._renderShyPose(mainCanvasCtx, now, pose.b, pose.w, false);
  }

  // Body group (torso, soft bust, and for the default outfit its cords and jacket tails)
  _renderBodyGroup(ctx, outfitId, breath) {
    if (outfitId !== 'default') {
      ctx.drawImage(this.assets[`outfit_${outfitId}_body`], 0, 0);
      const chest = this.assets[`outfit_${outfitId}_chest`];
      if (chest) this._renderSoftChest(ctx, chest);
      return;
    }
    if (this.assets.body_core && this.assets.jacket_tail_left && this.assets.jacket_tail_right) {
      ctx.drawImage(this.assets.body_core, 0, 0);
      if (this.assets.chest_soft) this._renderSoftChest(ctx, this.assets.chest_soft);

      // Dangling purple jacket drawstrings
      if (this.assets.cord_left) {
        this._renderClothPart(ctx, this.assets.cord_left, this.pivots.cord_left, this.hairPhysics.getAngle('cord_left'));
      }
      if (this.assets.cord_right) {
        this._renderClothPart(ctx, this.assets.cord_right, this.pivots.cord_right, this.hairPhysics.getAngle('cord_right'));
      }

      // Lower jacket tails
      this._renderClothPart(ctx, this.assets.jacket_tail_left, this.pivots.jacket_tail_left, this.hairPhysics.getAngle('jacket_tail_left') - breath * 0.014);
      this._renderClothPart(ctx, this.assets.jacket_tail_right, this.pivots.jacket_tail_right, this.hairPhysics.getAngle('jacket_tail_right') + breath * 0.014);
    } else if (this.assets.body_base) {
      ctx.drawImage(this.assets.body_base, 0, 0);
    }
  }

  // Soft-body bust bounce layer (damped Live2D-style bounce)
  _renderSoftChest(ctx, img) {
    if (this.params.bodyPhysicsIntensity <= 0.01) return;
    const cx = 822;
    const cy = 1245;
    const dx = this.hairPhysics.chest.x;
    const dy = this.hairPhysics.chest.y;
    const squashY = 1 + clamp(dy * 0.0045, -0.045, 0.045);
    const squashX = 1 - clamp(dy * 0.0024, -0.025, 0.025);
    ctx.save();
    ctx.translate(cx + dx, cy + dy);
    ctx.scale(squashX, squashY);
    ctx.translate(-cx, -cy);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  // [null (= live rig), ...baked frames]; frames that are missing are skipped
  _poseFrames() {
    if (!this.assets.pose_embarrassed3) return [null];
    return this._poseFrameKeys().map((k) => (k === 'rig' ? null : this.assets[k]));
  }

  // Asset keys of the level-3 sequence, in order; frames that are missing are skipped
  _poseFrameKeys() {
    if (!this.assets.pose_embarrassed3) return ['rig'];
    const order = ['pose_shy_t0', 'pose_shy_t1', 'pose_shy_t1b', 'pose_shy_t2', 'pose_shy_t3', 'pose_shy_t3b', 'pose_shy_t4'];
    return ['rig', ...order.filter((k) => this.assets[k]), 'pose_embarrassed3'];
  }

  _poseStepTime(i) {
    if (this._isSoftPoseStep(i)) return POSE_SOFT_STEP;
    const key = this._poseFrameKeys()[i];
    return POSE_STEP_TIME[key] ?? POSE_STEP_DEFAULT;
  }

  // Step i -> i+1 where only the collar / face change (arms identical): cross-fade it smoothly
  _isSoftPoseStep(i) {
    const frames = this._poseFrames();
    const a = frames[i];
    return frames[i + 1] === this.assets.pose_embarrassed3 && a === this.assets.pose_shy_t4;
  }

  _poseBlend() {
    const frames = this._poseFrames();
    const last = frames.length - 1;
    const pf = clamp(this.state.poseFrame, 0, last);
    let i = Math.floor(pf);
    let t = pf - i;
    if (i >= last) {
      i = last;
      t = 0;
    }
    // Hold the frame for most of its time, blend only in the last POSE_BLEND fraction
    // (the collar step blends over its whole duration)
    const blend = this._isSoftPoseStep(i) ? 1 : POSE_BLEND;
    const u = clamp((t - (1 - blend)) / blend, 0, 1);
    const w = u * u * (3 - 2 * u);
    return { a: frames[i], b: w > 0 ? frames[i + 1] : null, w };
  }

  // Baked pose frame. Uses the same breathing transform as the rig's torso so cuts don't jump,
  // plus a flustered tremble that grows as she hides and a squash-bounce when the pose lands.
  // Level-3 steam puffs and flustered marks around the head (model space, moves with the head).
  // Each steam cloud is drawn twice, half a cycle apart, drifting outward while it grows and fades,
  // so it reads as a continuous puffing stream. The marks bounce in place.
  _renderShySteam(ctx, now, mix) {
    const a = this.assets;
    const puffs = [
      [a.steam3_left, 600, 730, -1, 0],
      [a.steam3_right, 1035, 640, 1, 0.37],
    ];
    for (const [img, ox, oy, dir, off] of puffs) {
      if (!img) continue;
      for (let k = 0; k < 2; k++) {
        const p = (now / 2.4 + off + k * 0.5) % 1;
        const s = 0.82 + p * 0.32;
        ctx.save();
        ctx.globalAlpha = mix * Math.sin(p * Math.PI) * 0.78;
        ctx.translate(ox + dir * p * 46, oy - p * 26);
        ctx.scale(s, s);
        ctx.translate(-ox, -oy);
        this._drawTrimmed(ctx, img);
        ctx.restore();
      }
    }
    const marks = [
      [a.marks3_left, 390, 447, 0],
      [a.marks3_right, 1170, 370, 1.7],
    ];
    for (const [img, cx, cy, ph] of marks) {
      if (!img) continue;
      const t = now * 7.5 + ph;
      const s = 1 + Math.sin(t) * 0.09;
      ctx.save();
      ctx.globalAlpha = mix;
      ctx.translate(cx, cy - Math.abs(Math.sin(t)) * 6);
      ctx.rotate(Math.sin(t * 0.5) * 0.06);
      ctx.scale(s, s);
      ctx.translate(-cx, -cy);
      this._drawTrimmed(ctx, img);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  _renderShyPose(ctx, now, img, alpha, drawBursts) {
    if (!img) return;
    // Level-3 eye variants: blink (half -> shut -> half, normal auto-blink timing) and peeking at the viewer
    if (img === this.assets.pose_embarrassed3) {
      const blink = this._getBlinkFactor();
      const a = this.assets;
      if (blink > 0.72 && a.pose_embarrassed3_blink) img = a.pose_embarrassed3_blink;
      else if (blink > 0.28 && a.pose_embarrassed3_half) img = a.pose_embarrassed3_half;
      else if (blink > 0.28 && a.pose_embarrassed3_blink) img = a.pose_embarrassed3_blink;
      else if (now < this.shyLook.until && a.pose_embarrassed3_look) img = a.pose_embarrassed3_look;
    }
    const { scale, offsetX, offsetY } = this.view;
    const breath = Math.sin((now * Math.PI * 2) / 4.0) * this.params.breathingIntensity;
    const depth = clamp(this.state.poseFrame / Math.max(1, this._poseFrames().length - 1), 0, 1);
    const tremble = (Math.sin(now * 23.0) * 0.9 + Math.sin(now * 37.0) * 0.5) * depth;
    const pop = this.state.posePop;
    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    ctx.translate(tremble, this.state.breathY);
    ctx.translate(820, 1450);
    ctx.scale(1 + breath * 0.0065, 1 + breath * 0.004);
    ctx.translate(-820, -1450);
    if (pop > 0) {
      // Shrink in a little (shoulders up) then settle, anchored at the feet
      const k = Math.sin(pop * Math.PI) * 0.018;
      ctx.translate(780, 2720);
      ctx.scale(1 + k * 0.5, 1 - k);
      ctx.translate(-780, -2720);
    }
    ctx.drawImage(img, 0, 0);
    ctx.globalAlpha = 1;
    if (drawBursts) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);
      this.particles.renderBurstsInModelSpace(ctx);
    }
    ctx.restore();
  }

  /**
   * Draws a hair lock as a bending strip instead of a rigid rotation: everything above the
   * pivot stays glued to the scalp and the horizontal offset grows quadratically toward the
   * tips, so the lock never detaches or fans out away from the head.
   */
  _renderHairStrand(ctx, img, pivot, angle) {
    if (!img || !pivot) return;
    const box = this._getAlphaBox(img);
    if (!box || Math.abs(angle) < 0.0005) {
      ctx.drawImage(img, 0, 0);
      return;
    }
    const top = Math.max(box.y0, pivot.y);
    const len = Math.max(1, box.y1 - pivot.y);
    const maxShift = Math.ceil(Math.abs(Math.sin(angle)) * len) + 2;
    const w = box.x1 - box.x0;
    const h = box.y1 - box.y0;

    // Compose the bent lock 1:1 in a scratch canvas (pixel-aligned bands => no seams),
    // then draw it once with the current (scaled) transform.
    if (!this._strandBuffers) this._strandBuffers = new Map();
    let buf = this._strandBuffers.get(img);
    const bw = w + maxShift * 2;
    if (!buf || buf.width < bw || buf.height !== h) {
      buf = document.createElement('canvas');
      buf.width = w + Math.ceil(len * 0.25) * 2 + 4;
      buf.height = h;
      this._strandBuffers.set(img, buf);
    }
    const pad = (buf.width - w) / 2;
    const g = buf.getContext('2d');
    g.clearRect(0, 0, buf.width, buf.height);
    // Rigid part above the pivot (roots stay glued to the scalp)
    if (top > box.y0) {
      g.drawImage(img, box.x0, box.y0, w, top - box.y0, pad, 0, w, top - box.y0);
    }
    const band = 4;
    for (let y = top; y < box.y1; y += band) {
      const bh = Math.min(band, box.y1 - y);
      const t = (y + bh * 0.5 - pivot.y) / len;
      const dx = Math.sin(angle) * len * t * t;
      g.drawImage(img, box.x0, y, w, bh, pad + dx, y - box.y0, w, bh);
    }
    ctx.drawImage(buf, box.x0 - pad, box.y0);
  }

  // Full-canvas overlays that are mostly transparent (shy faces, steam, marks) are cut down to the
  // part that has pixels, once, so each frame only blends that small rectangle.
  _trimmed(img) {
    if (!this._trimCache) this._trimCache = new Map();
    let t = this._trimCache.get(img);
    if (t === undefined) {
      const box = this._getAlphaBox(img);
      t = null;
      if (box) {
        const c = document.createElement('canvas');
        c.width = box.x1 - box.x0;
        c.height = box.y1 - box.y0;
        c.getContext('2d').drawImage(img, box.x0, box.y0, c.width, c.height, 0, 0, c.width, c.height);
        t = { canvas: c, x: box.x0, y: box.y0 };
      }
      this._trimCache.set(img, t);
    }
    return t;
  }

  _drawTrimmed(ctx, img) {
    const t = this._trimmed(img);
    if (t) ctx.drawImage(t.canvas, t.x, t.y);
  }

  // Trim the shy overlays in idle time after startup, so entering a shy level never stalls a frame
  _warmShyLayers() {
    const keys = [
      'face_embarrassed', 'eyes_embarrassed', 'face_embarrassed2', 'eyes_embarrassed2',
      'face_embarrassed3', 'eyes_embarrassed3_half', 'eyes_embarrassed3_closed', 'eyes_embarrassed3_look',
      'steam3_left', 'steam3_right', 'marks3_left', 'marks3_right',
    ].filter((k) => this.assets[k]);
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 60));
    const next = () => {
      const k = keys.shift();
      if (!k) return;
      this._trimmed(this.assets[k]);
      idle(next);
    };
    idle(next);
  }

  _getAlphaBox(img) {
    if (!this._alphaBoxes) this._alphaBoxes = new Map();
    if (this._alphaBoxes.has(img)) return this._alphaBoxes.get(img);
    let box = null;
    try {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y += 2) {
        const row = y * c.width * 4;
        for (let x = 0; x < c.width; x += 2) {
          if (data[row + x * 4 + 3] > 4) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 >= 0) box = { x0: Math.max(0, x0 - 2), y0: Math.max(0, y0 - 2), x1: Math.min(c.width, x1 + 3), y1: Math.min(c.height, y1 + 3) };
    } catch {
      box = null;
    }
    this._alphaBoxes.set(img, box);
    return box;
  }

  _renderClothPart(ctx, img, pivot, angle) {
    if (!img || !pivot) return;
    ctx.save();
    ctx.translate(pivot.x, pivot.y);
    ctx.rotate(angle);
    ctx.transform(1, 0, -angle * 0.2, 1, 0, 0);
    ctx.translate(-pivot.x, -pivot.y);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  _renderArmWithRibbon(ctx, armImg, ribbonImg, armPivot, ribbonPivot, armAngle, ribbonAngle, breathY) {
    if (!armImg) return;
    ctx.save();
    ctx.translate(armPivot.x, armPivot.y + breathY);
    ctx.rotate(armAngle);
    ctx.translate(-armPivot.x, -armPivot.y);
    ctx.drawImage(armImg, 0, 0);
    if (ribbonImg && ribbonPivot) {
      this._renderClothPart(ctx, ribbonImg, ribbonPivot, ribbonAngle);
    }
    ctx.restore();
  }

  _renderEyes(ctx, preset) {
    const blink = this._getBlinkFactor();
    const eyeCenterY = 558;
    const isWinking = this.gesture.type === 'wink';

    // Negar: half-lidded -> shut -> half-lidded around SHAKE_EYES_CLOSED
    if (this.gesture.type === 'shake') {
      const [c0, c1] = SHAKE_EYES_CLOSED;
      const gt = this.gesture.progress;
      if (gt >= c0 && gt < c1 && (this.assets.eyes_shake || this.assets.eyes_closed)) {
        ctx.drawImage(this.assets.eyes_shake || this.assets.eyes_closed, 0, 0);
        return;
      }
      if (((gt >= c0 - 0.04 && gt < c0) || (gt >= c1 && gt < c1 + 0.05)) && this.assets.eyes_half) {
        ctx.drawImage(this.assets.eyes_half, 0, 0);
        return;
      }
    }

    // Full blink (skipped during wink so the open winking eye stays open!)
    if (!isWinking && blink > 0.72) {
      if (this.assets.eyes_closed) ctx.drawImage(this.assets.eyes_closed, 0, 0);
      return;
    }
    if (!isWinking && blink > 0.28) {
      if (this.assets.eyes_half) ctx.drawImage(this.assets.eyes_half, 0, 0);
      return;
    }

    // Live2D 4-layer stack (plus Wink split: viewer's right eye winks cleanly with eye_wink_right.png while left eye stays open!)
    if (this.assets.eyes_sclera && this.assets.eyes_iris && this.assets.eyes_mask && this.assets.eyes_lashes) {
      if (isWinking) {
        if (this.assets.eye_wink_right) {
          ctx.drawImage(this.assets.eye_wink_right, 0, 0);
        } else if (this.assets.eyes_happy) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(780, 440, 260, 250);
          ctx.clip();
          ctx.drawImage(this.assets.eyes_happy, 0, 0);
          ctx.restore();
        }
      }

      ctx.save();
      if (isWinking) {
        // Clip open eye stack to viewer's left eye only (x < 780)
        ctx.beginPath();
        ctx.rect(520, 440, 260, 250);
        ctx.clip();
      }
      ctx.translate(0, eyeCenterY);
      ctx.scale(1, this.state.eyeScaleY);
      ctx.translate(0, -eyeCenterY);

      // Layer 1: Shaded sclera
      ctx.drawImage(this.assets.eyes_sclera, 0, 0);

      // Layer 2: Clipped moving irises + spring-jiggling catchlights!
      const b = this.eyeBox;
      const ectx = this.eyeCtx;
      ectx.clearRect(0, 0, b.w, b.h);
      ectx.globalCompositeOperation = 'source-over';

      const sphereScaleX = this.state.irisScale * (1 - Math.abs(this.state.eyeX) * 0.005);
      const sphereArcY = -Math.abs(this.state.eyeX) * 0.06;
      const halfW = Math.floor(b.w / 2);
      const eyes = [
        { cx: 677 - b.x, cy: 581 - b.y, sx: 0, sw: halfW },
        { cx: 884 - b.x, cy: 540 - b.y, sx: halfW, sw: b.w - halfW },
      ];
      for (const eye of eyes) {
        ectx.save();
        ectx.translate(eye.cx + this.state.eyeX, eye.cy + this.state.eyeY + sphereArcY);
        ectx.scale(sphereScaleX, this.state.irisScale);
        ectx.translate(-eye.cx, -eye.cy);
        ectx.drawImage(this.assets.eyes_iris, b.x + eye.sx, b.y, eye.sw, b.h, eye.sx, 0, eye.sw, b.h);
        ectx.restore();

        // Elastic catchlight jiggle highlight
        if (this.assets.eyes_catchlights) {
          ectx.save();
          ectx.translate(
            eye.cx + this.state.eyeX + this.hairPhysics.catchlight.x,
            eye.cy + this.state.eyeY + sphereArcY + this.hairPhysics.catchlight.y
          );
          ectx.scale(sphereScaleX, this.state.irisScale);
          ectx.translate(-eye.cx, -eye.cy);
          ectx.drawImage(this.assets.eyes_catchlights, b.x + eye.sx, b.y, eye.sw, b.h, eye.sx, 0, eye.sw, b.h);
          ectx.restore();
        }
      }

      ectx.globalCompositeOperation = 'destination-in';
      ectx.drawImage(this.assets.eyes_mask, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
      ectx.globalCompositeOperation = 'source-over';

      ctx.drawImage(this.eyeBuffer, b.x, b.y);

      if (this.assets.eyes_lid_shadow) ctx.drawImage(this.assets.eyes_lid_shadow, 0, 0);
      if (preset.eyeMode === 'embarrassed' && this.assets.eyes_embarrassed_glow) {
        ctx.drawImage(this.assets.eyes_embarrassed_glow, 0, 0);
      }

      // Layer 4: Eyelashes ON TOP
      ctx.drawImage(this.assets.eyes_lashes, 0, 0);

      if ((preset.eyeMode === 'happy_subtle' || isWinking) && this.assets.eyes_happy_glow) {
        ctx.drawImage(this.assets.eyes_happy_glow, 0, 0);
      }
      ctx.restore();
    } else if (this.assets.eyes_open) {
      ctx.drawImage(this.assets.eyes_open, 0, 0);
    }
  }

  _renderMouth(ctx) {
    if (this.mouthFade.prevImg && this.mouthFade.alpha < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - this.mouthFade.alpha;
      ctx.drawImage(this.mouthFade.prevImg, 0, 0);
      ctx.restore();
    }
    if (this.mouthFade.currentImg) {
      ctx.save();
      ctx.globalAlpha = this.mouthFade.alpha;
      ctx.drawImage(this.mouthFade.currentImg, 0, 0);
      ctx.restore();
    }
  }

  _renderPivotGizmos(ctx) {
    for (const [key, p] of Object.entries(this.pivots)) {
      const isHair = p.kind === 'hair';
      const isCloth = p.kind === 'cloth';
      const stroke = isHair ? '#38e8ff' : isCloth ? '#ffbe4f' : '#ff4fd8';
      const fill = isHair
        ? 'rgba(56, 232, 255, 0.22)'
        : isCloth
          ? 'rgba(255, 190, 79, 0.22)'
          : 'rgba(255, 79, 216, 0.25)';
      const r = isHair || isCloth ? 16 : 22;

      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.fillStyle = fill;
      ctx.lineWidth = isHair || isCloth ? 3.2 : 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(p.x - r - 7, p.y);
      ctx.lineTo(p.x + r + 7, p.y);
      ctx.moveTo(p.x, p.y - r - 7);
      ctx.lineTo(p.x, p.y + r + 7);
      ctx.stroke();

      if (isHair || isCloth) {
        const ang = this.hairPhysics.getAngle(key);
        const len = key.includes('cross') || key === 'accessory_butterfly' ? 46 : 78;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - Math.sin(ang) * len, p.y + Math.cos(ang) * len);
        ctx.stroke();
      }

      ctx.font = isHair || isCloth ? 'bold 19px sans-serif' : 'bold 24px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${p.label} (${p.x}, ${p.y})`, p.x + r + 8, p.y - 6);
      ctx.restore();
    }
  }

  exportConfigJSON() {
    return JSON.stringify(
      {
        resolution: { width: BASE_WIDTH, height: BASE_HEIGHT },
        pivots: this.pivots,
        params: this.params,
      },
      null,
      2
    );
  }
}
