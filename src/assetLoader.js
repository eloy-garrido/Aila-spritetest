import { ASSET_MANIFEST } from './config.js';

function imageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

/**
 * Downloads a file while reporting bytes received, then turns it into an <img>.
 * Falls back to a plain <img src> load if streaming isn't available (e.g. file://).
 */
async function loadImage(url, onBytes) {
  let res;
  try {
    res = await fetch(url);
  } catch {
    const img = await imageFromUrl(url);
    onBytes(0, 0, true);
    return img;
  }
  if (!res.ok) throw new Error(`Failed to load ${url} (${res.status})`);

  const total = Number(res.headers.get('content-length')) || 0;
  onBytes(0, total, false);

  let blob;
  if (res.body && res.body.getReader) {
    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      onBytes(received, Math.max(total, received), false);
    }
    blob = new Blob(chunks, { type: res.headers.get('content-type') || 'image/png' });
  } else {
    blob = await res.blob();
  }
  onBytes(blob.size, Math.max(total, blob.size), true);

  const objectUrl = URL.createObjectURL(blob);
  try {
    return await imageFromUrl(objectUrl);
  } finally {
    // The decoded image keeps its pixels; the blob URL is no longer needed.
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }
}

/**
 * Loads all character and facial layers from /assets/.
 * Optional layers never fail the boot; they report `fallback: true` so the engine
 * can synthesize their behavior procedurally.
 *
 * onProgress({ loaded, total, files, filesDone, fraction }) is called as bytes arrive.
 */
export async function loadAssets(basePath = './assets', onProgress = () => {}) {
  const assets = {};
  const status = [];

  const progress = ASSET_MANIFEST.map(() => ({ loaded: 0, total: 0, done: false }));
  const report = () => {
    let loaded = 0;
    let known = 0;
    let knownCount = 0;
    let filesDone = 0;
    for (const p of progress) {
      loaded += p.loaded;
      if (p.total) {
        known += p.total;
        knownCount++;
      }
      if (p.done) filesDone++;
    }
    // Files whose size isn't known yet count as an average-sized file.
    const avg = knownCount ? known / knownCount : 1;
    let estTotal = 0;
    let estLoaded = 0;
    for (const p of progress) {
      const size = p.total || avg;
      estTotal += size;
      estLoaded += p.done ? size : Math.min(p.loaded, size);
    }
    const byBytes = estTotal ? estLoaded / estTotal : 0;
    const byFiles = filesDone / progress.length;
    onProgress({
      loaded,
      total: known,
      files: progress.length,
      filesDone,
      fraction: Math.max(byBytes, byFiles * 0.999),
    });
  };
  report();

  await Promise.all(
    ASSET_MANIFEST.map(async (entry, i) => {
      const url = `${basePath}/${entry.file}`;
      const p = progress[i];
      try {
        const img = await loadImage(url, (loaded, total, done) => {
          p.loaded = loaded;
          if (total) p.total = total;
          p.done = done;
          report();
        });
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
      } finally {
        p.done = true;
        report();
      }
    })
  );

  // Preserve manifest order in status list
  const orderMap = new Map(ASSET_MANIFEST.map((e, i) => [e.key, i]));
  status.sort((a, b) => orderMap.get(a.key) - orderMap.get(b.key));

  return { assets, status };
}
