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

async function bootstrap() {
  const canvas = document.getElementById('vtuber-canvas');
  const fpsBadge = document.getElementById('fps-counter');

  const { assets, status } = await loadAssets('./assets');
  await predecodeOutfits(assets);
  const lipSync = new LipSyncController();
  const rig = new RigEngine(canvas, assets, lipSync, (fps) => {
    fpsBadge.textContent = `${fps} FPS`;
  });

  initUI(rig, lipSync, status);
  new HandCursor(rig, canvas);
  rig.start();
}

bootstrap().catch((err) => {
  console.error('Error inicializando Aila Rig:', err);
});
