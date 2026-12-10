function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

const STRAND_SPECS = {
  hair_bangs_center: {
    stiffness: 58, damping: 7.5, inertiaGain: 0.0022, rotInertia: 0.42,
    gravityGain: 0.45, windPhase: 0.4, windFreq: 2.35, windAmp: 0.022, maxAngle: 0.14,
  },
  hair_side_left: {
    stiffness: 42, damping: 6.2, inertiaGain: 0.0034, rotInertia: 0.65,
    gravityGain: 0.4, windPhase: 1.3, windFreq: 1.95, windAmp: 0.02, maxAngle: 0.08,
  },
  hair_side_right: {
    stiffness: 44, damping: 6.4, inertiaGain: 0.0034, rotInertia: 0.65,
    gravityGain: 0.4, windPhase: 2.2, windFreq: 2.05, windAmp: 0.02, maxAngle: 0.08,
  },
  hair_back_left: {
    stiffness: 34, damping: 5.4, inertiaGain: 0.0038, rotInertia: 0.72,
    gravityGain: 0.3, windPhase: 0.85, windFreq: 1.72, windAmp: 0.014, maxAngle: 0.055,
  },
  hair_back_right: {
    stiffness: 36, damping: 5.6, inertiaGain: 0.0038, rotInertia: 0.72,
    gravityGain: 0.3, windPhase: 2.9, windFreq: 1.82, windAmp: 0.014, maxAngle: 0.055,
  },
  ribbon_left: {
    stiffness: 30, damping: 4.5, inertiaGain: 0.0024, rotInertia: 0.35,
    gravityGain: 0.25, windPhase: 0.6, windFreq: 2.15, windAmp: 0.075, maxAngle: 0.24,
  },
  ribbon_right: {
    stiffness: 32, damping: 4.7, inertiaGain: 0.0024, rotInertia: 0.35,
    gravityGain: 0.25, windPhase: 2.1, windFreq: 2.25, windAmp: 0.075, maxAngle: 0.24,
  },
  jacket_tail_left: {
    stiffness: 24, damping: 5.2, inertiaGain: 0.0012, rotInertia: 0.16,
    gravityGain: 0.1, windPhase: 1.1, windFreq: 1.45, windAmp: 0.034, maxAngle: 0.08,
  },
  jacket_tail_right: {
    stiffness: 24, damping: 5.2, inertiaGain: 0.0012, rotInertia: 0.16,
    gravityGain: 0.1, windPhase: 2.6, windFreq: 1.5, windAmp: 0.034, maxAngle: 0.08,
  },
  cord_left: {
    stiffness: 38, damping: 4.8, inertiaGain: 0.0022, rotInertia: 0.3,
    gravityGain: 0.22, windPhase: 0.9, windFreq: 2.0, windAmp: 0.055, maxAngle: 0.18,
  },
  cord_right: {
    stiffness: 40, damping: 4.9, inertiaGain: 0.0022, rotInertia: 0.3,
    gravityGain: 0.22, windPhase: 2.4, windFreq: 2.1, windAmp: 0.055, maxAngle: 0.18,
  },
  earring_cross: {
    stiffness: 68, damping: 5.2, inertiaGain: 0.0046, rotInertia: 0.95,
    gravityGain: 0.95, windPhase: 0.3, windFreq: 2.6, windAmp: 0.035, maxAngle: 0.32,
  },
  choker_cross: {
    stiffness: 74, damping: 6.0, inertiaGain: 0.0036, rotInertia: 0.72,
    gravityGain: 0.88, windPhase: 1.5, windFreq: 2.4, windAmp: 0.025, maxAngle: 0.26,
  },
  accessory_butterfly: {
    stiffness: 65, damping: 7.0, inertiaGain: 0.0015, rotInertia: 0.28,
    gravityGain: 0.12, windPhase: 1.7, windFreq: 2.8, windAmp: 0.028, maxAngle: 0.1,
  },
};

/**
 * Unified 2nd-order physics engine for:
 * - Hair strands, ribbons, jacket tails, cords, silver crosses & butterfly ornament
 * - Soft-body chest bounce spring (subtle organic inertia + breathing coupling)
 * - Eye catchlight jiggle spring (elastic sparkle rebound when gaze settles)
 */
export class HairPendulumSystem {
  constructor() {
    this.strands = {};
    for (const key of Object.keys(STRAND_SPECS)) {
      this.strands[key] = { angle: 0, velocity: 0 };
    }
    this.chest = { x: 0, y: 0, vx: 0, vy: 0 };
    this.catchlight = { x: 0, y: 0, vx: 0, vy: 0 };

    this.prevHeadX = 0;
    this.prevHeadY = 0;
    this.prevHeadRot = 0;
    this.prevVelX = 0;
    this.prevVelY = 0;
    this.prevBreathY = 0;
    this.prevEyeX = 0;
    this.prevEyeY = 0;
  }

  impulseButterfly(strength = 0.45) {
    if (this.strands.accessory_butterfly) {
      this.strands.accessory_butterfly.velocity += strength;
    }
  }

  impulseChest(vy = 65, vx = 0) {
    this.chest.vy += vy;
    this.chest.vx += vx;
  }

  update(dt, now, headX, headY, headRot, breathY, eyeX, eyeY, windIntensity, bodyIntensity = 1.0) {
    const safeDt = Math.max(0.001, Math.min(dt, 0.035));
    const headVelX = (headX - this.prevHeadX) / safeDt;
    const headVelY = (headY - this.prevHeadY) / safeDt;
    const headAccX = clamp((headVelX - this.prevVelX) / safeDt, -1800, 1800);
    const headAccY = clamp((headVelY - this.prevVelY) / safeDt, -1800, 1800);
    const headRotVel = clamp((headRot - this.prevHeadRot) / safeDt, -6, 6);
    const breathVelY = clamp((breathY - this.prevBreathY) / safeDt, -120, 120);

    const eyeVelX = clamp((eyeX - this.prevEyeX) / safeDt, -160, 160);
    const eyeVelY = clamp((eyeY - this.prevEyeY) / safeDt, -120, 120);

    this.prevHeadX = headX;
    this.prevHeadY = headY;
    this.prevHeadRot = headRot;
    this.prevVelX = headVelX;
    this.prevVelY = headVelY;
    this.prevBreathY = breathY;
    this.prevEyeX = eyeX;
    this.prevEyeY = eyeY;

    // 1. All 14 dangling pendulum elements
    for (const [key, spec] of Object.entries(STRAND_SPECS)) {
      const s = this.strands[key];
      const gravityTarget = -headRot * spec.gravityGain;
      const windWave =
        Math.sin(now * spec.windFreq + spec.windPhase) * 0.68 +
        Math.sin(now * (spec.windFreq * 1.63) + spec.windPhase * 2.1) * 0.32;
      const windTarget = windWave * spec.windAmp * windIntensity;
      const restAngle = gravityTarget + windTarget;

      const inertiaForce =
        headAccX * spec.inertiaGain * 0.12 +
        headVelX * spec.inertiaGain * 1.45 -
        headRotVel * spec.rotInertia * 3.2;

      const angularAcc =
        -spec.stiffness * (s.angle - restAngle) -
        spec.damping * s.velocity +
        inertiaForce;

      s.velocity += angularAcc * safeDt;
      s.angle = clamp(s.angle + s.velocity * safeDt, -spec.maxAngle, spec.maxAngle);
    }

    // 2. Soft-body chest bounce spring (clearly visible, smooth & organic Live2D bounce!)
    const kChest = 46.0;
    const cChest = 4.8;
    const breathPhase = (now * Math.PI * 2) / 4.0;
    const breathLaggyTarget = Math.sin(breathPhase - 0.65) * 6.5 * bodyIntensity;
    const driveY = (-breathVelY * 2.8 - headAccY * 0.18) * bodyIntensity;
    const driveX = (-headAccX * 0.09 - headVelX * 0.45) * bodyIntensity;
    const axC = -kChest * this.chest.x - cChest * this.chest.vx + driveX;
    const ayC = -kChest * (this.chest.y - breathLaggyTarget) - cChest * this.chest.vy + driveY;
    this.chest.vx += axC * safeDt;
    this.chest.vy += ayC * safeDt;
    this.chest.x = clamp(this.chest.x + this.chest.vx * safeDt, -9.0 * bodyIntensity, 9.0 * bodyIntensity);
    this.chest.y = clamp(this.chest.y + this.chest.vy * safeDt, -15.0 * bodyIntensity, 15.0 * bodyIntensity);

    // 3. Eye catchlight jiggle spring (elastic sparkle rebound behind iris motion)
    const kCatch = 175.0;
    const cCatch = 13.0;
    const axE = -kCatch * this.catchlight.x - cCatch * this.catchlight.vx - eyeVelX * 0.35;
    const ayE = -kCatch * this.catchlight.y - cCatch * this.catchlight.vy - eyeVelY * 0.35;
    this.catchlight.vx += axE * safeDt;
    this.catchlight.vy += ayE * safeDt;
    this.catchlight.x = clamp(this.catchlight.x + this.catchlight.vx * safeDt, -2.8, 2.8);
    this.catchlight.y = clamp(this.catchlight.y + this.catchlight.vy * safeDt, -2.2, 2.2);
  }

  getAngle(key) {
    return this.strands[key]?.angle || 0;
  }
}
