/**
 * Pixel-exact & proportionally consistent Google Gemini watermark renderer.
 * Uses MIT-licensed official bg_48 / bg_96 alpha maps with forward alpha blending:
 *   I_watermarked = alpha * 255 + (1 - alpha) * I_original
 * Unified official ratio (matches both 48@32 on 1024px and 96@64 on 2048px):
 *   - size   = min(width, height) * (48 / 1024)  [= 3/64 ≈ 4.69%]
 *   - margin = min(width, height) * (32 / 1024)  [= 1/32 ≈ 3.13%]
 */

const geminiAlphaCache = {
  48: null,
  96: null,
};
let masksReadyPromise = null;

function extractAlphaMap(img) {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  const alpha = new Float32Array(c.width * c.height);
  for (let i = 0; i < alpha.length; i++) {
    const idx = i * 4;
    alpha[i] = Math.max(data[idx], data[idx + 1], data[idx + 2]) / 255.0;
  }
  return { size: c.width, alpha };
}

function interpolateAlphaMap(srcAlpha, srcSize, dstSize) {
  if (srcSize === dstSize) return srcAlpha;
  const out = new Float32Array(dstSize * dstSize);
  const ratio = srcSize / dstSize;
  for (let y = 0; y < dstSize; y++) {
    const sy = (y + 0.5) * ratio - 0.5;
    const y0 = Math.max(0, Math.min(srcSize - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(srcSize - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, sy - y0));

    for (let x = 0; x < dstSize; x++) {
      const sx = (x + 0.5) * ratio - 0.5;
      const x0 = Math.max(0, Math.min(srcSize - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(srcSize - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, sx - x0));

      const v00 = srcAlpha[y0 * srcSize + x0];
      const v10 = srcAlpha[y0 * srcSize + x1];
      const v01 = srcAlpha[y1 * srcSize + x0];
      const v11 = srcAlpha[y1 * srcSize + x1];

      const top = v00 * (1 - fx) + v10 * fx;
      const bottom = v01 * (1 - fx) + v11 * fx;
      out[y * dstSize + x] = top * (1 - fy) + bottom * fy;
    }
  }
  return out;
}

function loadImageUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export function preloadWatermarkAssets() {
  if (!masksReadyPromise) {
    const base = import.meta.env.BASE_URL || './';
    masksReadyPromise = Promise.all([
      loadImageUrl(`${base}masks/gemini_48.png`)
        .then((img) => {
          geminiAlphaCache[48] = extractAlphaMap(img);
        })
        .catch(() => {}),
      loadImageUrl(`${base}masks/gemini_96.png`)
        .then((img) => {
          geminiAlphaCache[96] = extractAlphaMap(img);
        })
        .catch(() => {}),
    ]);
  }
  return masksReadyPromise;
}

function resolveGeminiMetrics(cw, ch) {
  const minDim = Math.min(cw, ch);
  // Exact unified official ratio: 48/1024 === 96/2048 (size), 32/1024 === 64/2048 (margin)
  const size = Math.max(10, Math.round((minDim * 48) / 1024));
  const margin = Math.max(5, Math.round((minDim * 32) / 1024));
  const baseMask = size > 48 ? 96 : 48;
  return { size, margin, baseMask };
}

function drawGeminiExact(ctx, cw, ch) {
  const { size, margin, baseMask } = resolveGeminiMetrics(cw, ch);
  const mask = geminiAlphaCache[baseMask];
  if (!mask) return;

  const x = Math.max(0, cw - margin - size);
  const y = Math.max(0, ch - margin - size);
  const drawSize = Math.min(size, cw - x, ch - y);
  if (drawSize <= 0) return;

  const alpha = interpolateAlphaMap(mask.alpha, mask.size, drawSize);
  const imgData = ctx.getImageData(x, y, drawSize, drawSize);
  const d = imgData.data;

  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i];
    if (a <= 0.0005) continue;
    const inv = 1 - a;
    const idx = i * 4;
    d[idx] = Math.min(255, Math.round(a * 255 + inv * d[idx]));
    d[idx + 1] = Math.min(255, Math.round(a * 255 + inv * d[idx + 1]));
    d[idx + 2] = Math.min(255, Math.round(a * 255 + inv * d[idx + 2]));
  }

  ctx.putImageData(imgData, x, y);
}

export function renderComposition(canvas, sourceImage, { hideWatermarks = false } = {}) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cw = sourceImage.naturalWidth || sourceImage.width;
  const ch = sourceImage.naturalHeight || sourceImage.height;

  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }

  ctx.clearRect(0, 0, cw, ch);
  ctx.drawImage(sourceImage, 0, 0, cw, ch);

  if (!hideWatermarks) {
    drawGeminiExact(ctx, cw, ch);
  }
}
