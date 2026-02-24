/* ============================================================
   Blackboard — black.imby.gg
   Canvas drawing engine for stylus + touch on Vibe S1
   ============================================================ */

(function () {
  'use strict';

  // ── DOM refs ───────────────────────────────────────────────
  const canvas      = document.getElementById('canvas');
  const ctx         = canvas.getContext('2d', { willReadFrequently: true });
  const cursorRing  = document.getElementById('cursor-ring');
  const toastEl     = document.getElementById('toast');
  const toolbar     = document.getElementById('toolbar');

  // ── State ──────────────────────────────────────────────────
  const state = {
    tool:       'chalk',
    color:      '#FFFFFF',
    size:       10,
    opacity:    0.9,
    isDrawing:  false,
    lastX:      0,
    lastY:      0,
    lastPressure: 0.5,
    sprayInterval: null,
  };

  // Undo/redo stack (store image data snapshots)
  const history = [];
  const redoStack = [];
  const MAX_HISTORY = 40;

  // ── Canvas setup ───────────────────────────────────────────
  function resize() {
    const imgData = history.length > 0 ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null;
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (imgData) ctx.putImageData(imgData, 0, 0);
  }

  window.addEventListener('resize', resize);
  resize();

  // ── Save snapshot for undo ─────────────────────────────────
  function saveSnapshot() {
    history.push(canvas.toDataURL());
    if (history.length > MAX_HISTORY) history.shift();
    redoStack.length = 0;
    updateUndoRedoBtns();
  }

  function updateUndoRedoBtns() {
    document.getElementById('btn-undo').style.opacity = history.length > 0 ? '1' : '0.3';
    document.getElementById('btn-redo').style.opacity = redoStack.length > 0 ? '1' : '0.3';
  }
  updateUndoRedoBtns();

  function undo() {
    if (!history.length) return;
    redoStack.push(canvas.toDataURL());
    const dataUrl = history.pop();
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
    };
    img.src = dataUrl;
    updateUndoRedoBtns();
  }

  function redo() {
    if (!redoStack.length) return;
    history.push(canvas.toDataURL());
    const dataUrl = redoStack.pop();
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
    };
    img.src = dataUrl;
    updateUndoRedoBtns();
  }

  // ── Color helpers ──────────────────────────────────────────
  function hexToRgb(hex) {
    const r = parseInt(hex.slice(1,3), 16);
    const g = parseInt(hex.slice(3,5), 16);
    const b = parseInt(hex.slice(5,7), 16);
    return [r, g, b];
  }

  function colorWithAlpha(hex, alpha) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  // ── Drawing tools ──────────────────────────────────────────

  // Chalk: slightly noisy, textured strokes
  function drawChalk(x, y, pressure) {
    const size = state.size * (0.7 + pressure * 0.6);
    const alpha = state.opacity * (0.6 + pressure * 0.4) * 0.85;
    ctx.globalCompositeOperation = 'source-over';

    // Slightly random offset for chalk texture
    for (let i = 0; i < 3; i++) {
      const dx = (Math.random() - 0.5) * size * 0.6;
      const dy = (Math.random() - 0.5) * size * 0.6;
      const r  = size * (0.4 + Math.random() * 0.4);
      const grd = ctx.createRadialGradient(x+dx, y+dy, 0, x+dx, y+dy, r);
      grd.addColorStop(0, colorWithAlpha(state.color, alpha * 0.9));
      grd.addColorStop(0.5, colorWithAlpha(state.color, alpha * 0.5));
      grd.addColorStop(1, colorWithAlpha(state.color, 0));
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(x+dx, y+dy, r, 0, Math.PI*2);
      ctx.fill();
    }

    // Central opaque stroke between points
    ctx.beginPath();
    ctx.moveTo(state.lastX, state.lastY);
    ctx.lineTo(x, y);
    ctx.strokeStyle = colorWithAlpha(state.color, alpha * 0.7);
    ctx.lineWidth   = size * 0.55;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    ctx.stroke();
  }

  // Marker: smooth, consistent strokes
  function drawMarker(x, y, pressure) {
    const size = state.size * (0.8 + pressure * 0.4);
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath();
    ctx.moveTo(state.lastX, state.lastY);
    ctx.lineTo(x, y);
    ctx.strokeStyle = colorWithAlpha(state.color, state.opacity * 0.95);
    ctx.lineWidth   = size;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    ctx.stroke();
  }

  // Spray paint
  function sprayAt(x, y, pressure) {
    ctx.globalCompositeOperation = 'source-over';
    const radius = state.size * (1.5 + pressure);
    const density = Math.floor(state.size * 0.8 * pressure);
    for (let i = 0; i < density; i++) {
      const angle  = Math.random() * Math.PI * 2;
      const dist   = Math.random() * radius;
      const sx     = x + Math.cos(angle) * dist;
      const sy     = y + Math.sin(angle) * dist;
      const alpha  = state.opacity * (0.08 + Math.random() * 0.12);
      ctx.fillStyle = colorWithAlpha(state.color, alpha);
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }
  }

  // Neon glow
  function drawNeon(x, y, pressure) {
    const size = state.size * (0.5 + pressure * 0.5);
    ctx.globalCompositeOperation = 'source-over';

    // Wide glow
    const grd = ctx.createRadialGradient(x, y, 0, x, y, size * 3);
    grd.addColorStop(0, colorWithAlpha(state.color, state.opacity * 0.25));
    grd.addColorStop(1, colorWithAlpha(state.color, 0));
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(x, y, size * 3, 0, Math.PI*2);
    ctx.fill();

    // Bright core line
    ctx.beginPath();
    ctx.moveTo(state.lastX, state.lastY);
    ctx.lineTo(x, y);
    ctx.strokeStyle = colorWithAlpha(state.color, Math.min(state.opacity * 1.2, 1));
    ctx.lineWidth   = size * 0.5;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    ctx.shadowColor = state.color;
    ctx.shadowBlur  = size * 3;
    ctx.stroke();
    ctx.shadowBlur  = 0;
  }

  // Eraser
  function drawEraser(x, y, pressure) {
    const size = state.size * (1 + pressure * 0.5);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.moveTo(state.lastX, state.lastY);
    ctx.lineTo(x, y);
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.lineWidth   = size * 2;
    ctx.lineCap     = 'round';
    ctx.lineJoin    = 'round';
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }

  // Dispatch draw
  function drawAt(x, y, pressure = 0.5) {
    if (!state.isDrawing) return;
    switch (state.tool) {
      case 'chalk':   drawChalk(x, y, pressure);  break;
      case 'marker':  drawMarker(x, y, pressure); break;
      case 'spray':   sprayAt(x, y, pressure);    break;
      case 'neon':    drawNeon(x, y, pressure);   break;
      case 'eraser':  drawEraser(x, y, pressure); break;
    }
    state.lastX = x;
    state.lastY = y;
    state.lastPressure = pressure;
  }

  // ── Pointer event helpers ──────────────────────────────────
  function getXY(e) {
    // Prefer clientX/Y; fall back to targetTouches
    if (e.clientX !== undefined) return [e.clientX, e.clientY];
    const t = e.targetTouches && e.targetTouches[0];
    return t ? [t.clientX, t.clientY] : [0, 0];
  }

  function getPressure(e) {
    // Stylus pressure (0-1); default 0.5 for finger/mouse
    if (e.pressure !== undefined && e.pressure > 0) return Math.min(e.pressure, 1);
    if (e.force   !== undefined && e.force   > 0) return Math.min(e.force, 1);
    return 0.5;
  }

  // ── Canvas pointer events ──────────────────────────────────
  canvas.addEventListener('pointerdown', (e) => {
    // Ignore toolbar taps that bubble to canvas
    if (e.target !== canvas) return;

    // Middle mouse button = clear (quick gesture)
    if (e.button === 1) { clearCanvas(); return; }

    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);

    saveSnapshot();
    state.isDrawing = true;
    const [x, y] = getXY(e);
    const pressure = getPressure(e);
    state.lastX = x;
    state.lastY = y;
    state.lastPressure = pressure;

    // Spray: start continuous interval
    if (state.tool === 'spray') {
      sprayAt(x, y, pressure);
      state.sprayInterval = setInterval(() => {
        sprayAt(state.lastX, state.lastY, state.lastPressure);
      }, 30);
    } else {
      drawAt(x, y, pressure);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    e.preventDefault();
    const [x, y] = getXY(e);
    updateCursorRing(x, y);
    if (!state.isDrawing) return;
    const pressure = getPressure(e);

    // Use getCoalescedEvents for smooth high-frequency stylus input
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of events) {
      const [ex, ey] = getXY(ev);
      const ep = getPressure(ev);
      drawAt(ex, ey, ep);
    }
  });

  canvas.addEventListener('pointerup', stopDrawing);
  canvas.addEventListener('pointercancel', stopDrawing);

  function stopDrawing(e) {
    if (!state.isDrawing) return;
    state.isDrawing = false;
    clearInterval(state.sprayInterval);
    canvas.releasePointerCapture(e.pointerId);
  }

  // Prevent context menu on long press
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // ── Cursor ring ────────────────────────────────────────────
  function updateCursorRing(x, y) {
    const s = state.tool === 'eraser' ? state.size * 2 : state.size;
    const px = Math.max(10, s);
    cursorRing.style.width  = px + 'px';
    cursorRing.style.height = px + 'px';
    cursorRing.style.left   = x + 'px';
    cursorRing.style.top    = y + 'px';
    cursorRing.style.borderColor =
      state.tool === 'eraser' ? 'rgba(255,100,100,0.8)' : colorWithAlpha(state.color, 0.8);
  }

  // Hide cursor ring when leaving window
  document.addEventListener('pointerleave', () => {
    cursorRing.style.opacity = '0';
  });
  document.addEventListener('pointerenter', () => {
    cursorRing.style.opacity = '1';
  });

  // ── Toolbar: tool selection ────────────────────────────────
  document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('pointerdown', e => {
      e.stopPropagation();
      document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.tool = btn.dataset.tool;

      // Accent color for active tool indicator
      btn.style.setProperty('--accent', state.color);
    });
  });

  // ── Color selection ────────────────────────────────────────
  function setColor(color) {
    state.color = color;
    // Update all active indicators
    document.querySelectorAll('.tool-btn.active').forEach(btn => {
      btn.style.setProperty('--accent', color);
    });
    updateCursorRing(state.lastX, state.lastY);
  }

  document.querySelectorAll('.color-btn').forEach(btn => {
    btn.addEventListener('pointerdown', e => {
      e.stopPropagation();
      document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      setColor(btn.dataset.color);
    });
  });

  const customColorInput = document.getElementById('custom-color');
  customColorInput.addEventListener('input', () => {
    document.querySelectorAll('.color-btn').forEach(b => b.classList.remove('active'));
    setColor(customColorInput.value);
  });

  // ── Size selection ─────────────────────────────────────────
  const sizeSlider = document.getElementById('size-slider');

  document.querySelectorAll('.size-btn').forEach(btn => {
    btn.addEventListener('pointerdown', e => {
      e.stopPropagation();
      document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.size = parseInt(btn.dataset.size);
      sizeSlider.value = state.size;
    });
  });

  sizeSlider.addEventListener('input', () => {
    state.size = parseInt(sizeSlider.value);
    document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
  });

  sizeSlider.addEventListener('pointerdown', e => e.stopPropagation());

  // ── Opacity ────────────────────────────────────────────────
  const opacitySlider = document.getElementById('opacity-slider');
  opacitySlider.addEventListener('input', () => {
    state.opacity = parseInt(opacitySlider.value) / 100;
  });
  opacitySlider.addEventListener('pointerdown', e => e.stopPropagation());

  // ── Clear canvas ───────────────────────────────────────────
  function clearCanvas() {
    saveSnapshot();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    showToast('Canvas cleared');
  }

  document.getElementById('btn-clear').addEventListener('pointerdown', e => {
    e.stopPropagation();
    clearCanvas();
  });

  // ── Undo / Redo ────────────────────────────────────────────
  document.getElementById('btn-undo').addEventListener('pointerdown', e => {
    e.stopPropagation();
    undo();
  });

  document.getElementById('btn-redo').addEventListener('pointerdown', e => {
    e.stopPropagation();
    redo();
  });

  // ── Save image ─────────────────────────────────────────────
  document.getElementById('btn-save').addEventListener('pointerdown', e => {
    e.stopPropagation();
    const link = document.createElement('a');
    const ts   = new Date().toISOString().slice(0,19).replace(/[:T]/g, '-');
    link.download = `blackboard-${ts}.png`;
    link.href     = canvas.toDataURL('image/png');
    link.click();
    showToast('Image saved!');
  });

  // ── Fullscreen ─────────────────────────────────────────────
  const fsBtn  = document.getElementById('btn-fullscreen');
  const fsIcon = document.getElementById('fs-icon');

  const fsEnterPath = 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z';
  const fsExitPath  = 'M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z';

  fsBtn.addEventListener('pointerdown', e => {
    e.stopPropagation();
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });

  document.addEventListener('fullscreenchange', () => {
    const inFS = !!document.fullscreenElement;
    fsIcon.querySelector('path').setAttribute('d', inFS ? fsExitPath : fsEnterPath);
  });

  // ── Keyboard shortcuts ─────────────────────────────────────
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'z') { e.preventDefault(); undo(); }
      if (e.key === 'y' || (e.shiftKey && e.key === 'z')) { e.preventDefault(); redo(); }
      if (e.key === 's') { e.preventDefault(); document.getElementById('btn-save').dispatchEvent(new Event('pointerdown')); }
    }
    // Tool shortcuts
    const toolMap = { c: 'chalk', m: 'marker', s: 'spray', n: 'neon', e: 'eraser' };
    if (!e.ctrlKey && !e.metaKey && toolMap[e.key]) {
      const target = document.querySelector(`[data-tool="${toolMap[e.key]}"]`);
      if (target) target.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    }
    // Bracket keys: resize
    if (e.key === '[') { state.size = Math.max(1, state.size - 2); sizeSlider.value = state.size; }
    if (e.key === ']') { state.size = Math.min(100, state.size + 2); sizeSlider.value = state.size; }
    // Delete/backspace: clear
    if ((e.key === 'Delete' || e.key === 'Backspace') && !e.target.matches('input')) {
      clearCanvas();
    }
  });

  // ── Hide toolbar on double-tap top strip ───────────────────
  let lastTap = 0;
  document.addEventListener('pointerdown', e => {
    if (e.clientY > 80 || e.target.closest('.toolbar')) return;
    const now = Date.now();
    if (now - lastTap < 350) {
      toolbar.classList.toggle('hidden');
    }
    lastTap = now;
  });

  // ── Toast helper ───────────────────────────────────────────
  let toastTimer;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2000);
  }

  // ── Touch: prevent default scroll/zoom ────────────────────
  document.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove',  e => e.preventDefault(), { passive: false });

  // ── Init ───────────────────────────────────────────────────
  // Fill canvas black
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Welcome message
  showToast('Welcome to Blackboard  ✦  Touch to draw');

  console.log(
    '%c BLACKBOARD %c black.imby.gg ',
    'background:#000;color:#fff;font-weight:bold;padding:4px 8px;border-radius:4px 0 0 4px',
    'background:#333;color:#aaa;padding:4px 8px;border-radius:0 4px 4px 0'
  );

})();
