import { ASSET_MANIFEST } from './config.js';

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

/**
 * Loads all character and facial layers from /assets/.
 * Optional layers never fail the boot; they report `fallback: true` so the engine
 * can synthesize their behavior procedurally.
 */
export async function loadAssets(basePath = './assets') {
  const assets = {};
  const status = [];

  await Promise.all(
    ASSET_MANIFEST.map(async (entry) => {
      const url = `${basePath}/${entry.file}`;
      try {
        const img = await loadImage(url);
        assets[entry.key] = img;
        status.push({
          key: entry.key,
          file: entry.file,
          loaded: true,
          fallback: false,
        });
      } catch {
        assets[entry.key] = null;
        status.push({
          key: entry.key,
          file: entry.file,
          loaded: false,
          fallback: !entry.required,
          error: entry.required,
        });
      }
    })
  );

  // Preserve manifest order in status list
  const orderMap = new Map(ASSET_MANIFEST.map((e, i) => [e.key, i]));
  status.sort((a, b) => orderMap.get(a.key) - orderMap.get(b.key));

  return { assets, status };
}
