// ============================================
// Graffle Lite — Canvas Renderer & Engine
// ============================================

const { ipcRenderer } = require('electron');

// ---- State ----
const state = {
  tool: 'select',       // select, shape, ellipse, diamond, line, connection, text, pan, zoom
  shapeType: 'rect',    // rect, roundRect, ellipse, diamond, triangle, hexagon, star, cylinder
  objects: [],
  layers: [{ id: 'layer-1', name: 'Layer 1', visible: true, locked: false }],
  activeLayer: 'layer-1',
  selected: [],
  clipboard: [],
  undoStack: [],
  redoStack: [],
  zoom: 1,
  panX: 0,
  panY: 0,
  gridSize: 20,
  showGrid: true,
  snapToGrid: true,
  showRulers: true,
  showInspector: true,
  showLayers: true,
  canvasBg: '#FFFFFF',
  filePath: null,
  nextId: 1,
  dragging: false,
  dragStart: null,
  dragOffset: null,
  resizing: false,
  resizeHandle: null,
  drawing: false,
  drawStart: null,
  connecting: false,
  connectStart: null,
  panning: false,
  panStart: null,
  editingText: null,
  shiftDown: false,
  altDown: false,
  spaceDown: false,
  selectionBox: null,
  groupCounter: 1
};

// ---- Canvas setup ----
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const container = document.getElementById('canvas-container');

function resizeCanvas() {
  canvas.width = container.clientWidth * window.devicePixelRatio;
  canvas.height = container.clientHeight * window.devicePixelRatio;
  canvas.style.width = container.clientWidth + 'px';
  canvas.style.height = container.clientHeight + 'px';
  ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
  render();
}

window.addEventListener('resize', resizeCanvas);
setTimeout(resizeCanvas, 50);

// ---- Helpers ----
function genId() { return 'obj-' + (state.nextId++); }

function snap(v) {
  if (!state.snapToGrid) return v;
  return Math.round(v / state.gridSize) * state.gridSize;
}

function screenToCanvas(sx, sy) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (sx - rect.left) / state.zoom - state.panX,
    y: (sy - rect.top) / state.zoom - state.panY
  };
}

function canvasToScreen(cx, cy) {
  return {
    x: (cx + state.panX) * state.zoom,
    y: (cy + state.panY) * state.zoom
  };
}

function cloneObj(obj) { return JSON.parse(JSON.stringify(obj)); }

function saveState() {
  state.undoStack.push(JSON.stringify(state.objects));
  if (state.undoStack.length > 100) state.undoStack.shift();
  state.redoStack = [];
}

function undo() {
  if (state.undoStack.length === 0) return;
  state.redoStack.push(JSON.stringify(state.objects));
  state.objects = JSON.parse(state.undoStack.pop());
  state.selected = [];
  render();
  updateInspector();
}

function redo() {
  if (state.redoStack.length === 0) return;
  state.undoStack.push(JSON.stringify(state.objects));
  state.objects = JSON.parse(state.redoStack.pop());
  state.selected = [];
  render();
  updateInspector();
}

// ---- Object creation ----
function createShape(type, x, y, w, h) {
  return {
    id: genId(),
    type: 'shape',
    shapeType: type,
    x, y, w, h,
    fill: '#FFFFFF',
    fillOpacity: 1,
    stroke: '#1A1A1A',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    rotation: 0,
    text: '',
    fontSize: 14,
    textColor: '#1A1A1A',
    shadow: false,
    layer: state.activeLayer,
    group: null
  };
}

function createLine(x1, y1, x2, y2) {
  return {
    id: genId(),
    type: 'line',
    x1, y1, x2, y2,
    stroke: '#1A1A1A',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    lineType: 'straight', // straight, orthogonal, curved
    shadow: false,
    layer: state.activeLayer,
    group: null
  };
}

function createConnection(fromId, toId, x1, y1, x2, y2) {
  return {
    id: genId(),
    type: 'connection',
    from: fromId,
    to: toId,
    x1, y1, x2, y2,
    stroke: '#1A1A1A',
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    lineType: 'curved',
    arrowEnd: true,
    arrowStart: false,
    shadow: false,
    layer: state.activeLayer,
    group: null
  };
}

function createTextObj(x, y) {
  return {
    id: genId(),
    type: 'text',
    x, y,
    w: 150,
    h: 30,
    text: 'Text',
    fontSize: 14,
    textColor: '#1A1A1A',
    fill: 'transparent',
    fillOpacity: 0,
    stroke: 'transparent',
    strokeWidth: 0,
    strokeStyle: 'solid',
    rotation: 0,
    shadow: false,
    layer: state.activeLayer,
    group: null
  };
}

// ---- Rendering ----
function render() {
  const w = container.clientWidth;
  const h = container.clientHeight;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.scale(state.zoom, state.zoom);
  ctx.translate(state.panX, state.panY);

  // Canvas background
  ctx.fillStyle = state.canvasBg;
  ctx.fillRect(-state.panX, -state.panY, w / state.zoom, h / state.zoom);

  // Grid
  if (state.showGrid) {
    drawGrid(w, h);
  }

  // Objects
  const visibleLayers = state.layers.filter(l => l.visible).map(l => l.id);
  for (const obj of state.objects) {
    if (!visibleLayers.includes(obj.layer)) continue;
    drawObject(obj);
  }

  // Selection highlights
  for (const id of state.selected) {
    const obj = state.objects.find(o => o.id === id);
    if (obj) drawSelection(obj);
  }

  // Selection box
  if (state.selectionBox) {
    const sb = state.selectionBox;
    ctx.strokeStyle = 'rgba(29, 106, 229, 0.6)';
    ctx.fillStyle = 'rgba(29, 106, 229, 0.08)';
    ctx.lineWidth = 1 / state.zoom;
    ctx.setLineDash([4 / state.zoom, 4 / state.zoom]);
    ctx.fillRect(sb.x, sb.y, sb.w, sb.h);
    ctx.strokeRect(sb.x, sb.y, sb.w, sb.h);
    ctx.setLineDash([]);
  }

  // Drawing preview
  if (state.drawing && state.drawStart) {
    drawDrawingPreview();
  }

  // Connection preview
  if (state.connecting && state.connectStart) {
    ctx.strokeStyle = 'rgba(29, 106, 229, 0.5)';
    ctx.lineWidth = 1.5 / state.zoom;
    ctx.setLineDash([6 / state.zoom, 4 / state.zoom]);
    ctx.beginPath();
    ctx.moveTo(state.connectStart.x, state.connectStart.y);
    ctx.lineTo(state.connectEnd.x, state.connectEnd.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();

  // Rulers
  if (state.showRulers) {
    drawRulers(w, h);
  }

  updateStatus();
}

function drawGrid(w, h) {
  const gs = state.gridSize;
  const startX = Math.floor((-state.panX) / gs) * gs;
  const startY = Math.floor((-state.panY) / gs) * gs;
  const endX = startX + w / state.zoom + gs;
  const endY = startY + h / state.zoom + gs;

  ctx.lineWidth = 0.5 / state.zoom;
  for (let x = startX; x < endX; x += gs) {
    ctx.strokeStyle = (x % (gs * 5) === 0) ? '#DCDCDC' : '#ECECEC';
    ctx.beginPath();
    ctx.moveTo(x, startY);
    ctx.lineTo(x, endY);
    ctx.stroke();
  }
  for (let y = startY; y < endY; y += gs) {
    ctx.strokeStyle = (y % (gs * 5) === 0) ? '#DCDCDC' : '#ECECEC';
    ctx.beginPath();
    ctx.moveTo(startX, y);
    ctx.lineTo(endX, y);
    ctx.stroke();
  }
}

function drawObject(obj) {
  ctx.save();

  if (obj.shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.12)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetX = 2;
    ctx.shadowOffsetY = 2;
  }

  if (obj.type === 'shape' || obj.type === 'text') {
    const cx = obj.x + obj.w / 2;
    const cy = obj.y + obj.h / 2;
    if (obj.rotation) {
      ctx.translate(cx, cy);
      ctx.rotate(obj.rotation * Math.PI / 180);
      ctx.translate(-cx, -cy);
    }

    // Set stroke dash
    setStrokeDash(ctx, obj);

    // Draw shape path
    ctx.beginPath();
    const st = obj.shapeType || (obj.type === 'text' ? 'rect' : 'rect');
    drawShapePath(ctx, st, obj.x, obj.y, obj.w, obj.h);

    // Fill
    if (obj.fill && obj.fill !== 'transparent') {
      ctx.globalAlpha = obj.fillOpacity != null ? obj.fillOpacity : 1;
      ctx.fillStyle = obj.fill;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Stroke
    if (obj.stroke && obj.stroke !== 'transparent' && obj.strokeWidth > 0) {
      ctx.strokeStyle = obj.stroke;
      ctx.lineWidth = obj.strokeWidth;
      ctx.stroke();
    }

    ctx.setLineDash([]);

    // Text
    if (obj.text) {
      ctx.fillStyle = obj.textColor || '#1A1A1A';
      ctx.font = `${obj.fontSize || 14}px "IBM Plex Sans", -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const lines = obj.text.split('\n');
      const lineHeight = (obj.fontSize || 14) * 1.4;
      const totalHeight = lines.length * lineHeight;
      const startY = obj.y + obj.h / 2 - totalHeight / 2 + lineHeight / 2;
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], obj.x + obj.w / 2, startY + i * lineHeight);
      }
    }
  } else if (obj.type === 'line') {
    setStrokeDash(ctx, obj);
    ctx.strokeStyle = obj.stroke;
    ctx.lineWidth = obj.strokeWidth;
    ctx.beginPath();
    ctx.moveTo(obj.x1, obj.y1);
    ctx.lineTo(obj.x2, obj.y2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (obj.type === 'connection') {
    updateConnectionEndpoints(obj);
    setStrokeDash(ctx, obj);
    ctx.strokeStyle = obj.stroke;
    ctx.lineWidth = obj.strokeWidth;
    ctx.beginPath();
    if (obj.lineType === 'curved') {
      const mx = (obj.x1 + obj.x2) / 2;
      ctx.moveTo(obj.x1, obj.y1);
      ctx.bezierCurveTo(mx, obj.y1, mx, obj.y2, obj.x2, obj.y2);
    } else {
      ctx.moveTo(obj.x1, obj.y1);
      ctx.lineTo(obj.x2, obj.y2);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Arrowhead
    if (obj.arrowEnd) {
      drawArrow(ctx, obj.x1, obj.y1, obj.x2, obj.y2, obj.stroke, obj.strokeWidth, obj.lineType);
    }
  }

  ctx.restore();
}

function drawShapePath(ctx, type, x, y, w, h) {
  switch (type) {
    case 'rect':
      ctx.rect(x, y, w, h);
      break;
    case 'roundRect':
      const r = Math.min(w, h) * 0.15;
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
      break;
    case 'ellipse':
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      break;
    case 'diamond':
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h / 2);
      ctx.lineTo(x + w / 2, y + h);
      ctx.lineTo(x, y + h / 2);
      ctx.closePath();
      break;
    case 'triangle':
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      break;
    case 'hexagon':
      const hx = w * 0.25;
      ctx.moveTo(x + hx, y);
      ctx.lineTo(x + w - hx, y);
      ctx.lineTo(x + w, y + h / 2);
      ctx.lineTo(x + w - hx, y + h);
      ctx.lineTo(x + hx, y + h);
      ctx.lineTo(x, y + h / 2);
      ctx.closePath();
      break;
    case 'star': {
      const cx = x + w / 2, cy = y + h / 2;
      const outerR = Math.min(w, h) / 2;
      const innerR = outerR * 0.4;
      for (let i = 0; i < 10; i++) {
        const angle = (i * Math.PI / 5) - Math.PI / 2;
        const radius = i % 2 === 0 ? outerR : innerR;
        const px = cx + Math.cos(angle) * radius * (w / (outerR * 2));
        const py = cy + Math.sin(angle) * radius * (h / (outerR * 2));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
    case 'cylinder': {
      const ry = h * 0.12;
      ctx.moveTo(x, y + ry);
      ctx.ellipse(x + w / 2, y + ry, w / 2, ry, 0, Math.PI, 0);
      ctx.lineTo(x + w, y + h - ry);
      ctx.ellipse(x + w / 2, y + h - ry, w / 2, ry, 0, 0, Math.PI);
      ctx.closePath();
      // Also draw top ellipse
      ctx.moveTo(x + w, y + ry);
      ctx.ellipse(x + w / 2, y + ry, w / 2, ry, 0, 0, Math.PI * 2);
      break;
    }
    default:
      ctx.rect(x, y, w, h);
  }
}

function setStrokeDash(ctx, obj) {
  if (obj.strokeStyle === 'dashed') {
    ctx.setLineDash([8, 4]);
  } else if (obj.strokeStyle === 'dotted') {
    ctx.setLineDash([2, 4]);
  } else {
    ctx.setLineDash([]);
  }
}

function drawArrow(ctx, x1, y1, x2, y2, color, width, lineType) {
  let angle;
  if (lineType === 'curved') {
    const mx = (x1 + x2) / 2;
    // Tangent at end of bezier
    const t = 0.98;
    const tx = 3 * (1-t) * (1-t) * (mx - x1) + 6 * (1-t) * t * (mx - mx) + 3 * t * t * (x2 - mx);
    const ty = 3 * (1-t) * (1-t) * (y1 - y1) + 6 * (1-t) * t * (y2 - y1) + 3 * t * t * (y2 - y2);
    angle = Math.atan2(ty, tx);
  } else {
    angle = Math.atan2(y2 - y1, x2 - x1);
  }
  const size = 10 + width;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - size * Math.cos(angle - 0.35), y2 - size * Math.sin(angle - 0.35));
  ctx.lineTo(x2 - size * Math.cos(angle + 0.35), y2 - size * Math.sin(angle + 0.35));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function updateConnectionEndpoints(conn) {
  if (conn.from) {
    const fromObj = state.objects.find(o => o.id === conn.from);
    if (fromObj && fromObj.type !== 'line') {
      conn.x1 = fromObj.x + fromObj.w / 2;
      conn.y1 = fromObj.y + fromObj.h / 2;
    }
  }
  if (conn.to) {
    const toObj = state.objects.find(o => o.id === conn.to);
    if (toObj && toObj.type !== 'line') {
      conn.x2 = toObj.x + toObj.w / 2;
      conn.y2 = toObj.y + toObj.h / 2;
    }
  }
}

function drawSelection(obj) {
  ctx.save();
  ctx.strokeStyle = '#1D6AE5';
  ctx.lineWidth = 1.5 / state.zoom;
  ctx.setLineDash([]);

  let bounds;
  if (obj.type === 'line') {
    bounds = {
      x: Math.min(obj.x1, obj.x2) - 4,
      y: Math.min(obj.y1, obj.y2) - 4,
      w: Math.abs(obj.x2 - obj.x1) + 8,
      h: Math.abs(obj.y2 - obj.y1) + 8
    };
  } else if (obj.type === 'connection') {
    updateConnectionEndpoints(obj);
    bounds = {
      x: Math.min(obj.x1, obj.x2) - 4,
      y: Math.min(obj.y1, obj.y2) - 4,
      w: Math.abs(obj.x2 - obj.x1) + 8,
      h: Math.abs(obj.y2 - obj.y1) + 8
    };
  } else {
    bounds = { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
  }

  ctx.strokeRect(bounds.x - 2, bounds.y - 2, bounds.w + 4, bounds.h + 4);

  // Handles
  if (obj.type !== 'connection') {
    const hs = 6 / state.zoom;
    ctx.fillStyle = '#FFFFFF';
    const handles = getHandles(bounds);
    for (const h of handles) {
      ctx.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
      ctx.strokeRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
    }
  }

  ctx.restore();
}

function getHandles(bounds) {
  const { x, y, w, h } = bounds;
  return [
    { pos: 'nw', x: x, y: y },
    { pos: 'n', x: x + w / 2, y: y },
    { pos: 'ne', x: x + w, y: y },
    { pos: 'e', x: x + w, y: y + h / 2 },
    { pos: 'se', x: x + w, y: y + h },
    { pos: 's', x: x + w / 2, y: y + h },
    { pos: 'sw', x: x, y: y + h },
    { pos: 'w', x: x, y: y + h / 2 }
  ];
}

function drawDrawingPreview() {
  const s = state.drawStart;
  const e = state.drawEnd;
  if (!e) return;

  ctx.save();
  ctx.strokeStyle = 'rgba(29, 106, 229, 0.6)';
  ctx.fillStyle = 'rgba(29, 106, 229, 0.05)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);

  if (state.tool === 'line') {
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(e.x, e.y);
    ctx.stroke();
  } else {
    let x = Math.min(s.x, e.x);
    let y = Math.min(s.y, e.y);
    let w = Math.abs(e.x - s.x);
    let h = Math.abs(e.y - s.y);
    if (state.shiftDown) { w = h = Math.max(w, h); }

    ctx.beginPath();
    const shapeType = state.tool === 'shape' ? state.shapeType :
                      state.tool === 'ellipse' ? 'ellipse' :
                      state.tool === 'diamond' ? 'diamond' : state.shapeType;
    drawShapePath(ctx, shapeType, x, y, w, h);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawRulers(w, h) {
  const rulerH = document.getElementById('ruler-h');
  const rulerV = document.getElementById('ruler-v');
  rulerH.width = (w - 24) * window.devicePixelRatio;
  rulerH.style.width = (w - 24) + 'px';
  rulerV.height = (h - 24) * window.devicePixelRatio;
  rulerV.style.height = (h - 24) + 'px';

  const ctxH = rulerH.getContext('2d');
  const ctxV = rulerV.getContext('2d');
  ctxH.scale(window.devicePixelRatio, window.devicePixelRatio);
  ctxV.scale(window.devicePixelRatio, window.devicePixelRatio);

  ctxH.clearRect(0, 0, w, 24);
  ctxV.clearRect(0, 0, 24, h);

  ctxH.fillStyle = ctxV.fillStyle = '#FFFFFF';
  ctxH.fillRect(0, 0, w, 24);
  ctxV.fillRect(0, 0, 24, h);

  ctxH.strokeStyle = ctxV.strokeStyle = '#CCCCCC';
  ctxH.fillStyle = ctxV.fillStyle = '#999999';
  ctxH.font = ctxV.font = '9px "IBM Plex Mono", monospace';

  const step = state.gridSize;
  const majorEvery = 5;

  // Horizontal
  const startX = Math.floor(-state.panX / step) * step;
  for (let cx = startX; cx < startX + w / state.zoom + step; cx += step) {
    const sx = (cx + state.panX) * state.zoom;
    const isMajor = cx % (step * majorEvery) === 0;
    ctxH.beginPath();
    ctxH.moveTo(sx, isMajor ? 8 : 16);
    ctxH.lineTo(sx, 24);
    ctxH.stroke();
    if (isMajor) {
      ctxH.fillText(cx.toString(), sx + 2, 8);
    }
  }

  // Vertical
  const startY = Math.floor(-state.panY / step) * step;
  for (let cy = startY; cy < startY + h / state.zoom + step; cy += step) {
    const sy = (cy + state.panY) * state.zoom;
    const isMajor = cy % (step * majorEvery) === 0;
    ctxV.beginPath();
    ctxV.moveTo(isMajor ? 8 : 16, sy);
    ctxV.lineTo(24, sy);
    ctxV.stroke();
    if (isMajor) {
      ctxV.save();
      ctxV.translate(8, sy + 2);
      ctxV.rotate(-Math.PI / 2);
      ctxV.fillText(cy.toString(), 0, 0);
      ctxV.restore();
    }
  }
}

// ---- Hit testing ----
function hitTest(x, y) {
  for (let i = state.objects.length - 1; i >= 0; i--) {
    const obj = state.objects[i];
    const layer = state.layers.find(l => l.id === obj.layer);
    if (layer && (!layer.visible || layer.locked)) continue;

    if (obj.type === 'shape' || obj.type === 'text') {
      if (x >= obj.x && x <= obj.x + obj.w && y >= obj.y && y <= obj.y + obj.h) {
        return obj;
      }
    } else if (obj.type === 'line') {
      if (distToSegment(x, y, obj.x1, obj.y1, obj.x2, obj.y2) < 6 / state.zoom) {
        return obj;
      }
    } else if (obj.type === 'connection') {
      updateConnectionEndpoints(obj);
      if (distToSegment(x, y, obj.x1, obj.y1, obj.x2, obj.y2) < 8 / state.zoom) {
        return obj;
      }
    }
  }
  return null;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function hitHandle(x, y) {
  if (state.selected.length !== 1) return null;
  const obj = state.objects.find(o => o.id === state.selected[0]);
  if (!obj || obj.type === 'line' || obj.type === 'connection') return null;

  const bounds = { x: obj.x, y: obj.y, w: obj.w, h: obj.h };
  const handles = getHandles(bounds);
  const threshold = 8 / state.zoom;
  for (const h of handles) {
    if (Math.abs(x - h.x) < threshold && Math.abs(y - h.y) < threshold) {
      return h;
    }
  }
  return null;
}

// ---- Mouse handling ----
canvas.addEventListener('mousedown', onMouseDown);
canvas.addEventListener('mousemove', onMouseMove);
canvas.addEventListener('mouseup', onMouseUp);
canvas.addEventListener('dblclick', onDblClick);
canvas.addEventListener('wheel', onWheel, { passive: false });
canvas.addEventListener('contextmenu', onContextMenu);

function onMouseDown(e) {
  const pos = screenToCanvas(e.clientX, e.clientY);

  // Space = pan
  if (state.spaceDown || state.tool === 'pan') {
    state.panning = true;
    state.panStart = { x: e.clientX, y: e.clientY, px: state.panX, py: state.panY };
    container.classList.add('cursor-panning');
    return;
  }

  // Zoom tool
  if (state.tool === 'zoom') {
    if (e.altKey) {
      state.zoom = Math.max(0.1, state.zoom / 1.3);
    } else {
      state.zoom = Math.min(10, state.zoom * 1.3);
    }
    updateZoomDisplay();
    render();
    return;
  }

  // Text tool
  if (state.tool === 'text') {
    saveState();
    const obj = createTextObj(snap(pos.x), snap(pos.y));
    state.objects.push(obj);
    state.selected = [obj.id];
    setTool('select');
    render();
    startTextEdit(obj);
    return;
  }

  // Drawing tools
  if (['shape', 'ellipse', 'diamond', 'line'].includes(state.tool)) {
    state.drawing = true;
    state.drawStart = { x: snap(pos.x), y: snap(pos.y) };
    state.drawEnd = { x: snap(pos.x), y: snap(pos.y) };
    return;
  }

  // Connection tool
  if (state.tool === 'connection') {
    const target = hitTest(pos.x, pos.y);
    state.connecting = true;
    state.connectStart = { x: pos.x, y: pos.y, obj: target ? target.id : null };
    state.connectEnd = { x: pos.x, y: pos.y };
    return;
  }

  // Select tool
  if (state.tool === 'select') {
    // Check resize handles first
    const handle = hitHandle(pos.x, pos.y);
    if (handle) {
      state.resizing = true;
      state.resizeHandle = handle;
      state.resizeStart = { x: pos.x, y: pos.y };
      const obj = state.objects.find(o => o.id === state.selected[0]);
      state.resizeOriginal = cloneObj(obj);
      saveState();
      return;
    }

    const hit = hitTest(pos.x, pos.y);
    if (hit) {
      if (e.shiftKey) {
        // Toggle selection
        const idx = state.selected.indexOf(hit.id);
        if (idx >= 0) state.selected.splice(idx, 1);
        else state.selected.push(hit.id);
      } else if (!state.selected.includes(hit.id)) {
        state.selected = [hit.id];
      }

      // Option+drag = duplicate
      if (e.altKey) {
        saveState();
        const clones = [];
        for (const id of state.selected) {
          const orig = state.objects.find(o => o.id === id);
          if (orig) {
            const clone = cloneObj(orig);
            clone.id = genId();
            state.objects.push(clone);
            clones.push(clone.id);
          }
        }
        state.selected = clones;
      }

      // Start drag
      state.dragging = true;
      state.dragStart = { x: pos.x, y: pos.y };
      state.dragOffset = {};
      for (const id of state.selected) {
        const obj = state.objects.find(o => o.id === id);
        if (obj) {
          if (obj.type === 'line' || obj.type === 'connection') {
            state.dragOffset[id] = { x1: obj.x1 - pos.x, y1: obj.y1 - pos.y, x2: obj.x2 - pos.x, y2: obj.y2 - pos.y };
          } else {
            state.dragOffset[id] = { x: obj.x - pos.x, y: obj.y - pos.y };
          }
        }
      }
      if (!e.altKey) saveState();
    } else {
      // Start selection box
      if (!e.shiftKey) state.selected = [];
      state.selectionBox = { x: pos.x, y: pos.y, w: 0, h: 0 };
    }
  }

  render();
  updateInspector();
}

function onMouseMove(e) {
  const pos = screenToCanvas(e.clientX, e.clientY);

  // Update status bar position
  document.getElementById('status-pos').textContent = `${Math.round(pos.x)}, ${Math.round(pos.y)}`;

  if (state.panning) {
    const dx = e.clientX - state.panStart.x;
    const dy = e.clientY - state.panStart.y;
    state.panX = state.panStart.px + dx / state.zoom;
    state.panY = state.panStart.py + dy / state.zoom;
    render();
    return;
  }

  if (state.drawing) {
    let x = pos.x, y = pos.y;
    if (state.snapToGrid) { x = snap(x); y = snap(y); }
    if (state.tool === 'line' && state.shiftDown) {
      // Constrain to 45-degree angles
      const dx = x - state.drawStart.x;
      const dy = y - state.drawStart.y;
      const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      const dist = Math.hypot(dx, dy);
      x = state.drawStart.x + Math.cos(angle) * dist;
      y = state.drawStart.y + Math.sin(angle) * dist;
    }
    state.drawEnd = { x, y };
    render();
    return;
  }

  if (state.connecting) {
    state.connectEnd = { x: pos.x, y: pos.y };
    render();
    return;
  }

  if (state.resizing) {
    const obj = state.objects.find(o => o.id === state.selected[0]);
    if (!obj) return;
    const orig = state.resizeOriginal;
    const dx = pos.x - state.resizeStart.x;
    const dy = pos.y - state.resizeStart.y;
    const h = state.resizeHandle.pos;

    let nx = orig.x, ny = orig.y, nw = orig.w, nh = orig.h;

    if (h.includes('e')) nw = Math.max(10, orig.w + dx);
    if (h.includes('w')) { nx = orig.x + dx; nw = Math.max(10, orig.w - dx); }
    if (h.includes('s')) nh = Math.max(10, orig.h + dy);
    if (h.includes('n')) { ny = orig.y + dy; nh = Math.max(10, orig.h - dy); }

    if (state.shiftDown) {
      const aspect = orig.w / orig.h;
      if (h === 'se' || h === 'nw' || h === 'ne' || h === 'sw') {
        nh = nw / aspect;
      }
    }

    obj.x = state.snapToGrid ? snap(nx) : nx;
    obj.y = state.snapToGrid ? snap(ny) : ny;
    obj.w = state.snapToGrid ? snap(nw) : nw;
    obj.h = state.snapToGrid ? snap(nh) : nh;

    render();
    updateInspector();
    return;
  }

  if (state.dragging) {
    for (const id of state.selected) {
      const obj = state.objects.find(o => o.id === id);
      if (!obj) continue;
      const off = state.dragOffset[id];
      if (obj.type === 'line' || (obj.type === 'connection' && !obj.from && !obj.to)) {
        obj.x1 = snap(pos.x + off.x1);
        obj.y1 = snap(pos.y + off.y1);
        obj.x2 = snap(pos.x + off.x2);
        obj.y2 = snap(pos.y + off.y2);
      } else if (obj.type !== 'connection') {
        obj.x = snap(pos.x + off.x);
        obj.y = snap(pos.y + off.y);
      }
    }
    render();
    updateInspector();
    return;
  }

  if (state.selectionBox) {
    state.selectionBox.w = pos.x - state.selectionBox.x;
    state.selectionBox.h = pos.y - state.selectionBox.y;
    render();
    return;
  }

  // Change cursor based on handle hover
  if (state.tool === 'select') {
    const handle = hitHandle(pos.x, pos.y);
    if (handle) {
      const cursors = { nw: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', se: 'nwse-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };
      canvas.style.cursor = cursors[handle.pos] || 'default';
    } else {
      const hit = hitTest(pos.x, pos.y);
      canvas.style.cursor = hit ? 'move' : 'default';
    }
  }
}

function onMouseUp(e) {
  const pos = screenToCanvas(e.clientX, e.clientY);

  if (state.panning) {
    state.panning = false;
    container.classList.remove('cursor-panning');
    return;
  }

  if (state.drawing && state.drawStart && state.drawEnd) {
    const s = state.drawStart;
    const en = state.drawEnd;

    if (state.tool === 'line') {
      if (Math.hypot(en.x - s.x, en.y - s.y) > 5) {
        saveState();
        const obj = createLine(s.x, s.y, en.x, en.y);
        state.objects.push(obj);
        state.selected = [obj.id];
      }
    } else {
      let x = Math.min(s.x, en.x);
      let y = Math.min(s.y, en.y);
      let w = Math.abs(en.x - s.x);
      let h = Math.abs(en.y - s.y);
      if (state.shiftDown) { w = h = Math.max(w, h); }
      if (w > 5 && h > 5) {
        saveState();
        const shapeType = state.tool === 'shape' ? state.shapeType :
                          state.tool === 'ellipse' ? 'ellipse' :
                          state.tool === 'diamond' ? 'diamond' : state.shapeType;
        const obj = createShape(shapeType, x, y, w, h);
        state.objects.push(obj);
        state.selected = [obj.id];
      }
    }
    state.drawing = false;
    state.drawStart = null;
    state.drawEnd = null;
    render();
    updateInspector();
    return;
  }

  if (state.connecting) {
    const target = hitTest(pos.x, pos.y);
    const fromId = state.connectStart.obj;
    const toId = target ? target.id : null;
    if (fromId || toId) {
      saveState();
      const conn = createConnection(
        fromId, toId,
        state.connectStart.x, state.connectStart.y,
        pos.x, pos.y
      );
      state.objects.push(conn);
      state.selected = [conn.id];
    }
    state.connecting = false;
    state.connectStart = null;
    state.connectEnd = null;
    render();
    updateInspector();
    return;
  }

  if (state.resizing) {
    state.resizing = false;
    state.resizeHandle = null;
    return;
  }

  if (state.dragging) {
    state.dragging = false;
    return;
  }

  if (state.selectionBox) {
    const sb = state.selectionBox;
    const bx = Math.min(sb.x, sb.x + sb.w);
    const by = Math.min(sb.y, sb.y + sb.h);
    const bw = Math.abs(sb.w);
    const bh = Math.abs(sb.h);
    if (bw > 2 || bh > 2) {
      for (const obj of state.objects) {
        if (obj.type === 'shape' || obj.type === 'text') {
          if (obj.x >= bx && obj.y >= by && obj.x + obj.w <= bx + bw && obj.y + obj.h <= by + bh) {
            if (!state.selected.includes(obj.id)) state.selected.push(obj.id);
          }
        }
      }
    }
    state.selectionBox = null;
    render();
    updateInspector();
  }
}

function onDblClick(e) {
  const pos = screenToCanvas(e.clientX, e.clientY);
  const hit = hitTest(pos.x, pos.y);
  if (hit && (hit.type === 'shape' || hit.type === 'text')) {
    startTextEdit(hit);
  }
}

function onWheel(e) {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) {
    const delta = e.deltaY > 0 ? 0.9 : 1.1;
    state.zoom = Math.min(10, Math.max(0.1, state.zoom * delta));
    updateZoomDisplay();
  } else {
    state.panX -= e.deltaX / state.zoom;
    state.panY -= e.deltaY / state.zoom;
  }
  render();
}

// ---- Text editing ----
function startTextEdit(obj) {
  state.editingText = obj.id;
  const screen = canvasToScreen(obj.x, obj.y);
  const overlay = document.createElement('div');
  overlay.className = 'text-edit-overlay';
  overlay.style.left = screen.x + 'px';
  overlay.style.top = screen.y + 'px';

  const textarea = document.createElement('textarea');
  textarea.style.width = (obj.w * state.zoom) + 'px';
  textarea.style.height = (obj.h * state.zoom) + 'px';
  textarea.style.fontSize = (obj.fontSize * state.zoom) + 'px';
  textarea.value = obj.text || '';
  overlay.appendChild(textarea);
  container.appendChild(overlay);

  textarea.focus();
  textarea.select();

  const finish = () => {
    saveState();
    obj.text = textarea.value;
    overlay.remove();
    state.editingText = null;
    render();
  };

  textarea.addEventListener('blur', finish);
  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { textarea.blur(); }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); textarea.blur(); }
    e.stopPropagation();
  });
}

// ---- Keyboard shortcuts ----
document.addEventListener('keydown', (e) => {
  if (state.editingText) return;

  const cmd = e.metaKey || e.ctrlKey;
  state.shiftDown = e.shiftKey;
  state.altDown = e.altKey;

  // Space for panning
  if (e.code === 'Space' && !cmd) {
    e.preventDefault();
    state.spaceDown = true;
    container.classList.add('cursor-pan');
    return;
  }

  // Tool shortcuts (single key, no modifier)
  if (!cmd && !e.altKey) {
    switch (e.key.toLowerCase()) {
      case 'v': setTool('select'); return;
      case 's': setTool('shape'); return;
      case 'e': setTool('ellipse'); return;
      case 'd': setTool('diamond'); return;
      case 'l': setTool('line'); return;
      case 'c': setTool('connection'); return;
      case 't': setTool('text'); return;
      case 'z': if (!cmd) { setTool('zoom'); return; } break;
      case '?': toggleShortcutHelp(); return;
      case 'escape':
        state.selected = [];
        setTool('select');
        render();
        updateInspector();
        return;
      case 'tab':
        e.preventDefault();
        selectNextObject(e.shiftKey);
        return;
      case 'enter':
        if (state.selected.length === 1) {
          const obj = state.objects.find(o => o.id === state.selected[0]);
          if (obj && (obj.type === 'shape' || obj.type === 'text')) {
            startTextEdit(obj);
          }
        }
        return;
      case 'delete':
      case 'backspace':
        deleteSelected();
        return;
      case 'arrowleft':
        nudgeSelected(e.shiftKey ? -10 : -1, 0);
        return;
      case 'arrowright':
        nudgeSelected(e.shiftKey ? 10 : 1, 0);
        return;
      case 'arrowup':
        nudgeSelected(0, e.shiftKey ? -10 : -1);
        return;
      case 'arrowdown':
        nudgeSelected(0, e.shiftKey ? 10 : 1);
        return;
    }
  }

  // Cmd shortcuts
  if (cmd) {
    switch (e.key.toLowerCase()) {
      case 'z':
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
        return;
      case 'a':
        e.preventDefault();
        state.selected = state.objects.map(o => o.id);
        render();
        updateInspector();
        return;
      case 'd':
        e.preventDefault();
        duplicateSelected();
        return;
      case 'c':
        e.preventDefault();
        copySelected();
        return;
      case 'x':
        e.preventDefault();
        copySelected();
        deleteSelected();
        return;
      case 'v':
        e.preventDefault();
        pasteClipboard();
        return;
      case '=':
      case '+':
        e.preventDefault();
        state.zoom = Math.min(10, state.zoom * 1.2);
        updateZoomDisplay();
        render();
        return;
      case '-':
        e.preventDefault();
        state.zoom = Math.max(0.1, state.zoom / 1.2);
        updateZoomDisplay();
        render();
        return;
      case '0':
        e.preventDefault();
        if (e.shiftKey) zoomToFit(); else { state.zoom = 1; updateZoomDisplay(); render(); }
        return;
      case 'g':
        e.preventDefault();
        if (e.shiftKey) groupSelected();
        return;
      case 'u':
        e.preventDefault();
        if (e.shiftKey) ungroupSelected();
        return;
      case '\\':
        e.preventDefault();
        if (e.shiftKey) toggleGrid(); else toggleSnap();
        return;
      case 'r':
        e.preventDefault();
        toggleRulers();
        return;
      case 'i':
        if (e.shiftKey) { e.preventDefault(); toggleInspector(); return; }
        break;
      case 'l':
        e.preventDefault();
        toggleLayers();
        return;
      case 'n':
        if (e.shiftKey) { e.preventDefault(); addLayer(); return; }
        break;
      case 'b':
        if (e.shiftKey) { e.preventDefault(); sendBackward(); return; }
        if (e.altKey) { e.preventDefault(); sendToBack(); return; }
        break;
      case 'f':
        if (e.shiftKey && !e.altKey) { e.preventDefault(); bringForward(); return; }
        if (e.altKey) { e.preventDefault(); bringToFront(); return; }
        break;
    }
  }
});

document.addEventListener('keyup', (e) => {
  state.shiftDown = e.shiftKey;
  state.altDown = e.altKey;
  if (e.code === 'Space') {
    state.spaceDown = false;
    container.classList.remove('cursor-pan');
  }
});

// ---- Tool switching ----
function setTool(tool) {
  state.tool = tool;

  // Update toolbar buttons
  document.querySelectorAll('#toolbar .tool-group button').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById('tool-' + tool);
  if (btn) btn.classList.add('active');

  // Update cursor
  canvas.className = '';
  const cursorMap = { select: 'cursor-select', shape: 'cursor-shape', ellipse: 'cursor-shape', diamond: 'cursor-shape', line: 'cursor-line', connection: 'cursor-line', text: 'cursor-text', pan: 'cursor-pan', zoom: 'cursor-zoom' };
  canvas.classList.add(cursorMap[tool] || 'cursor-select');

  // Status
  const nameMap = { select: 'Select', shape: 'Shape', ellipse: 'Ellipse', diamond: 'Diamond', line: 'Line', connection: 'Connection', text: 'Text', pan: 'Pan', zoom: 'Zoom' };
  document.getElementById('status-tool').textContent = nameMap[tool] || tool;
}

// Toolbar button clicks
document.getElementById('tool-select').addEventListener('click', () => setTool('select'));
document.getElementById('tool-shape').addEventListener('click', () => setTool('shape'));
document.getElementById('tool-ellipse').addEventListener('click', () => setTool('ellipse'));
document.getElementById('tool-diamond').addEventListener('click', () => setTool('diamond'));
document.getElementById('tool-line').addEventListener('click', () => setTool('line'));
document.getElementById('tool-connection').addEventListener('click', () => setTool('connection'));
document.getElementById('tool-text').addEventListener('click', () => setTool('text'));
document.getElementById('tool-pan').addEventListener('click', () => setTool('pan'));
document.getElementById('tool-zoom').addEventListener('click', () => setTool('zoom'));

// Shape palette
document.querySelectorAll('.shape-palette button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.shape-palette button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.shapeType = btn.dataset.shape;
  });
});

// ---- Object operations ----
function deleteSelected() {
  if (state.selected.length === 0) return;
  saveState();
  state.objects = state.objects.filter(o => !state.selected.includes(o.id));
  state.selected = [];
  render();
  updateInspector();
}

function duplicateSelected() {
  if (state.selected.length === 0) return;
  saveState();
  const clones = [];
  for (const id of state.selected) {
    const orig = state.objects.find(o => o.id === id);
    if (orig) {
      const clone = cloneObj(orig);
      clone.id = genId();
      if (clone.type === 'shape' || clone.type === 'text') {
        clone.x += 20;
        clone.y += 20;
      } else if (clone.type === 'line') {
        clone.x1 += 20; clone.y1 += 20;
        clone.x2 += 20; clone.y2 += 20;
      }
      state.objects.push(clone);
      clones.push(clone.id);
    }
  }
  state.selected = clones;
  render();
  updateInspector();
}

function copySelected() {
  state.clipboard = state.selected.map(id => {
    const obj = state.objects.find(o => o.id === id);
    return obj ? cloneObj(obj) : null;
  }).filter(Boolean);
}

function pasteClipboard() {
  if (state.clipboard.length === 0) return;
  saveState();
  const newIds = [];
  for (const orig of state.clipboard) {
    const clone = cloneObj(orig);
    clone.id = genId();
    if (clone.type === 'shape' || clone.type === 'text') {
      clone.x += 20;
      clone.y += 20;
    }
    state.objects.push(clone);
    newIds.push(clone.id);
  }
  state.selected = newIds;
  state.clipboard = state.clipboard.map(o => {
    const c = cloneObj(o);
    if (c.type === 'shape' || c.type === 'text') { c.x += 20; c.y += 20; }
    return c;
  });
  render();
  updateInspector();
}

function selectNextObject(reverse) {
  if (state.objects.length === 0) return;
  if (state.selected.length === 0) {
    state.selected = [state.objects[0].id];
  } else {
    const idx = state.objects.findIndex(o => o.id === state.selected[0]);
    const next = reverse ? (idx - 1 + state.objects.length) % state.objects.length : (idx + 1) % state.objects.length;
    state.selected = [state.objects[next].id];
  }
  render();
  updateInspector();
}

function nudgeSelected(dx, dy) {
  if (state.selected.length === 0) return;
  saveState();
  for (const id of state.selected) {
    const obj = state.objects.find(o => o.id === id);
    if (!obj) continue;
    if (obj.type === 'shape' || obj.type === 'text') {
      obj.x += dx;
      obj.y += dy;
    } else if (obj.type === 'line') {
      obj.x1 += dx; obj.y1 += dy;
      obj.x2 += dx; obj.y2 += dy;
    }
  }
  render();
  updateInspector();
}

// ---- Z-order ----
function bringToFront() {
  if (state.selected.length === 0) return;
  saveState();
  const sel = state.objects.filter(o => state.selected.includes(o.id));
  state.objects = state.objects.filter(o => !state.selected.includes(o.id));
  state.objects.push(...sel);
  render();
}

function sendToBack() {
  if (state.selected.length === 0) return;
  saveState();
  const sel = state.objects.filter(o => state.selected.includes(o.id));
  state.objects = state.objects.filter(o => !state.selected.includes(o.id));
  state.objects.unshift(...sel);
  render();
}

function bringForward() {
  if (state.selected.length !== 1) return;
  const idx = state.objects.findIndex(o => o.id === state.selected[0]);
  if (idx < state.objects.length - 1) {
    saveState();
    [state.objects[idx], state.objects[idx + 1]] = [state.objects[idx + 1], state.objects[idx]];
    render();
  }
}

function sendBackward() {
  if (state.selected.length !== 1) return;
  const idx = state.objects.findIndex(o => o.id === state.selected[0]);
  if (idx > 0) {
    saveState();
    [state.objects[idx], state.objects[idx - 1]] = [state.objects[idx - 1], state.objects[idx]];
    render();
  }
}

// ---- Grouping ----
function groupSelected() {
  if (state.selected.length < 2) return;
  saveState();
  const groupId = 'group-' + (state.groupCounter++);
  for (const id of state.selected) {
    const obj = state.objects.find(o => o.id === id);
    if (obj) obj.group = groupId;
  }
  render();
}

function ungroupSelected() {
  if (state.selected.length === 0) return;
  saveState();
  const groups = new Set();
  for (const id of state.selected) {
    const obj = state.objects.find(o => o.id === id);
    if (obj && obj.group) groups.add(obj.group);
  }
  for (const obj of state.objects) {
    if (groups.has(obj.group)) obj.group = null;
  }
  render();
}

// ---- Alignment ----
function alignObjects(mode) {
  if (state.selected.length < 2) return;
  saveState();
  const objs = state.selected.map(id => state.objects.find(o => o.id === id)).filter(o => o && o.type !== 'line' && o.type !== 'connection');
  if (objs.length < 2) return;

  switch (mode) {
    case 'left': {
      const minX = Math.min(...objs.map(o => o.x));
      objs.forEach(o => o.x = minX);
      break;
    }
    case 'center': {
      const cx = objs.reduce((s, o) => s + o.x + o.w / 2, 0) / objs.length;
      objs.forEach(o => o.x = cx - o.w / 2);
      break;
    }
    case 'right': {
      const maxX = Math.max(...objs.map(o => o.x + o.w));
      objs.forEach(o => o.x = maxX - o.w);
      break;
    }
    case 'top': {
      const minY = Math.min(...objs.map(o => o.y));
      objs.forEach(o => o.y = minY);
      break;
    }
    case 'middle': {
      const cy = objs.reduce((s, o) => s + o.y + o.h / 2, 0) / objs.length;
      objs.forEach(o => o.y = cy - o.h / 2);
      break;
    }
    case 'bottom': {
      const maxY = Math.max(...objs.map(o => o.y + o.h));
      objs.forEach(o => o.y = maxY - o.h);
      break;
    }
  }
  render();
  updateInspector();
}

function distributeObjects(axis) {
  if (state.selected.length < 3) return;
  saveState();
  const objs = state.selected.map(id => state.objects.find(o => o.id === id)).filter(o => o && o.type !== 'line' && o.type !== 'connection');
  if (objs.length < 3) return;

  if (axis === 'h') {
    objs.sort((a, b) => a.x - b.x);
    const totalWidth = objs.reduce((s, o) => s + o.w, 0);
    const span = (objs[objs.length - 1].x + objs[objs.length - 1].w) - objs[0].x;
    const gap = (span - totalWidth) / (objs.length - 1);
    let curX = objs[0].x;
    for (const o of objs) {
      o.x = curX;
      curX += o.w + gap;
    }
  } else {
    objs.sort((a, b) => a.y - b.y);
    const totalHeight = objs.reduce((s, o) => s + o.h, 0);
    const span = (objs[objs.length - 1].y + objs[objs.length - 1].h) - objs[0].y;
    const gap = (span - totalHeight) / (objs.length - 1);
    let curY = objs[0].y;
    for (const o of objs) {
      o.y = curY;
      curY += o.h + gap;
    }
  }
  render();
  updateInspector();
}

// ---- Auto layout (simple force-directed) ----
function autoLayout() {
  const shapes = state.objects.filter(o => o.type === 'shape' || o.type === 'text');
  if (shapes.length < 2) return;
  saveState();

  // Simple force-directed layout
  const iterations = 50;
  const repulsion = 5000;
  const attraction = 0.01;
  const damping = 0.9;

  const nodes = shapes.map(s => ({ obj: s, vx: 0, vy: 0 }));

  // Find connections
  const connections = state.objects.filter(o => o.type === 'connection');

  for (let iter = 0; iter < iterations; iter++) {
    // Repulsion between all nodes
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        const dx = (b.obj.x + b.obj.w / 2) - (a.obj.x + a.obj.w / 2);
        const dy = (b.obj.y + b.obj.h / 2) - (a.obj.y + a.obj.h / 2);
        const dist = Math.max(1, Math.hypot(dx, dy));
        const force = repulsion / (dist * dist);
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        a.vx -= fx; a.vy -= fy;
        b.vx += fx; b.vy += fy;
      }
    }

    // Attraction along connections
    for (const conn of connections) {
      const fromNode = nodes.find(n => n.obj.id === conn.from);
      const toNode = nodes.find(n => n.obj.id === conn.to);
      if (fromNode && toNode) {
        const dx = (toNode.obj.x + toNode.obj.w / 2) - (fromNode.obj.x + fromNode.obj.w / 2);
        const dy = (toNode.obj.y + toNode.obj.h / 2) - (fromNode.obj.y + fromNode.obj.h / 2);
        const fx = dx * attraction;
        const fy = dy * attraction;
        fromNode.vx += fx; fromNode.vy += fy;
        toNode.vx -= fx; toNode.vy -= fy;
      }
    }

    // Apply velocity
    for (const node of nodes) {
      node.vx *= damping;
      node.vy *= damping;
      node.obj.x += node.vx;
      node.obj.y += node.vy;
    }
  }

  // Snap to grid
  for (const node of nodes) {
    node.obj.x = snap(node.obj.x);
    node.obj.y = snap(node.obj.y);
  }

  render();
}

// ---- View toggles ----
function toggleGrid() {
  state.showGrid = !state.showGrid;
  document.getElementById('status-grid').textContent = `Grid: ${state.showGrid ? 'On' : 'Off'}`;
  document.getElementById('btn-grid-toggle').classList.toggle('active', state.showGrid);
  render();
}

function toggleSnap() {
  state.snapToGrid = !state.snapToGrid;
  document.getElementById('status-snap').textContent = `Snap: ${state.snapToGrid ? 'On' : 'Off'}`;
  document.getElementById('btn-snap-toggle').classList.toggle('active', state.snapToGrid);
}

function toggleRulers() {
  state.showRulers = !state.showRulers;
  document.getElementById('ruler-h').classList.toggle('hidden', !state.showRulers);
  document.getElementById('ruler-v').classList.toggle('hidden', !state.showRulers);
  document.getElementById('ruler-corner').classList.toggle('hidden', !state.showRulers);
  render();
}

function toggleInspector() {
  state.showInspector = !state.showInspector;
  document.getElementById('inspector').classList.toggle('hidden', !state.showInspector);
}

function toggleLayers() {
  state.showLayers = !state.showLayers;
  document.getElementById('sidebar').classList.toggle('hidden', !state.showLayers);
}

function zoomToFit() {
  if (state.objects.length === 0) { state.zoom = 1; state.panX = 0; state.panY = 0; updateZoomDisplay(); render(); return; }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const obj of state.objects) {
    if (obj.type === 'shape' || obj.type === 'text') {
      minX = Math.min(minX, obj.x);
      minY = Math.min(minY, obj.y);
      maxX = Math.max(maxX, obj.x + obj.w);
      maxY = Math.max(maxY, obj.y + obj.h);
    } else if (obj.type === 'line') {
      minX = Math.min(minX, obj.x1, obj.x2);
      minY = Math.min(minY, obj.y1, obj.y2);
      maxX = Math.max(maxX, obj.x1, obj.x2);
      maxY = Math.max(maxY, obj.y1, obj.y2);
    }
  }
  const pad = 60;
  const cw = container.clientWidth;
  const ch = container.clientHeight;
  const contentW = maxX - minX + pad * 2;
  const contentH = maxY - minY + pad * 2;
  state.zoom = Math.min(cw / contentW, ch / contentH, 2);
  state.panX = -minX + pad + (cw / state.zoom - contentW) / 2;
  state.panY = -minY + pad + (ch / state.zoom - contentH) / 2;
  updateZoomDisplay();
  render();
}

function updateZoomDisplay() {
  document.getElementById('zoom-display').textContent = Math.round(state.zoom * 100) + '%';
}

document.getElementById('zoom-display').addEventListener('click', () => {
  state.zoom = 1;
  state.panX = 0;
  state.panY = 0;
  updateZoomDisplay();
  render();
});

function toggleShortcutHelp() {
  document.getElementById('shortcut-help').classList.toggle('visible');
}

document.getElementById('shortcut-help').addEventListener('click', (e) => {
  if (e.target === document.getElementById('shortcut-help')) {
    toggleShortcutHelp();
  }
});

// ---- Grid & snap toolbar buttons ----
document.getElementById('btn-grid-toggle').addEventListener('click', toggleGrid);
document.getElementById('btn-snap-toggle').addEventListener('click', toggleSnap);
document.getElementById('btn-grid-toggle').classList.add('active');
document.getElementById('btn-snap-toggle').classList.add('active');

// ---- Inspector updates ----
function updateInspector() {
  const hasSel = state.selected.length > 0;
  const obj = hasSel ? state.objects.find(o => o.id === state.selected[0]) : null;

  document.getElementById('inspector-object').style.display = (obj && obj.type !== 'connection') ? '' : 'none';
  document.getElementById('inspector-fill').style.display = (obj && obj.type !== 'line' && obj.type !== 'connection') ? '' : 'none';
  document.getElementById('inspector-stroke').style.display = obj ? '' : 'none';
  document.getElementById('inspector-text-style').style.display = (obj && (obj.type === 'shape' || obj.type === 'text')) ? '' : 'none';
  document.getElementById('inspector-shadow').style.display = obj ? '' : 'none';

  if (obj) {
    if (obj.type === 'shape' || obj.type === 'text') {
      document.getElementById('inp-x').value = Math.round(obj.x);
      document.getElementById('inp-y').value = Math.round(obj.y);
      document.getElementById('inp-w').value = Math.round(obj.w);
      document.getElementById('inp-h').value = Math.round(obj.h);
      document.getElementById('inp-rotation').value = obj.rotation || 0;
    } else if (obj.type === 'line') {
      document.getElementById('inp-x').value = Math.round(obj.x1);
      document.getElementById('inp-y').value = Math.round(obj.y1);
      document.getElementById('inp-w').value = Math.round(Math.abs(obj.x2 - obj.x1));
      document.getElementById('inp-h').value = Math.round(Math.abs(obj.y2 - obj.y1));
    }

    if (obj.fill !== undefined) {
      document.getElementById('inp-fill').value = obj.fill === 'transparent' ? '#FFFFFF' : obj.fill;
      document.getElementById('inp-fill-opacity').value = obj.fillOpacity != null ? obj.fillOpacity : 1;
    }
    document.getElementById('inp-stroke').value = obj.stroke || '#1A1A1A';
    document.getElementById('inp-stroke-width').value = obj.strokeWidth || 1.5;
    document.getElementById('inp-stroke-style').value = obj.strokeStyle || 'solid';

    if (obj.fontSize !== undefined) {
      document.getElementById('inp-font-size').value = obj.fontSize || 14;
      document.getElementById('inp-text-color').value = obj.textColor || '#1A1A1A';
    }
    document.getElementById('inp-shadow').checked = obj.shadow || false;
  }

  document.getElementById('status-objects').textContent = `${state.objects.length} objects`;
  document.getElementById('status-selection').textContent = state.selected.length > 0 ? `${state.selected.length} selected` : '';
}

// Inspector input handlers
function bindInspectorInput(id, prop, parser) {
  const el = document.getElementById(id);
  el.addEventListener('input', () => {
    for (const sid of state.selected) {
      const obj = state.objects.find(o => o.id === sid);
      if (obj) obj[prop] = parser ? parser(el.value) : el.value;
    }
    render();
  });
  el.addEventListener('change', () => {
    saveState();
    for (const sid of state.selected) {
      const obj = state.objects.find(o => o.id === sid);
      if (obj) obj[prop] = parser ? parser(el.value) : el.value;
    }
    render();
  });
}

bindInspectorInput('inp-x', 'x', Number);
bindInspectorInput('inp-y', 'y', Number);
bindInspectorInput('inp-w', 'w', Number);
bindInspectorInput('inp-h', 'h', Number);
bindInspectorInput('inp-rotation', 'rotation', Number);
bindInspectorInput('inp-fill', 'fill');
bindInspectorInput('inp-fill-opacity', 'fillOpacity', Number);
bindInspectorInput('inp-stroke', 'stroke');
bindInspectorInput('inp-stroke-width', 'strokeWidth', Number);
bindInspectorInput('inp-stroke-style', 'strokeStyle');
bindInspectorInput('inp-font-size', 'fontSize', Number);
bindInspectorInput('inp-text-color', 'textColor');
document.getElementById('inp-shadow').addEventListener('change', (e) => {
  saveState();
  for (const sid of state.selected) {
    const obj = state.objects.find(o => o.id === sid);
    if (obj) obj.shadow = e.target.checked;
  }
  render();
});

// Canvas background
document.getElementById('inp-canvas-bg').addEventListener('input', (e) => {
  state.canvasBg = e.target.value;
  render();
});

document.getElementById('inp-grid-size').addEventListener('change', (e) => {
  state.gridSize = Number(e.target.value);
  render();
});

// ---- Layer management ----
function renderLayers() {
  const list = document.getElementById('layer-list');
  list.innerHTML = '';
  for (const layer of state.layers) {
    const el = document.createElement('div');
    el.className = 'layer-item' + (layer.id === state.activeLayer ? ' active' : '');
    el.innerHTML = `
      <svg class="layer-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
        <rect x="2" y="2" width="12" height="12" rx="2"/>
      </svg>
      <span class="layer-name">${layer.name}</span>
      <span class="layer-actions">
        <button title="${layer.visible ? 'Hide' : 'Show'}" data-action="toggle-visible">${layer.visible ? '◉' : '○'}</button>
        <button title="${layer.locked ? 'Unlock' : 'Lock'}" data-action="toggle-lock">${layer.locked ? '🔒' : '🔓'}</button>
      </span>
    `;
    el.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'toggle-visible') {
        layer.visible = !layer.visible;
        renderLayers();
        render();
        return;
      }
      if (e.target.dataset.action === 'toggle-lock') {
        layer.locked = !layer.locked;
        renderLayers();
        return;
      }
      state.activeLayer = layer.id;
      renderLayers();
    });
    list.appendChild(el);
  }
}

function addLayer() {
  const id = 'layer-' + (state.layers.length + 1);
  state.layers.push({ id, name: `Layer ${state.layers.length + 1}`, visible: true, locked: false });
  state.activeLayer = id;
  renderLayers();
}

document.getElementById('btn-add-layer').addEventListener('click', addLayer);
renderLayers();

// ---- Status bar ----
function updateStatus() {
  document.getElementById('status-objects').textContent = `${state.objects.length} objects`;
  document.getElementById('status-selection').textContent = state.selected.length > 0 ? `${state.selected.length} selected` : '';
}

// ---- Context menu ----
function onContextMenu(e) {
  e.preventDefault();
  removeContextMenu();

  const pos = screenToCanvas(e.clientX, e.clientY);
  const hit = hitTest(pos.x, pos.y);
  if (hit && !state.selected.includes(hit.id)) {
    state.selected = [hit.id];
    render();
    updateInspector();
  }

  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.style.left = e.clientX + 'px';
  menu.style.top = e.clientY + 'px';

  const items = state.selected.length > 0 ? [
    { label: 'Cut', shortcut: '⌘X', action: () => { copySelected(); deleteSelected(); } },
    { label: 'Copy', shortcut: '⌘C', action: copySelected },
    { label: 'Paste', shortcut: '⌘V', action: pasteClipboard },
    { label: 'Duplicate', shortcut: '⌘D', action: duplicateSelected },
    { type: 'separator' },
    { label: 'Bring to Front', shortcut: '⌘⌥F', action: bringToFront },
    { label: 'Send to Back', shortcut: '⌘⌥B', action: sendToBack },
    { type: 'separator' },
    { label: 'Group', shortcut: '⌘⇧G', action: groupSelected },
    { label: 'Ungroup', shortcut: '⌘⇧U', action: ungroupSelected },
    { type: 'separator' },
    { label: 'Delete', shortcut: '⌫', action: deleteSelected }
  ] : [
    { label: 'Paste', shortcut: '⌘V', action: pasteClipboard },
    { type: 'separator' },
    { label: 'Select All', shortcut: '⌘A', action: () => { state.selected = state.objects.map(o => o.id); render(); updateInspector(); } },
    { type: 'separator' },
    { label: 'Zoom to Fit', shortcut: '⌘⇧0', action: zoomToFit },
    { label: 'Toggle Grid', shortcut: '⌘⇧\\', action: toggleGrid }
  ];

  for (const item of items) {
    if (item.type === 'separator') {
      const sep = document.createElement('div');
      sep.className = 'context-menu-separator';
      menu.appendChild(sep);
    } else {
      const el = document.createElement('div');
      el.className = 'context-menu-item';
      el.innerHTML = `<span>${item.label}</span><span class="shortcut">${item.shortcut || ''}</span>`;
      el.addEventListener('click', () => {
        item.action();
        removeContextMenu();
      });
      menu.appendChild(el);
    }
  }

  document.body.appendChild(menu);
  document.addEventListener('click', removeContextMenu, { once: true });
}

function removeContextMenu() {
  const existing = document.querySelector('.context-menu');
  if (existing) existing.remove();
}

// ---- Menu actions from main process ----
ipcRenderer.on('menu-action', (event, action) => {
  switch (action) {
    case 'new':
      state.objects = [];
      state.selected = [];
      state.undoStack = [];
      state.redoStack = [];
      state.filePath = null;
      state.zoom = 1;
      state.panX = 0;
      state.panY = 0;
      render();
      updateInspector();
      break;
    case 'save':
      saveFile(state.filePath);
      break;
    case 'save-as':
      saveFile(null);
      break;
    case 'export-png':
      exportPNG();
      break;
    case 'export-svg':
      exportSVG();
      break;
    case 'undo': undo(); break;
    case 'redo': redo(); break;
    case 'cut': copySelected(); deleteSelected(); break;
    case 'copy': copySelected(); break;
    case 'paste': pasteClipboard(); break;
    case 'duplicate': duplicateSelected(); break;
    case 'select-all':
      state.selected = state.objects.map(o => o.id);
      render();
      updateInspector();
      break;
    case 'delete': deleteSelected(); break;
    case 'bring-front': bringToFront(); break;
    case 'send-back': sendToBack(); break;
    case 'bring-forward': bringForward(); break;
    case 'send-backward': sendBackward(); break;
    case 'group': groupSelected(); break;
    case 'ungroup': ungroupSelected(); break;
    case 'align-left': alignObjects('left'); break;
    case 'align-center': alignObjects('center'); break;
    case 'align-right': alignObjects('right'); break;
    case 'align-top': alignObjects('top'); break;
    case 'align-middle': alignObjects('middle'); break;
    case 'align-bottom': alignObjects('bottom'); break;
    case 'distribute-h': distributeObjects('h'); break;
    case 'distribute-v': distributeObjects('v'); break;
    case 'auto-layout': autoLayout(); break;
    case 'zoom-in':
      state.zoom = Math.min(10, state.zoom * 1.2);
      updateZoomDisplay(); render(); break;
    case 'zoom-out':
      state.zoom = Math.max(0.1, state.zoom / 1.2);
      updateZoomDisplay(); render(); break;
    case 'zoom-fit': zoomToFit(); break;
    case 'zoom-100':
      state.zoom = 1; updateZoomDisplay(); render(); break;
    case 'toggle-grid': toggleGrid(); break;
    case 'toggle-snap': toggleSnap(); break;
    case 'toggle-rulers': toggleRulers(); break;
    case 'toggle-inspector': toggleInspector(); break;
    case 'toggle-layers': toggleLayers(); break;
  }
});

ipcRenderer.on('file-opened', (event, data, filePath) => {
  try {
    const parsed = JSON.parse(data);
    state.objects = parsed.objects || [];
    state.layers = parsed.layers || state.layers;
    state.canvasBg = parsed.canvasBg || '#FFFFFF';
    state.gridSize = parsed.gridSize || 20;
    state.nextId = parsed.nextId || state.objects.length + 1;
    state.filePath = filePath;
    state.selected = [];
    state.undoStack = [];
    state.redoStack = [];
    render();
    renderLayers();
    updateInspector();
  } catch (e) {
    console.error('Failed to parse file', e);
  }
});

// ---- File save/export ----
async function saveFile(filePath) {
  const data = JSON.stringify({
    objects: state.objects,
    layers: state.layers,
    canvasBg: state.canvasBg,
    gridSize: state.gridSize,
    nextId: state.nextId
  }, null, 2);
  const result = await ipcRenderer.invoke('save-file', data, filePath);
  if (result) state.filePath = result;
}

async function exportPNG() {
  // Render to offscreen canvas
  const bounds = getContentBounds();
  const pad = 40;
  const offCanvas = document.createElement('canvas');
  const scale = 2;
  offCanvas.width = (bounds.w + pad * 2) * scale;
  offCanvas.height = (bounds.h + pad * 2) * scale;
  const offCtx = offCanvas.getContext('2d');
  offCtx.scale(scale, scale);
  offCtx.fillStyle = state.canvasBg;
  offCtx.fillRect(0, 0, bounds.w + pad * 2, bounds.h + pad * 2);
  offCtx.translate(-bounds.x + pad, -bounds.y + pad);

  // Render all objects
  const savedCtx = ctx;
  for (const obj of state.objects) {
    const origCtx = ctx;
    drawObjectToCtx(offCtx, obj);
  }

  const dataUrl = offCanvas.toDataURL('image/png');
  await ipcRenderer.invoke('export-png', dataUrl);
}

function drawObjectToCtx(c, obj) {
  c.save();
  if (obj.shadow) {
    c.shadowColor = 'rgba(0,0,0,0.12)';
    c.shadowBlur = 8;
    c.shadowOffsetX = 2;
    c.shadowOffsetY = 2;
  }

  if (obj.type === 'shape' || obj.type === 'text') {
    const cx = obj.x + obj.w / 2;
    const cy = obj.y + obj.h / 2;
    if (obj.rotation) {
      c.translate(cx, cy);
      c.rotate(obj.rotation * Math.PI / 180);
      c.translate(-cx, -cy);
    }
    setStrokeDash(c, obj);
    c.beginPath();
    drawShapePath(c, obj.shapeType || 'rect', obj.x, obj.y, obj.w, obj.h);
    if (obj.fill && obj.fill !== 'transparent') {
      c.globalAlpha = obj.fillOpacity != null ? obj.fillOpacity : 1;
      c.fillStyle = obj.fill;
      c.fill();
      c.globalAlpha = 1;
    }
    if (obj.stroke && obj.stroke !== 'transparent' && obj.strokeWidth > 0) {
      c.strokeStyle = obj.stroke;
      c.lineWidth = obj.strokeWidth;
      c.stroke();
    }
    c.setLineDash([]);
    if (obj.text) {
      c.fillStyle = obj.textColor || '#1A1A1A';
      c.font = `${obj.fontSize || 14}px "IBM Plex Sans", -apple-system, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const lines = obj.text.split('\n');
      const lineHeight = (obj.fontSize || 14) * 1.4;
      const totalHeight = lines.length * lineHeight;
      const startY = obj.y + obj.h / 2 - totalHeight / 2 + lineHeight / 2;
      for (let i = 0; i < lines.length; i++) {
        c.fillText(lines[i], obj.x + obj.w / 2, startY + i * lineHeight);
      }
    }
  } else if (obj.type === 'line') {
    setStrokeDash(c, obj);
    c.strokeStyle = obj.stroke;
    c.lineWidth = obj.strokeWidth;
    c.beginPath();
    c.moveTo(obj.x1, obj.y1);
    c.lineTo(obj.x2, obj.y2);
    c.stroke();
    c.setLineDash([]);
  } else if (obj.type === 'connection') {
    updateConnectionEndpoints(obj);
    setStrokeDash(c, obj);
    c.strokeStyle = obj.stroke;
    c.lineWidth = obj.strokeWidth;
    c.beginPath();
    if (obj.lineType === 'curved') {
      const mx = (obj.x1 + obj.x2) / 2;
      c.moveTo(obj.x1, obj.y1);
      c.bezierCurveTo(mx, obj.y1, mx, obj.y2, obj.x2, obj.y2);
    } else {
      c.moveTo(obj.x1, obj.y1);
      c.lineTo(obj.x2, obj.y2);
    }
    c.stroke();
    c.setLineDash([]);
    if (obj.arrowEnd) {
      drawArrow(c, obj.x1, obj.y1, obj.x2, obj.y2, obj.stroke, obj.strokeWidth, obj.lineType);
    }
  }
  c.restore();
}

async function exportSVG() {
  const bounds = getContentBounds();
  const pad = 40;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.w + pad * 2}" height="${bounds.h + pad * 2}" viewBox="${bounds.x - pad} ${bounds.y - pad} ${bounds.w + pad * 2} ${bounds.h + pad * 2}">\n`;
  svg += `<rect x="${bounds.x - pad}" y="${bounds.y - pad}" width="${bounds.w + pad * 2}" height="${bounds.h + pad * 2}" fill="${state.canvasBg}"/>\n`;

  for (const obj of state.objects) {
    svg += objectToSVG(obj);
  }

  svg += '</svg>';
  await ipcRenderer.invoke('export-svg', svg);
}

function objectToSVG(obj) {
  let s = '';
  const strokeDash = obj.strokeStyle === 'dashed' ? ' stroke-dasharray="8 4"' : obj.strokeStyle === 'dotted' ? ' stroke-dasharray="2 4"' : '';

  if (obj.type === 'shape' || obj.type === 'text') {
    const fill = obj.fill && obj.fill !== 'transparent' ? obj.fill : 'none';
    const opacity = obj.fillOpacity != null ? ` fill-opacity="${obj.fillOpacity}"` : '';
    const stroke = obj.stroke && obj.stroke !== 'transparent' ? obj.stroke : 'none';
    const sw = obj.strokeWidth || 0;
    const transform = obj.rotation ? ` transform="rotate(${obj.rotation} ${obj.x + obj.w / 2} ${obj.y + obj.h / 2})"` : '';

    switch (obj.shapeType || 'rect') {
      case 'rect':
        s += `<rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" fill="${fill}"${opacity} stroke="${stroke}" stroke-width="${sw}"${strokeDash}${transform}/>\n`;
        break;
      case 'roundRect':
        const r = Math.min(obj.w, obj.h) * 0.15;
        s += `<rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" rx="${r}" fill="${fill}"${opacity} stroke="${stroke}" stroke-width="${sw}"${strokeDash}${transform}/>\n`;
        break;
      case 'ellipse':
        s += `<ellipse cx="${obj.x + obj.w / 2}" cy="${obj.y + obj.h / 2}" rx="${obj.w / 2}" ry="${obj.h / 2}" fill="${fill}"${opacity} stroke="${stroke}" stroke-width="${sw}"${strokeDash}${transform}/>\n`;
        break;
      default:
        s += `<rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" fill="${fill}"${opacity} stroke="${stroke}" stroke-width="${sw}"${strokeDash}${transform}/>\n`;
    }
    if (obj.text) {
      s += `<text x="${obj.x + obj.w / 2}" y="${obj.y + obj.h / 2}" text-anchor="middle" dominant-baseline="central" fill="${obj.textColor || '#1A1A1A'}" font-size="${obj.fontSize || 14}" font-family="IBM Plex Sans, sans-serif"${transform}>${escapeXml(obj.text)}</text>\n`;
    }
  } else if (obj.type === 'line') {
    s += `<line x1="${obj.x1}" y1="${obj.y1}" x2="${obj.x2}" y2="${obj.y2}" stroke="${obj.stroke}" stroke-width="${obj.strokeWidth}"${strokeDash}/>\n`;
  }
  return s;
}

function escapeXml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function getContentBounds() {
  if (state.objects.length === 0) return { x: 0, y: 0, w: 800, h: 600 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const obj of state.objects) {
    if (obj.type === 'shape' || obj.type === 'text') {
      minX = Math.min(minX, obj.x);
      minY = Math.min(minY, obj.y);
      maxX = Math.max(maxX, obj.x + obj.w);
      maxY = Math.max(maxY, obj.y + obj.h);
    } else if (obj.type === 'line' || obj.type === 'connection') {
      minX = Math.min(minX, obj.x1, obj.x2);
      minY = Math.min(minY, obj.y1, obj.y2);
      maxX = Math.max(maxX, obj.x1, obj.x2);
      maxY = Math.max(maxY, obj.y1, obj.y2);
    }
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

// ---- Initial render ----
render();
