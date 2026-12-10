export class ParticleSystem {
  constructor() {
    this.ambient = [];
    this.bursts = [];
    for (let i = 0; i < 18; i++) {
      this.ambient.push(this._makeAmbient(true));
    }
  }

  _makeAmbient(randomY = false) {
    return {
      x: Math.random(), // normalized [0..1] viewport width
      y: randomY ? Math.random() : 1.05,
      size: 2.0 + Math.random() * 4.5,
      speedY: 0.015 + Math.random() * 0.025,
      driftAmp: 0.012 + Math.random() * 0.02,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.18 + Math.random() * 0.35,
      isButterfly: Math.random() < 0.28,
    };
  }

  /**
   * Spawns a burst of lavender sparkles / tiny hearts or butterflies in model coords (1530x2720).
   */
  spawnBurst(modelX, modelY, count = 8, kind = 'sparkle') {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = 45 + Math.random() * 95;
      this.bursts.push({
        x: modelX + (Math.random() - 0.5) * 30,
        y: modelY + (Math.random() - 0.5) * 20,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 40,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.45,
        size: 8 + Math.random() * 10,
        kind,
      });
    }
  }

  update(dt, enabled) {
    if (enabled) {
      for (const p of this.ambient) {
        p.y -= p.speedY * dt;
        p.phase += dt * 1.4;
        if (p.y < -0.06) {
          Object.assign(p, this._makeAmbient(false));
        }
      }
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.bursts.splice(i, 1);
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= Math.exp(-2.8 * dt);
      b.vy += 35 * dt; // gentle float
    }
  }

  renderAmbient(ctx, cw, ch, enabled) {
    if (!enabled) return;
    ctx.save();
    for (const p of this.ambient) {
      const px = (p.x + Math.sin(p.phase) * p.driftAmp) * cw;
      const py = p.y * ch;
      const fade = Math.sin(Math.min(1, Math.max(0, p.y)) * Math.PI);
      const a = p.alpha * fade;
      if (a <= 0.01) continue;

      ctx.save();
      ctx.translate(px, py);
      ctx.globalAlpha = a;

      if (p.isButterfly) {
        const wing = 0.55 + 0.45 * Math.sin(p.phase * 5.0);
        ctx.fillStyle = '#c896ff';
        ctx.beginPath();
        ctx.ellipse(-p.size * wing, 0, p.size * wing, p.size * 0.7, -0.3, 0, Math.PI * 2);
        ctx.ellipse(p.size * wing, 0, p.size * wing, p.size * 0.7, 0.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, p.size * 2.2);
        grad.addColorStop(0, 'rgba(235, 205, 255, 0.95)');
        grad.addColorStop(0.5, 'rgba(165, 110, 255, 0.45)');
        grad.addColorStop(1, 'rgba(165, 110, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  renderBurstsInModelSpace(ctx) {
    if (this.bursts.length === 0) return;
    ctx.save();
    for (const b of this.bursts) {
      const t = b.life / b.maxLife;
      const alpha = Math.sin((1 - t) * Math.PI * 0.5);
      const s = b.size * (0.7 + 0.5 * Math.sin(t * Math.PI));

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.globalAlpha = Math.max(0, alpha);

      if (b.kind === 'butterfly') {
        const flap = 0.45 + 0.55 * Math.abs(Math.sin(b.life * 16));
        ctx.fillStyle = '#d4a3ff';
        ctx.beginPath();
        ctx.ellipse(-s * 0.65 * flap, 0, s * 0.75 * flap, s * 0.55, -0.35, 0, Math.PI * 2);
        ctx.ellipse(s * 0.65 * flap, 0, s * 0.75 * flap, s * 0.55, 0.35, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 4-point anime sparkle star
        ctx.fillStyle = b.kind === 'heart' ? '#ff94bd' : '#f2d9ff';
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? s : s * 0.28;
          const a = (i * Math.PI) / 4;
          const x = Math.cos(a) * r;
          const y = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }
}
