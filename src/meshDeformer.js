/**
 * Seam-free 2.5D hair sway deformation using subtle affine shear + rotation around the crown.
 * Keeps the hair root locked to the scalp while allowing tips to breathe with wind.
 */
export function drawSwayMesh(ctx, img, options) {
  if (!img) return;
  const {
    pivotX = 785,
    pivotY = 180,
    time = 0,
    windStrength = 1.0,
    inertiaX = 0,
    inertiaY = 0,
    phaseOffset = 0,
    amplitude = 6,
  } = options;

  const wave =
    Math.sin(time * 2.0 + phaseOffset) * 0.65 +
    Math.sin(time * 3.4 + phaseOffset * 1.7) * 0.35;

  const swayPx = wave * amplitude * windStrength + inertiaX;
  const skewX = swayPx / 2200;
  const rot = swayPx / 4200;
  const bobY = Math.cos(time * 1.7 + phaseOffset) * (amplitude * 0.15) * windStrength + inertiaY * 0.25;

  ctx.save();
  ctx.translate(pivotX, pivotY + bobY);
  ctx.rotate(rot);
  ctx.transform(1, 0, skewX, 1, 0, 0);
  ctx.translate(-pivotX, -pivotY);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}
