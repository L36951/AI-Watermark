import './styles.css';
import { UI_ICONS } from './watermarks/icons.js';
import { renderComposition, preloadWatermarkAssets } from './watermarks/renderer.js';

// --- DOM ---
const appRoot = document.getElementById('dropZone');
const emptyState = document.getElementById('emptyState');
const canvas = document.getElementById('previewCanvas');
const compareBadge = document.getElementById('compareBadge');
const dropOverlay = document.getElementById('dropOverlay');
const fileInput = document.getElementById('fileInput');
const uploadLabel = document.getElementById('uploadLabel');
const downloadBtn = document.getElementById('downloadBtn');
const toastEl = document.getElementById('toast');

// --- Mount Crisp SVG Icons ---
document.getElementById('uploadFrameIcon').innerHTML = UI_ICONS.imageUpload;
document.getElementById('sparkleCornerSlot').innerHTML = UI_ICONS.sparkleCorner;
document.getElementById('uploadIconSlot').innerHTML = UI_ICONS.upload;
document.getElementById('dropIconSlot').innerHTML = UI_ICONS.upload;
document.getElementById('downloadIconSlot').innerHTML = UI_ICONS.download;

// --- State ---
let sourceImage = null;
let currentFileName = 'photo';
let isComparing = false;
let toastTimer = null;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 1800);
}

function redraw() {
  if (!sourceImage) return;
  renderComposition(canvas, sourceImage, {
    hideWatermarks: isComparing,
  });
}

// --- Image Loading ---
function loadImageFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('請選擇圖片檔案');
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = async () => {
    URL.revokeObjectURL(url);
    await preloadWatermarkAssets();
    sourceImage = img;
    currentFileName = file.name.replace(/\.[^.]+$/, '') || 'photo';

    appRoot.classList.add('has-image');
    emptyState.hidden = true;
    canvas.hidden = false;
    uploadLabel.textContent = '換相';
    downloadBtn.disabled = false;
    redraw();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    showToast('圖片載入失敗');
  };
  img.src = url;
}

fileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) loadImageFile(file);
  fileInput.value = '';
});

// Drag & Drop + Paste
let dragDepth = 0;
appRoot.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  dropOverlay.hidden = false;
});
appRoot.addEventListener('dragover', (e) => {
  e.preventDefault();
});
appRoot.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.hidden = true;
});
appRoot.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.hidden = true;
  const file = e.dataTransfer?.files?.[0];
  if (file) loadImageFile(file);
});

window.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) {
        loadImageFile(file);
        break;
      }
    }
  }
});

// Hold Photo to Compare Original
const startCompare = () => {
  if (!sourceImage) return;
  isComparing = true;
  compareBadge.hidden = false;
  redraw();
};
const endCompare = () => {
  if (!isComparing) return;
  isComparing = false;
  compareBadge.hidden = true;
  redraw();
};

canvas.addEventListener('pointerdown', startCompare);
window.addEventListener('pointerup', endCompare);
window.addEventListener('pointercancel', endCompare);
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Save
downloadBtn.addEventListener('click', () => {
  if (!sourceImage) return;
  const a = document.createElement('a');
  a.download = `${currentFileName}-gemini.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
  showToast('已儲存');
});

// Preload exact Gemini 48/96 alpha masks silently
preloadWatermarkAssets();
