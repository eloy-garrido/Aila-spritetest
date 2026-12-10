import { loadAssets } from './assetLoader.js';
import { LipSyncController } from './lipSync.js';
import { RigEngine } from './rigEngine.js';
import { initUI } from './ui.js';
import { HandCursor } from './handCursor.js';

/**
 * Outfit layers are only drawn after a change, so the browser would decode the big PNGs right then
 * (a visible hitch). Turn them into already-decoded ImageBitmaps up front.
 */
async function predecodeOutfits(assets) {
  const keys = Object.keys(assets).filter((k) => k.startsWith('outfit_') && assets[k]);
  await Promise.all(
    keys.map(async (k) => {
      try {
        assets[k] = await createImageBitmap(assets[k]);
      } catch {
        try {
          await assets[k].decode();
        } catch {
          /* keep the plain image */
        }
      }
    })
  );
}

const loadingEl = document.getElementById('loading-screen');
const loadingBar = document.getElementById('loading-bar');
const loadingPercent = document.getElementById('loading-percent');
const loadingBytes = document.getElementById('loading-bytes');
const loadingLabel = document.getElementById('loading-label');

const mb = (b) => (b / (1024 * 1024)).toFixed(1);

function setLoading(fraction, label) {
  const pct = Math.max(0, Math.min(100, Math.floor(fraction * 100)));
  if (loadingBar) loadingBar.style.width = `${pct}%`;
  if (loadingPercent) loadingPercent.textContent = `${pct}%`;
  if (loadingEl) loadingEl.setAttribute('aria-valuenow', String(pct));
  if (label && loadingLabel) loadingLabel.textContent = label;
}

async function bootstrap() {
  const canvas = document.getElementById('vtuber-canvas');
  const fpsBadge = document.getElementById('fps-counter');

  setLoading(0, 'Descargando imágenes…');
  // Downloads take 95% of the bar; decoding the outfits takes the rest.
  const { assets, status } = await loadAssets('./assets', (p) => {
    setLoading(p.fraction * 0.95, `Descargando imágenes… (${p.filesDone}/${p.files})`);
    if (loadingBytes && p.total) loadingBytes.textContent = `${mb(p.loaded)} / ${mb(p.total)} MB`;
  });
  setLoading(0.95, 'Preparando a Aila…');
  await predecodeOutfits(assets);
  const lipSync = new LipSyncController();
  const rig = new RigEngine(canvas, assets, lipSync, (fps) => {
    fpsBadge.textContent = `${fps} FPS`;
  });

  initUI(rig, lipSync, status);
  new HandCursor(rig, canvas);
  rig.start();

  setLoading(1, '¡Lista!');
  loadingEl?.classList.add('done');
  setTimeout(() => loadingEl?.remove(), 700);
}

bootstrap().catch((err) => {
  console.error('Error inicializando Aila Rig:', err);
  loadingEl?.classList.add('error');
  if (loadingLabel) loadingLabel.textContent = 'No se pudo cargar. Recarga la página para reintentar.';
});
