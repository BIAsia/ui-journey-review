// A journey is one graph: screenshots, conditions and directed edges.
(() => {
  const data = window.JOURNEY;
  const root = document.getElementById('journey');
  const make = (tag, props = {}, ...children) => {
    const element = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith('on')) element.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === 'class') element.className = value;
      else element.setAttribute(key, String(value));
    }
    for (const child of children.flat()) if (child != null) element.append(child instanceof Node ? child : document.createTextNode(String(child)));
    return element;
  };
  const svg = (tag, props = {}, ...children) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(props)) element.setAttribute(key, String(value));
    element.append(...children);
    return element;
  };
  try {
    if (!data || data.schemaVersion !== 2 || !data.graph?.nodes?.length) throw new Error('Invalid journey');
    const branches = data.branches || [];
    const nodes = [...data.graph.nodes, ...branches.flatMap(branch => branch.nodes)];
    const ids = new Set(nodes.map(node => node.id));
    if (ids.size !== nodes.length || new Set(branches.map(branch => branch.id)).size !== branches.length) throw new Error('Duplicate id');
    for (const branch of branches) {
      if (!data.graph.nodes.some(node => node.id === branch.from) || !branch.nodes.length || !branch.bounds ||
          !['x', 'y', 'width', 'height'].every(key => Number.isFinite(branch.bounds[key])) ||
          branch.bounds.width <= 0 || branch.bounds.height <= 0) throw new Error('Invalid branch');
    }
    for (const node of nodes) {
      if (node.kind === 'screen' && !data.screens[node.screen]) throw new Error('Unknown screenshot');
    }
    for (const edge of [...data.graph.edges, ...branches.flatMap(branch => branch.edges)]) if (!ids.has(edge.from) || !ids.has(edge.to) || edge.points.length < 2) throw new Error('Unknown edge');
  } catch {
    root.append(make('p', {class:'journey-failure'}, 'Journey unavailable'));
    return;
  }
  document.title = data.title;
  const zoomOut = make('button', {class:'control', type:'button', 'aria-label':'Zoom out'}, '−');
  const zoomIn = make('button', {class:'control', type:'button', 'aria-label':'Zoom in'}, '+');
  const zoomValue = make('button', {class:'control zoom-value', type:'button', 'aria-label':'Reset zoom to 100%'}, '100%');
  const fit = make('button', {class:'control', type:'button'}, 'Fit to screen');
  const viewport = make('section', {class:'journey-viewport', tabindex:'0', 'aria-label':'User journey canvas. Drag, scroll, or use arrow keys to explore.'});
  const canvas = make('div', {class:'journey-canvas'});
  viewport.append(canvas);
  const announcement = make('span', {class:'sr-only', 'aria-live':'polite'});
  let theme = 'light';
  try { theme = localStorage.getItem('journey-theme') === 'dark' ? 'dark' : 'light'; } catch {}
  document.documentElement.dataset.theme = theme;
  const themeButtons = [];
  const imageBindings = [];
  const variantFor = screen => screen.variants?.[theme] || screen;
  function themeButton() {
    const button = make('button', {class:'control theme-toggle', type:'button', role:'switch', 'aria-label':'Dark mode', onClick:() => setTheme(theme === 'light' ? 'dark' : 'light')});
    themeButtons.push(button);
    return button;
  }
  function updateImage(binding) {
    const variant = variantFor(binding.screen);
    binding.button?.removeAttribute('data-failed');
    if (binding.button) {
      binding.button.replaceChildren(binding.image);
      binding.button.setAttribute('aria-label', `Enlarge: ${binding.image.alt}`);
    }
    binding.image.width = variant.width; binding.image.height = variant.height;
    binding.image.src = variant.src;
  }
  function setTheme(next) {
    theme = next;
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('journey-theme', theme); } catch {}
    for (const button of themeButtons) {
      button.textContent = theme === 'light' ? 'Light' : 'Dark';
      button.setAttribute('aria-checked', String(theme === 'dark'));
    }
    for (const binding of imageBindings) updateImage(binding);
    if (detail.node) fullImage.src = variantFor(data.screens[detail.node.screen]).src;
  }
  const headerActions = make('div', {class:'header-actions'});
  const overflow = make('details', {class:'header-overflow'});
  const overflowToggle = make('summary', {class:'control', 'aria-label':'More actions'}, 'More');
  const branchControls = make('div', {class:'branch-controls'});
  overflow.append(overflowToggle);
  headerActions.append(branchControls, overflow, themeButton());
  const header = make('header', {class:'journey-header'}, make('div', {class:'journey-title'}, make('h1', {}, data.title), data.subtitle ? make('span', {}, data.subtitle) : null), headerActions);
  const canvasRegion = make('div', {class:'canvas-region'}, viewport,
    make('div', {class:'zoom-controls', role:'group', 'aria-label':'Canvas zoom'}, zoomOut, zoomValue, zoomIn, fit));
  root.append(header, canvasRegion, announcement);
  // Move the same actions into a native disclosure on compact screens.
  const compact = matchMedia('(max-width: 600px)');
  function placeActions() {
    overflow.open = false;
    if (compact.matches) overflow.append(branchControls);
    else headerActions.prepend(branchControls);
  }
  compact.addEventListener('change', placeActions);
  placeActions();
  document.addEventListener('click', event => { if (!overflow.contains(event.target)) overflow.open = false; });
  overflow.addEventListener('keydown', event => {
    if (event.key === 'Escape') { overflow.open = false; overflowToggle.focus(); }
  });
  const dialogTitle = make('h2', {id:'screen-dialog-title'});
  const dialogStatus = make('p', {class:'dialog-status'});
  const fullImage = make('img', {draggable:'false'});
  const imageFrame = make('div', {class:'dialog-image'}, fullImage);
  const dialogActions = make('div', {class:'dialog-actions'});
  const close = make('button', {class:'control', type:'button', 'aria-label':'Close screenshot'}, 'Close ×');
  const dialog = make('dialog', {class:'image-dialog', 'aria-labelledby':'screen-dialog-title'}, make('header', {}, dialogTitle, make('div', {class:'dialog-controls'}, themeButton(), close)), dialogStatus, imageFrame, dialogActions);
  document.body.append(dialog);
  close.addEventListener('click', () => closeDetail());
  dialog.addEventListener('click', event => {
    const rect = dialog.getBoundingClientRect();
    // The second click of a double-click that opened the detail is not a dismissal.
    if (event.detail < 2 && event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) closeDetail();
  });

  // ---------------------------------------------------------------------------
  // Virtual Camera & Physics Engine
  // ---------------------------------------------------------------------------
  // Screen point S = world * cam.scale + (cam.x, cam.y).
  // Rendered via a single GPU-composited 2D affine matrix() on .journey-canvas:
  // zero scrollbars, zero layout thrash during gestures, subpixel-smooth at
  // 120Hz+ with device-pixel snapping at rest for crisp text & 1px strokes.
  const MIN_SCALE = 0.05;
  const MAX_SCALE = 4;
  const ZOOM_STEP = 1.25;
  const RUBBER_COEFF = 0.55;
  const DECEL = 0.997;              // Apple UIScrollView-style per-ms decay
  const LN_DECEL = Math.log(DECEL);
  const BOUND_OMEGA = 0.015;        // Critically damped boundary spring (rad/ms)
  const ZOOM_OMEGA = 0.022;         // Snappy focal-locked log-zoom spring
  const PAN_OMEGA = 0.018;          // Keyboard/impulse pan spring
  const FLING_MIN_SPEED = 0.08;     // px/ms threshold to launch inertial glide
  const MAX_FLING_SPEED = 4.5;      // px/ms ceiling
  const FLY_RHO = 1.42;             // van Wijk & Nuij (2003) optimal rho

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  let view = data.graph;
  const expanded = new Set();
  const returnViews = new Map();
  const cam = {x:0, y:0, scale:1};
  let fitting = true;
  let vpWidth = 0, vpHeight = 0, vpLeft = 0, vpTop = 0;
  let lastZoomText = '', lastZoomOutDisabled = null, lastZoomInDisabled = null;

  function syncViewportMetrics() {
    const rect = viewport.getBoundingClientRect();
    vpWidth = viewport.clientWidth || rect.width;
    vpHeight = viewport.clientHeight || rect.height;
    vpLeft = rect.left;
    vpTop = rect.top;
  }
  syncViewportMetrics();

  // Generous soft world bounds: any node (even at the graph's edge) can be
  // freely dragged to the center of the viewport, while keeping a slice of the
  // journey reachable so a fling can never lose the graph into empty space.
  function cameraBounds(scale = cam.scale) {
    const contentW = view.width * scale;
    const contentH = view.height * scale;
    const keepX = Math.min(contentW * 0.5, Math.max(80, vpWidth * 0.25));
    const keepY = Math.min(contentH * 0.5, Math.max(80, vpHeight * 0.25));
    return {
      minX: keepX - contentW,
      maxX: vpWidth - keepX,
      minY: keepY - contentH,
      maxY: vpHeight - keepY,
    };
  }

  // Apple WWDC "Designing Fluid Interfaces" non-linear rubber-band & exact inverse.
  function rubberBand(overflow, dim) {
    const d = Math.max(dim, 1);
    return (overflow * d * RUBBER_COEFF) / (d + RUBBER_COEFF * overflow);
  }
  function unrubberBand(offset, dim) {
    const d = Math.max(dim, 1);
    const clamped = Math.min(offset, d * 0.94);
    return (clamped * d) / (RUBBER_COEFF * (d - clamped));
  }
  function applyRubber(raw, min, max, dim) {
    if (raw < min) return min - rubberBand(min - raw, dim);
    if (raw > max) return max + rubberBand(raw - max, dim);
    return raw;
  }
  function invertRubber(pos, min, max, dim) {
    if (pos < min) return min - unrubberBand(min - pos, dim);
    if (pos > max) return max + unrubberBand(pos - max, dim);
    return pos;
  }

  // Exact analytical critically-damped spring: x'' + 2*w*x' + w^2*(x - target) = 0.
  // Unconditionally stable at any refresh rate (60Hz / 120Hz / 240Hz) with zero drift.
  function stepSpring(x, v, target, omega, dt) {
    const dx = x - target;
    const exp = Math.exp(-omega * dt);
    const a = v + omega * dx;
    return [target + (dx + a * dt) * exp, (v - a * omega * dt) * exp];
  }

  // Single-property GPU commit; snaps to device pixel grid only at rest.
  function commitCamera(snap = false) {
    let x = cam.x, y = cam.y;
    if (snap) {
      const dpr = window.devicePixelRatio || 1;
      x = Math.round(x * dpr) / dpr;
      y = Math.round(y * dpr) / dpr;
    }
    canvas.style.transform = `matrix(${cam.scale},0,0,${cam.scale},${x},${y})`;
    const pct = `${Math.round(cam.scale * 100)}%`;
    if (pct !== lastZoomText) { zoomValue.textContent = pct; lastZoomText = pct; }
    const outDisabled = cam.scale <= MIN_SCALE + 1e-4;
    const inDisabled = cam.scale >= MAX_SCALE - 1e-4;
    if (outDisabled !== lastZoomOutDisabled) { zoomOut.disabled = outDisabled; lastZoomOutDisabled = outDisabled; }
    if (inDisabled !== lastZoomInDisabled) { zoomIn.disabled = inDisabled; lastZoomInDisabled = inDisabled; }
  }

  let motion = null;
  let rafId = 0;
  let wheelSettleTimer = 0;

  function stopMotion() {
    motion = null;
    clearTimeout(wheelSettleTimer);
    wheelSettleTimer = 0;
  }

  function scheduleFrame() {
    if (rafId) return;
    rafId = requestAnimationFrame(onFrame);
  }

  function onFrame(now) {
    rafId = 0;
    if (motion) {
      stepMotion(now);
      commitCamera(!motion);
      if (motion) scheduleFrame();
    }
  }

  function stepMotion(now) {
    const m = motion;
    if (!m) return;
    if (m.mode === 'flyTo') {
      const elapsed = Math.max(0, now - m.start);
      const p = m.duration <= 0 ? 1 : Math.min(1, elapsed / m.duration);
      // Smooth cubic ease-in-out on top of van Wijk & Nuij's hyperbolic geodesic.
      const t = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      if (p >= 1) {
        cam.x = m.targetX; cam.y = m.targetY; cam.scale = m.targetScale;
        motion = null;
        return;
      }
      let cx, cy, w;
      if (m.pureZoom) {
        cx = m.ux0; cy = m.uy0;
        w = m.w0 * Math.exp(m.zoomDir * FLY_RHO * m.S * t);
      } else {
        const s = t * m.S;
        const rs = FLY_RHO * s + m.r0;
        const u = (m.w0 / (m.rho2 * m.d1)) * (m.coshr0 * Math.tanh(rs) - m.sinhr0);
        w = m.w0 * m.coshr0 / Math.cosh(rs);
        cx = m.ux0 + u * m.dx;
        cy = m.uy0 + u * m.dy;
      }
      cam.scale = clamp(m.vpW / w, MIN_SCALE, MAX_SCALE);
      cam.x = m.vpW / 2 - cx * cam.scale;
      cam.y = m.vpH / 2 - cy * cam.scale;
      return;
    }

    const dt = clamp(now - m.last, 1, 32);
    m.last = now;

    if (m.mode === 'inertia') {
      const b = cameraBounds(cam.scale);
      const outX = cam.x < b.minX || cam.x > b.maxX;
      const outY = cam.y < b.minY || cam.y > b.maxY;
      const decay = Math.pow(DECEL, dt);
      const factor = (decay - 1) / LN_DECEL;
      const prevX = cam.x, prevY = cam.y;
      if (outX) {
        [cam.x, m.vx] = stepSpring(cam.x, m.vx, clamp(cam.x, b.minX, b.maxX), BOUND_OMEGA, dt);
      } else {
        cam.x += m.vx * factor;
        m.vx *= decay;
      }
      if (outY) {
        [cam.y, m.vy] = stepSpring(cam.y, m.vy, clamp(cam.y, b.minY, b.maxY), BOUND_OMEGA, dt);
      } else {
        cam.y += m.vy * factor;
        m.vy *= decay;
      }
      m.traveled = (m.traveled || 0) + Math.hypot(cam.x - prevX, cam.y - prevY);
      const errX = Math.abs(cam.x - clamp(cam.x, b.minX, b.maxX));
      const errY = Math.abs(cam.y - clamp(cam.y, b.minY, b.maxY));
      if (errX < 0.05 && errY < 0.05 && Math.hypot(m.vx, m.vy) < 0.005) {
        cam.x = clamp(cam.x, b.minX, b.maxX);
        cam.y = clamp(cam.y, b.minY, b.maxY);
        motion = null;
      }
      return;
    }

    if (m.mode === 'spring') {
      if (m.lockAnchor) {
        const logS = Math.log(cam.scale);
        const [nextLog, nextV] = stepSpring(logS, m.vLogScale, m.targetLogScale, m.omega, dt);
        m.vLogScale = nextV;
        cam.scale = clamp(Math.exp(nextLog), MIN_SCALE, MAX_SCALE);
        cam.x = m.anchorSX - m.anchorWX * cam.scale;
        cam.y = m.anchorSY - m.anchorWY * cam.scale;
        if (Math.abs(nextLog - m.targetLogScale) < 0.0004 && Math.abs(nextV) < 0.00005) {
          cam.scale = clamp(Math.exp(m.targetLogScale), MIN_SCALE, MAX_SCALE);
          cam.x = m.anchorSX - m.anchorWX * cam.scale;
          cam.y = m.anchorSY - m.anchorWY * cam.scale;
          motion = null;
          settleBoundsIfNeeded();
        }
        return;
      }
      const [nextX, nextVx] = stepSpring(cam.x, m.vx, m.targetX, m.omega, dt);
      const [nextY, nextVy] = stepSpring(cam.y, m.vy, m.targetY, m.omega, dt);
      cam.x = nextX; m.vx = nextVx;
      cam.y = nextY; m.vy = nextVy;
      if (Math.hypot(cam.x - m.targetX, cam.y - m.targetY) < 0.08 && Math.hypot(m.vx, m.vy) < 0.005) {
        cam.x = m.targetX; cam.y = m.targetY;
        motion = null;
      }
    }
  }

  function isOutOfBounds() {
    const b = cameraBounds(cam.scale);
    return cam.x < b.minX - 0.5 || cam.x > b.maxX + 0.5 || cam.y < b.minY - 0.5 || cam.y > b.maxY + 0.5;
  }

  function settleBoundsIfNeeded(vx = 0, vy = 0) {
    if (!isOutOfBounds()) return;
    if (reducedMotion.matches) {
      const b = cameraBounds(cam.scale);
      cam.x = clamp(cam.x, b.minX, b.maxX);
      cam.y = clamp(cam.y, b.minY, b.maxY);
      commitCamera(true);
      return;
    }
    motion = {mode:'inertia', vx, vy, last:performance.now()};
    scheduleFrame();
  }

  function startInertia(vx, vy) {
    if (reducedMotion.matches) {
      settleBoundsIfNeeded();
      return;
    }
    if (!isOutOfBounds() && Math.hypot(vx, vy) < FLING_MIN_SPEED) return;
    motion = {mode:'inertia', vx, vy, last:performance.now()};
    scheduleFrame();
  }

  // van Wijk & Nuij (2003) "Smooth and Efficient Zooming and Panning" geodesic flight.
  function flyTo(targetX, targetY, targetScale, {animate = true} = {}) {
    syncViewportMetrics();
    stopMotion();
    const s1 = clamp(targetScale, MIN_SCALE, MAX_SCALE);
    const sameSpot = Math.hypot(targetX - cam.x, targetY - cam.y) < 0.5 && Math.abs(s1 - cam.scale) < 0.0005;
    if (!animate || reducedMotion.matches || sameSpot || vpWidth <= 0 || vpHeight <= 0) {
      cam.x = targetX; cam.y = targetY; cam.scale = s1;
      commitCamera(true);
      return;
    }
    const vpW = vpWidth, vpH = vpHeight;
    const ux0 = (vpW / 2 - cam.x) / cam.scale;
    const uy0 = (vpH / 2 - cam.y) / cam.scale;
    const w0 = vpW / cam.scale;
    const ux1 = (vpW / 2 - targetX) / s1;
    const uy1 = (vpH / 2 - targetY) / s1;
    const w1 = vpW / s1;
    const dx = ux1 - ux0, dy = uy1 - uy0;
    const d2 = dx * dx + dy * dy;
    const d1 = Math.sqrt(d2);
    const rho2 = FLY_RHO * FLY_RHO;
    const rho4 = rho2 * rho2;
    let plan;
    if (d1 < 1e-3) {
      const S = Math.abs(Math.log(w1 / w0)) / FLY_RHO;
      plan = {
        mode:'flyTo', pureZoom:true, ux0, uy0, w0, S, zoomDir:w1 < w0 ? -1 : 1,
        vpW, vpH, targetX, targetY, targetScale:s1,
        start:performance.now(), duration:clamp(S * 240, 200, 420),
      };
    } else {
      const b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1);
      const b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1);
      const r0 = Math.asinh(-b0);
      const r1 = Math.asinh(-b1);
      const S = Math.abs(r1 - r0) / FLY_RHO;
      plan = {
        mode:'flyTo', pureZoom:false, ux0, uy0, w0, dx, dy, d1, rho2,
        r0, coshr0:Math.cosh(r0), sinhr0:Math.sinh(r0), S,
        vpW, vpH, targetX, targetY, targetScale:s1,
        start:performance.now(), duration:clamp(S * 260, 240, 520),
      };
    }
    motion = plan;
    scheduleFrame();
  }

  function springPanBy(dx, dy) {
    fitting = false;
    const b = cameraBounds(cam.scale);
    const baseTargetX = motion?.mode === 'spring' && !motion.lockAnchor ? motion.targetX : cam.x;
    const baseTargetY = motion?.mode === 'spring' && !motion.lockAnchor ? motion.targetY : cam.y;
    const targetX = clamp(baseTargetX + dx, b.minX, b.maxX);
    const targetY = clamp(baseTargetY + dy, b.minY, b.maxY);
    if (reducedMotion.matches) {
      stopMotion();
      cam.x = targetX; cam.y = targetY;
      commitCamera(true);
      return;
    }
    const vx = motion?.mode === 'spring' && !motion.lockAnchor ? motion.vx : 0;
    const vy = motion?.mode === 'spring' && !motion.lockAnchor ? motion.vy : 0;
    motion = {mode:'spring', lockAnchor:false, targetX, targetY, vx, vy, omega:PAN_OMEGA, last:performance.now()};
    scheduleFrame();
  }

  function zoomAroundSpring(nextScale, screenX, screenY) {
    fitting = false;
    const clamped = clamp(nextScale, MIN_SCALE, MAX_SCALE);
    const sx = clamp(screenX, 0, vpWidth);
    const sy = clamp(screenY, 0, vpHeight);
    const anchorWX = (sx - cam.x) / cam.scale;
    const anchorWY = (sy - cam.y) / cam.scale;
    if (reducedMotion.matches) {
      stopMotion();
      cam.scale = clamped;
      cam.x = sx - anchorWX * cam.scale;
      cam.y = sy - anchorWY * cam.scale;
      commitCamera(true);
      return;
    }
    const vLogScale = motion?.mode === 'spring' && motion.lockAnchor ? motion.vLogScale : 0;
    motion = {
      mode:'spring', lockAnchor:true,
      targetLogScale:Math.log(clamped), vLogScale,
      anchorSX:sx, anchorSY:sy, anchorWX, anchorWY,
      omega:ZOOM_OMEGA, last:performance.now(),
    };
    scheduleFrame();
  }

  function zoomAroundImmediate(nextScale, screenX, screenY) {
    fitting = false;
    stopMotion();
    const sx = clamp(screenX, 0, vpWidth);
    const sy = clamp(screenY, 0, vpHeight);
    const anchorWX = (sx - cam.x) / cam.scale;
    const anchorWY = (sy - cam.y) / cam.scale;
    cam.scale = clamp(nextScale, MIN_SCALE, MAX_SCALE);
    cam.x = sx - anchorWX * cam.scale;
    cam.y = sy - anchorWY * cam.scale;
    commitCamera(false);
    scheduleWheelSettle();
  }

  function scheduleWheelSettle() {
    clearTimeout(wheelSettleTimer);
    wheelSettleTimer = setTimeout(() => {
      wheelSettleTimer = 0;
      if (pointers.size === 0 && !motion) {
        if (isOutOfBounds()) settleBoundsIfNeeded();
        else commitCamera(true);
      }
    }, 140);
  }

  function targetScaleForStep(direction) {
    const base = motion?.mode === 'spring' && motion.lockAnchor ? Math.exp(motion.targetLogScale) : cam.scale;
    let next = direction > 0 ? base * ZOOM_STEP : base / ZOOM_STEP;
    if (Math.abs(next - 1) < 0.06) next = 1;
    return clamp(next, MIN_SCALE, MAX_SCALE);
  }

  function fitMetrics() {
    syncViewportMetrics();
    const s = clamp(Math.min(1, (vpWidth - 24) / view.width, (vpHeight - 24) / view.height), MIN_SCALE, MAX_SCALE);
    return {
      scale: s,
      x: (vpWidth - view.width * s) / 2,
      y: Math.max(12, (vpHeight - view.height * s) / 2),
    };
  }

  function fitCanvas({animate = false} = {}) {
    fitting = true;
    const target = fitMetrics();
    flyTo(target.x, target.y, target.scale, {animate});
  }

  function focusBounds(bounds, {animate = true} = {}) {
    syncViewportMetrics();
    fitting = false;
    const s = clamp(Math.min(1, (vpWidth - 48) / bounds.width, (vpHeight - 48) / bounds.height), MIN_SCALE, MAX_SCALE);
    const x = vpWidth / 2 - (bounds.x + bounds.width / 2) * s;
    const y = vpHeight / 2 - (bounds.y + bounds.height / 2) * s;
    flyTo(x, y, s, {animate});
  }

  // ---------------------------------------------------------------------------
  // Graph & Branch State
  // ---------------------------------------------------------------------------
  function rebuildView() {
    const branches = (data.branches || []).filter(branch => expanded.has(branch.id));
    view = {...data.graph,
      width: Math.max(data.graph.width, ...branches.map(branch => branch.bounds.x + branch.bounds.width)),
      height: Math.max(data.graph.height, ...branches.map(branch => branch.bounds.y + branch.bounds.height)),
      nodes: [...data.graph.nodes, ...branches.flatMap(branch => branch.nodes)],
      edges: [...data.graph.edges, ...branches.flatMap(branch => branch.edges)]};
    overflow.hidden = branches.length === 0;
    branchControls.replaceChildren(...branches.map(branch => make('button', {class:'control', type:'button', onClick:() => toggleBranch(branch, false)}, `Collapse ${branch.title} ×`)));
  }
  function toggleBranch(branch, show = !expanded.has(branch.id)) {
    overflow.open = false;
    // The branch takes over the view and focus, so the detail must not restore them.
    closeDetail({restore:false});
    if (show) {
      returnViews.set(branch.id, {scale:cam.scale, x:cam.x, y:cam.y, fitting});
      expanded.add(branch.id);
    } else expanded.delete(branch.id);
    rebuildView(); render();
    if (show) {
      focusBounds(branch.bounds, {animate:true});
      document.getElementById(`node-${branch.nodes[0].id}`).focus({preventScroll:true});
    } else {
      const origin = view.nodes.find(node => node.id === branch.from);
      const previous = returnViews.get(branch.id);
      if (previous) {
        fitting = previous.fitting;
        flyTo(previous.x, previous.y, previous.scale, {animate:true});
        returnViews.delete(branch.id);
      } else focusBounds({x:origin.x - 40, y:origin.y - 40, width:640, height:600}, {animate:true});
      document.querySelector(`#node-${branch.from} .branch-trigger`).focus({preventScroll:true});
    }
  }
  function branchButton(branch) {
    return make('button', {class:'control branch-trigger', type:'button', 'aria-expanded':expanded.has(branch.id), onClick:() => toggleBranch(branch)}, `${branch.action} ${expanded.has(branch.id) ? '−' : '+'}`);
  }

  // ---------------------------------------------------------------------------
  // Screenshot Detail Dialog & History Ownership
  // ---------------------------------------------------------------------------
  // The enlarged screenshot is one history entry (`?detail=<node>`). Every way
  // back — Close, Escape, the backdrop, a branch action, browser Back or a
  // swipe — closes the dialog and runs `finishDetail` exactly once, which
  // restores the canvas view it covered, returns focus without scrolling and
  // removes the entry. Native closes (Escape, close watchers) reach it through
  // the queued `close` event, so the next open settles one still pending.
  const detail = {node:null, trigger:null, view:null};
  // Entries pushed by this document. After a reload the entry before a
  // restored detail belongs to the discarded document, so Back would reload.
  const page = Math.random().toString(36).slice(2);
  let awaitingPop = false, queuedOpen = null, settleTimer;
  const detailURL = id => {
    const url = new URL(location.href);
    if (id) url.searchParams.set('detail', id); else url.searchParams.delete('detail');
    return url;
  };
  const triggerFor = node => document.querySelector(`#node-${node.id} .screen-button`);
  function openScreen(node, trigger = triggerFor(node)) {
    if (!dialog.open) finishDetail();
    // A Back from the previous detail is still traversing; pushing now would
    // let that traversal land on the wrong entry.
    if (awaitingPop) { queuedOpen = node; return; }
    showDetail(node, trigger);
    history.pushState({...history.state, journeyDetail:node.id, journeyPage:page}, '', detailURL(node.id));
  }
  function closeDetail({restore = true} = {}) {
    if (!dialog.open) return;
    dialog.close();
    finishDetail(restore);
  }
  function finishDetail(restore = true) {
    const {node, trigger, view:covered} = detail;
    if (!node) return;
    Object.assign(detail, {node:null, trigger:null, view:null});
    resetDetailZoom();
    if (restore) {
      syncViewportMetrics();
      if (covered.scale === cam.scale && covered.width === vpWidth && covered.height === vpHeight) {
        stopMotion();
        cam.x = covered.x; cam.y = covered.y; cam.scale = covered.scale;
        commitCamera(true);
      }
      if (trigger?.isConnected) trigger.focus({preventScroll:true});
    }
    if (!new URLSearchParams(location.search).has('detail')) return;
    if (history.state?.journeyDetail === node.id && history.state.journeyPage === page) {
      awaitingPop = true;
      history.back();
      // Never leave opening blocked if the traversal is dropped.
      settleTimer = setTimeout(settleHistory, 1000);
    } else history.replaceState(history.state, '', detailURL(null));
  }
  function settleHistory() {
    awaitingPop = false; clearTimeout(settleTimer);
    const next = queuedOpen;
    queuedOpen = null;
    if (next) openScreen(next);
  }
  // Browsers may deliver that event only after a quick reopen (a popstate can
  // land first); by then the open dialog belongs to the next detail.
  dialog.addEventListener('close', () => { if (!dialog.open) finishDetail(); });
  function showDetail(node, trigger) {
    const screen = data.screens[node.screen];
    cancelGesture();
    stopMotion();
    if (!dialog.open) {
      syncViewportMetrics();
      Object.assign(detail, {trigger, view:{scale:cam.scale, x:cam.x, y:cam.y, width:vpWidth, height:vpHeight}});
    }
    detail.node = node;
    resetDetailZoom();
    dialogTitle.textContent = node.title;
    dialogStatus.textContent = [node.state, screen.historical ? screen.versionLabel : null].filter(Boolean).join(' · ');
    fullImage.src = variantFor(screen).src; fullImage.alt = `${node.title} · ${node.state || screen.title}`;
    dialogActions.replaceChildren(...(data.branches || []).filter(branch => branch.from === node.id).map(branchButton));
    if (!dialog.open) dialog.showModal();
  }

  // ---------------------------------------------------------------------------
  // Graph Rendering
  // ---------------------------------------------------------------------------
  // Round the authored route without moving its ports or introducing an auto-router.
  function connectorPath(points) {
    let path = `M ${points[0].join(' ')}`;
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[i];
      const [px, py] = points[i - 1], [nx, ny] = points[i + 1];
      const incoming = Math.hypot(x - px, y - py), outgoing = Math.hypot(nx - x, ny - y);
      const radius = Math.min(16, incoming / 2, outgoing / 2);
      if (!radius) continue;
      const entry = [x + (px - x) * radius / incoming, y + (py - y) * radius / incoming];
      const exit = [x + (nx - x) * radius / outgoing, y + (ny - y) * radius / outgoing];
      path += ` L ${entry.join(' ')} Q ${x} ${y} ${exit.join(' ')}`;
    }
    return `${path} L ${points.at(-1).join(' ')}`;
  }
  function render() {
    imageBindings.length = 0;
    canvas.replaceChildren();
    canvas.style.width = `${view.width}px`; canvas.style.height = `${view.height}px`;
    const edges = svg('svg', {class:'connections', viewBox:`0 0 ${view.width} ${view.height}`, 'aria-hidden':'true'},
      svg('defs', {}, ...['neutral', 'error'].map(tone =>
        svg('marker', {id:`arrow-${tone}`, viewBox:'0 0 8 8', refX:6, refY:4, markerWidth:6, markerHeight:6, markerUnits:'userSpaceOnUse', orient:'auto'},
          svg('path', {class:`arrow-head ${tone}`, d:'M 2 1 L 6 4 L 2 7'})))));
    const labels = [];
    for (const edge of view.edges) {
      const tone = edge.tone === 'error' ? 'error' : 'neutral';
      edges.append(svg('path', {class:`connection ${tone}`, d:connectorPath(edge.points), 'marker-end':`url(#arrow-${tone})`}));
      if (edge.label) labels.push(make('span', {class:'edge-label', style:`left:${edge.labelAt[0]}px;top:${edge.labelAt[1]}px;`}, edge.label));
    }
    canvas.append(edges);
    for (const node of view.nodes) {
      const wrapper = make('article', {class:`journey-node${data.graph.nodes.includes(node) ? '' : ' branch-node'}`, id:`node-${node.id}`, 'data-node':node.id, tabindex:'-1', style:`left:${node.x}px;top:${node.y}px;width:${node.width || 160}px;`});
      if (node.kind === 'screen') {
        const screen = data.screens[node.screen];
        const variant = variantFor(screen);
        const image = make('img', {src:variant.src, alt:node.title, width:variant.width, height:variant.height, decoding:'async', draggable:'false'});
        const button = make('button', {class:'screen-button', type:'button', 'aria-label':`Enlarge: ${node.title}`, onClick:() => {
          if (button.hasAttribute('data-failed')) {
            button.removeAttribute('data-failed'); button.replaceChildren(image);
            button.setAttribute('aria-label', `Enlarge: ${node.title}`); image.src = variantFor(screen).src;
          } else openScreen(node, button);
        }}, image);
        image.addEventListener('error', () => {
          button.dataset.failed = 'true'; button.setAttribute('aria-label', `Retry loading: ${node.title}`);
          button.replaceChildren(document.createTextNode('Screenshot unavailable · Click to retry'));
        });
        imageBindings.push({image, button, screen});
        const frame = make('div', {class:'screen-frame'}, button);
        const branches = (data.branches || []).filter(branch => branch.from === node.id);
        for (const branch of branches) {
          if (branch.hotspot) {
            const [x, y, width, height] = branch.hotspot;
            frame.append(make('button', {class:'screen-hotspot', type:'button', 'aria-label':branch.action, 'aria-expanded':expanded.has(branch.id), style:`left:${x}%;top:${y}%;width:${width}%;height:${height}%;`, onClick:() => toggleBranch(branch)}));
          }
        }
        wrapper.append(make('h2', {class:'screen-title'}, node.title), make('p', {class:'screen-state'}, node.state || '', screen.historical ? ` · ${screen.versionLabel}` : ''), frame, ...branches.map(branchButton));
      } else if (node.kind === 'decision') {
        wrapper.classList.add('decision');
        wrapper.append(svg('svg', {class:'decision-outline', viewBox:'0 0 160 76', preserveAspectRatio:'none', 'aria-hidden':'true'}, svg('polygon', {points:'14,1 146,1 159,38 146,75 14,75 1,38'})), make('span', {}, node.title));
      } else {
        wrapper.classList.add('text-node'); wrapper.append(make('strong', {}, node.title));
        if (node.state) wrapper.append(make('small', {}, node.state));
      }
      const outgoing = view.edges.filter(edge => edge.from === node.id);
      if (outgoing.length) wrapper.append(make('p', {class:'sr-only'}, outgoing.map(edge => `${edge.label || 'Continue'} → ${view.nodes.find(target => target.id === edge.to).title}`).join('; ')));
      canvas.append(wrapper);
    }
    canvas.append(...labels);
    commitCamera(true);
    announcement.textContent = `${data.title}, complete user journey, ${view.nodes.filter(node => node.kind === 'screen').length} screen states`;
  }

  // URL ids may be aliases or live in a collapsed branch, which opens on demand.
  function resolveNode(id) {
    const targetID = data.nodeAliases?.[id] || id;
    if (!targetID) return null;
    const branch = (data.branches || []).find(branch => branch.nodes.some(node => node.id === targetID));
    if (branch && !expanded.has(branch.id)) { expanded.add(branch.id); rebuildView(); render(); }
    return view.nodes.find(item => item.id === targetID) || null;
  }
  // A linked node is fitted to the available window; without one, show everything.
  function locateNode(node, {animate = false} = {}) {
    if (!node) { fitCanvas({animate}); return; }
    const element = document.getElementById(`node-${node.id}`);
    focusBounds({x:node.x, y:node.y, width:element.offsetWidth, height:element.offsetHeight}, {animate});
  }
  // The URL owns the located node (`?node=`) and the enlarged screenshot
  // (`?detail=`). The view is relocated only when `node` changes, so opening or
  // leaving a detail through history never refits the canvas.
  let locatedID;
  function applyLocation(initial = false) {
    if (!dialog.open) finishDetail();
    const params = new URLSearchParams(location.search);
    const nodeID = params.get('node');
    const detailNode = resolveNode(params.get('detail'));
    const target = detailNode?.kind === 'screen' ? detailNode : null;
    if (initial || nodeID !== locatedID) {
      locatedID = nodeID;
      locateNode(nodeID ? resolveNode(nodeID) : target, {animate:!initial});
    }
    if (!target) {
      closeDetail();
      // Drop an id that names no screenshot so it cannot linger in the URL.
      if (params.has('detail')) history.replaceState(history.state, '', detailURL(null));
    } else if (detail.node?.id !== target.id) showDetail(target, triggerFor(target));
  }

  // ---------------------------------------------------------------------------
  // Zoom Controls & Resize Observer
  // ---------------------------------------------------------------------------
  const returnFocusAfterPointer = event => { if (event.detail !== 0) viewport.focus({preventScroll:true}); };
  zoomOut.addEventListener('click', event => {
    syncViewportMetrics();
    zoomAroundSpring(targetScaleForStep(-1), vpWidth / 2, vpHeight / 2);
    returnFocusAfterPointer(event);
  });
  zoomIn.addEventListener('click', event => {
    syncViewportMetrics();
    zoomAroundSpring(targetScaleForStep(1), vpWidth / 2, vpHeight / 2);
    returnFocusAfterPointer(event);
  });
  zoomValue.addEventListener('click', event => {
    syncViewportMetrics();
    fitting = false;
    const centerWX = (vpWidth / 2 - cam.x) / cam.scale;
    const centerWY = (vpHeight / 2 - cam.y) / cam.scale;
    flyTo(vpWidth / 2 - centerWX, vpHeight / 2 - centerWY, 1, {animate:true});
    returnFocusAfterPointer(event);
  });
  fit.addEventListener('click', event => { fitCanvas({animate:true}); returnFocusAfterPointer(event); });
  new ResizeObserver(() => {
    syncViewportMetrics();
    if (fitting) fitCanvas({animate:false});
    else if (!motion && pointers.size === 0) commitCamera(true);
  }).observe(viewport);
  window.addEventListener('resize', syncViewportMetrics, {passive:true});

  // ---------------------------------------------------------------------------
  // High-Frequency Unified Pointer Pipeline (Mouse, Pen, Multi-Touch)
  // ---------------------------------------------------------------------------
  // Supports:
  // - 1-pointer drag from blank canvas, nodes, or screenshots (with coalesced
  //   sub-frame hardware samples, rubber-band soft bounds, and iOS-grade fling)
  // - Middle-mouse drag or Space + drag from anywhere on the canvas
  // - 2-finger touch pinch-zoom + simultaneous midpoint pan with 2->1 handoff
  // - Safe cancellation on release anywhere, blur, pagehide, or opening detail
  const pointers = new Map();
  let drag = null;
  let pinch = null;
  let samples = [];
  let suppressPanClick = false;
  let spaceHeld = false;

  function recordSample(x, y, t) {
    samples.push({x, y, t});
    const cutoff = t - 95;
    while (samples.length > 2 && samples[0].t < cutoff) samples.shift();
    if (samples.length > 24) samples.shift();
  }

  function computeReleaseVelocity(now) {
    if (samples.length < 3) return [0, 0];
    const newest = samples[samples.length - 1];
    // Pause before lifting -> zero accidental drift.
    if (now - newest.t > 85) return [0, 0];
    const totalDt = newest.t - samples[0].t;
    // Require sustained motion (>= 1 frame at 60Hz) to launch an inertial fling.
    if (totalDt < 16) return [0, 0];
    let vx = 0, vy = 0, hasInit = false;
    for (let i = 1; i < samples.length; i++) {
      const dt = samples[i].t - samples[i - 1].t;
      if (dt <= 0.25) continue;
      const ivx = (samples[i].x - samples[i - 1].x) / dt;
      const ivy = (samples[i].y - samples[i - 1].y) / dt;
      if (!hasInit) { vx = ivx; vy = ivy; hasInit = true; }
      else { vx = 0.45 * ivx + 0.55 * vx; vy = 0.45 * ivy + 0.55 * vy; }
    }
    if (!hasInit) return [0, 0];
    const speed = Math.hypot(vx, vy);
    if (speed > MAX_FLING_SPEED) {
      const ratio = MAX_FLING_SPEED / speed;
      vx *= ratio; vy *= ratio;
    }
    return [vx, vy];
  }

  function releasePointer(id) {
    if (viewport.hasPointerCapture(id)) {
      try { viewport.releasePointerCapture(id); } catch {}
    }
  }

  function cancelGesture() {
    for (const id of pointers.keys()) releasePointer(id);
    pointers.clear();
    drag = null;
    pinch = null;
    samples.length = 0;
    viewport.classList.remove('is-panning');
    if (isOutOfBounds() && !motion) settleBoundsIfNeeded();
  }

  function beginSingleDrag(id, x, y, pointerType, buttonMask, forcePan, active = false) {
    const b = cameraBounds(cam.scale);
    drag = {
      id, pointerType, buttonMask, forcePan, active,
      startX:x, startY:y, lastX:x, lastY:y,
      rawX:invertRubber(cam.x, b.minX, b.maxX, vpWidth),
      rawY:invertRubber(cam.y, b.minY, b.maxY, vpHeight),
    };
    samples = [{x, y, t:performance.now()}];
    if (active) {
      fitting = false;
      try { viewport.setPointerCapture(id); } catch {}
      viewport.classList.add('is-panning');
    }
  }

  function beginPinch() {
    const [p1, p2] = [...pointers.values()];
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const sx = midX - vpLeft;
    const sy = midY - vpTop;
    drag = null;
    fitting = false;
    pinch = {
      startDist: dist,
      startScale: cam.scale,
      anchorWX: (sx - cam.x) / cam.scale,
      anchorWY: (sy - cam.y) / cam.scale,
    };
    samples = [{x:midX, y:midY, t:performance.now()}];
    for (const id of pointers.keys()) {
      try { viewport.setPointerCapture(id); } catch {}
    }
    viewport.classList.add('is-panning');
  }

  viewport.addEventListener('pointerdown', event => {
    if (dialog.open) return;
    const caughtGlide = motion?.mode === 'inertia' && (motion.traveled || 0) > 8 && Math.hypot(motion.vx, motion.vy) > 0.15;
    stopMotion();
    syncViewportMetrics();
    suppressPanClick = caughtGlide;
    const isMouse = event.pointerType === 'mouse';
    const isMiddle = isMouse && event.button === 1;
    const isSpaceDrag = isMouse && event.button === 0 && spaceHeld;
    const forcePan = isMiddle || isSpaceDrag;
    if (isMouse && event.button !== 0 && event.button !== 1) return;
    const control = event.target.closest('button, a, input, select, textarea, summary');
    if (!forcePan && control && !control.matches('.screen-button')) {
      // Allow a second touch finger to promote an existing touch into pinch.
      if (event.pointerType !== 'touch' || pointers.size === 0) return;
    }
    if (forcePan) event.preventDefault();
    if (isMouse) {
      // One mouse gesture at a time; clear any stale state first.
      for (const id of pointers.keys()) releasePointer(id);
      pointers.clear();
      pinch = null;
    }
    if (pointers.size >= 2) return;
    pointers.set(event.pointerId, {x:event.clientX, y:event.clientY, type:event.pointerType});
    if (pointers.size === 2) {
      beginPinch();
      return;
    }
    const buttonMask = isMiddle ? 4 : 1;
    beginSingleDrag(event.pointerId, event.clientX, event.clientY, event.pointerType, buttonMask, forcePan, forcePan);
  });

  viewport.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    // The release happened where this page could not see it.
    if (event.pointerType === 'mouse' && drag && !(event.buttons & drag.buttonMask)) {
      cancelGesture();
      return;
    }
    const coalesced = event.getCoalescedEvents?.();
    const list = coalesced?.length ? coalesced : [event];
    const latest = list[list.length - 1];
    const entry = pointers.get(event.pointerId);
    entry.x = latest.clientX;
    entry.y = latest.clientY;

    if (pinch && pointers.size === 2) {
      event.preventDefault();
      const [p1, p2] = [...pointers.values()];
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      cam.scale = clamp(pinch.startScale * (dist / pinch.startDist), MIN_SCALE, MAX_SCALE);
      cam.x = (midX - vpLeft) - pinch.anchorWX * cam.scale;
      cam.y = (midY - vpTop) - pinch.anchorWY * cam.scale;
      recordSample(midX, midY, latest.timeStamp || performance.now());
      commitCamera(false);
      return;
    }

    if (!drag || drag.id !== event.pointerId) return;
    const threshold = drag.pointerType === 'touch' ? 6 : 4;
    if (!drag.active) {
      if (Math.hypot(latest.clientX - drag.startX, latest.clientY - drag.startY) < threshold) return;
      drag.active = true;
      fitting = false;
      try { viewport.setPointerCapture(event.pointerId); } catch {}
      viewport.classList.add('is-panning');
    }
    event.preventDefault();
    for (const sample of list) {
      drag.rawX += sample.clientX - drag.lastX;
      drag.rawY += sample.clientY - drag.lastY;
      drag.lastX = sample.clientX;
      drag.lastY = sample.clientY;
      recordSample(sample.clientX, sample.clientY, sample.timeStamp || performance.now());
    }
    const b = cameraBounds(cam.scale);
    cam.x = applyRubber(drag.rawX, b.minX, b.maxX, vpWidth);
    cam.y = applyRubber(drag.rawY, b.minY, b.maxY, vpHeight);
    commitCamera(false);
  });

  const endPointer = event => {
    if (!pointers.has(event.pointerId)) return;
    const wasPinch = Boolean(pinch);
    const wasActive = wasPinch || Boolean(drag?.active);
    releasePointer(event.pointerId);
    pointers.delete(event.pointerId);

    // Seamless 2->1 finger handoff with zero position jump.
    if (wasPinch && pointers.size === 1) {
      pinch = null;
      const [[remId, rem]] = [...pointers.entries()];
      beginSingleDrag(remId, rem.x, rem.y, rem.type, 1, true, true);
      return;
    }

    const now = event.timeStamp || performance.now();
    const [vx, vy] = wasActive ? computeReleaseVelocity(now) : [0, 0];
    drag = null;
    pinch = null;
    samples.length = 0;
    viewport.classList.remove('is-panning');
    if (wasActive) {
      suppressPanClick = true;
      if (event.type === 'pointerup') startInertia(vx, vy);
      else settleBoundsIfNeeded();
      if (!motion) commitCamera(true);
    }
  };
  window.addEventListener('pointerup', endPointer, true);
  window.addEventListener('pointercancel', endPointer, true);
  viewport.addEventListener('lostpointercapture', endPointer);
  window.addEventListener('blur', () => {
    spaceHeld = false;
    viewport.classList.remove('is-space-pan');
    cancelGesture();
    gesture = null;
  });
  window.addEventListener('pagehide', cancelGesture);

  // A drag that ends on a screenshot must not also enlarge it.
  viewport.addEventListener('click', event => {
    if (!suppressPanClick || event.detail === 0) return;
    suppressPanClick = false;
    event.preventDefault(); event.stopPropagation();
  }, true);

  // Double-click empty canvas: toggle between focused zoom-in and Fit to screen.
  viewport.addEventListener('dblclick', event => {
    if (dialog.open) return;
    if (event.target.closest('button, a, input, select, textarea, summary, .journey-node')) return;
    syncViewportMetrics();
    const fitted = fitMetrics();
    if (fitting || Math.abs(cam.scale - fitted.scale) < 0.04) {
      fitting = false;
      const targetScale = clamp(Math.max(1, fitted.scale * 2), MIN_SCALE, 2);
      const sx = event.clientX - vpLeft;
      const sy = event.clientY - vpTop;
      const wx = (sx - cam.x) / cam.scale;
      const wy = (sy - cam.y) / cam.scale;
      flyTo(vpWidth / 2 - wx * targetScale, vpHeight / 2 - wy * targetScale, targetScale, {animate:true});
    } else {
      fitCanvas({animate:true});
    }
  });

  // ---------------------------------------------------------------------------
  // Keyboard Spatial Navigation & Spacebar Hand Tool
  // ---------------------------------------------------------------------------
  const isEditableTarget = target => Boolean(target?.closest?.('input, textarea, select, [contenteditable]'));
  const isActivatableControl = target => Boolean(target?.closest?.('button, a, summary, input, textarea, select'));

  window.addEventListener('keydown', event => {
    if (dialog.open || isEditableTarget(event.target)) return;
    if (event.code === 'Space' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (isActivatableControl(event.target)) return;
      event.preventDefault();
      if (!spaceHeld) {
        spaceHeld = true;
        viewport.classList.add('is-space-pan');
      }
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    if (event.key === '+' || event.key === '=') {
      if (mod || !isActivatableControl(event.target)) {
        event.preventDefault();
        syncViewportMetrics();
        zoomAroundSpring(targetScaleForStep(1), vpWidth / 2, vpHeight / 2);
      }
      return;
    }
    if (event.key === '-' || event.key === '_') {
      if (mod || !isActivatableControl(event.target)) {
        event.preventDefault();
        syncViewportMetrics();
        zoomAroundSpring(targetScaleForStep(-1), vpWidth / 2, vpHeight / 2);
      }
      return;
    }
    if (event.key === '0' || (event.key === '!' && event.shiftKey)) {
      if (mod || !isActivatableControl(event.target)) {
        event.preventDefault();
        fitCanvas({animate:true});
      }
      return;
    }
    if (event.key === '1' && !mod && !event.altKey && !isActivatableControl(event.target)) {
      event.preventDefault();
      syncViewportMetrics();
      fitting = false;
      const wx = (vpWidth / 2 - cam.x) / cam.scale;
      const wy = (vpHeight / 2 - cam.y) / cam.scale;
      flyTo(vpWidth / 2 - wx, vpHeight / 2 - wy, 1, {animate:true});
      return;
    }
    if (mod || event.altKey) return;
    if (event.target !== viewport && event.target !== document.body && !viewport.contains(event.target)) return;
    if (isActivatableControl(event.target)) return;
    const step = event.shiftKey ? 320 : 120;
    if (event.key === 'ArrowLeft') { event.preventDefault(); springPanBy(step, 0); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); springPanBy(-step, 0); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); springPanBy(0, step); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); springPanBy(0, -step); }
  });

  window.addEventListener('keyup', event => {
    if (event.code === 'Space' && spaceHeld) {
      spaceHeld = false;
      viewport.classList.remove('is-space-pan');
    }
  });

  // ---------------------------------------------------------------------------
  // Detail Dialog Zoom + Drag-to-Pan
  // ---------------------------------------------------------------------------
  // While the detail is open, pinch/Ctrl+wheel magnifies the screenshot inside
  // its frame instead, and dragging pans the magnified screenshot smoothly.
  let detailZoom = 1, detailWidth = 0, detailPan = null;
  function cancelDetailPan() {
    if (detailPan && imageFrame.hasPointerCapture(detailPan.id)) {
      try { imageFrame.releasePointerCapture(detailPan.id); } catch {}
    }
    detailPan = null;
    imageFrame.classList.remove('is-panning');
  }
  function resetDetailZoom() {
    cancelDetailPan();
    detailZoom = 1;
    imageFrame.classList.remove('is-zoomed');
    imageFrame.removeAttribute('style');
    fullImage.removeAttribute('style');
  }
  function zoomDetail(next, clientX, clientY) {
    const zoom = clamp(next, 1, 4);
    const before = fullImage.getBoundingClientRect();
    if (!before.width || !before.height) return;
    const px = clamp((clientX - before.left) / before.width, 0, 1);
    const py = clamp((clientY - before.top) / before.height, 0, 1);
    if (detailZoom === 1) {
      detailWidth = before.width;
      imageFrame.style.width = `${imageFrame.clientWidth}px`; imageFrame.style.height = `${imageFrame.clientHeight}px`;
    }
    if (zoom === 1) { resetDetailZoom(); return; }
    detailZoom = zoom;
    imageFrame.classList.add('is-zoomed');
    Object.assign(fullImage.style, {width:`${detailWidth * zoom}px`, height:'auto', maxWidth:'none', maxHeight:'none'});
    const after = fullImage.getBoundingClientRect();
    imageFrame.scrollLeft += after.left + px * after.width - clientX;
    imageFrame.scrollTop += after.top + py * after.height - clientY;
  }
  imageFrame.addEventListener('dblclick', event => {
    if (!dialog.open) return;
    zoomDetail(detailZoom > 1.05 ? 1 : 2, event.clientX, event.clientY);
  });
  imageFrame.addEventListener('pointerdown', event => {
    if (!dialog.open || detailZoom <= 1 || (event.pointerType === 'mouse' && event.button !== 0)) return;
    cancelDetailPan();
    detailPan = {id:event.pointerId, x:event.clientX, y:event.clientY, left:imageFrame.scrollLeft, top:imageFrame.scrollTop, active:false};
  });
  imageFrame.addEventListener('pointermove', event => {
    if (!detailPan || detailPan.id !== event.pointerId) return;
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) { cancelDetailPan(); return; }
    if (!detailPan.active && Math.hypot(event.clientX - detailPan.x, event.clientY - detailPan.y) < 3) return;
    detailPan.active = true;
    event.preventDefault();
    try { imageFrame.setPointerCapture(event.pointerId); } catch {}
    imageFrame.classList.add('is-panning');
    imageFrame.scrollLeft = detailPan.left - (event.clientX - detailPan.x);
    imageFrame.scrollTop = detailPan.top - (event.clientY - detailPan.y);
  });
  imageFrame.addEventListener('pointerup', cancelDetailPan);
  imageFrame.addEventListener('pointercancel', cancelDetailPan);
  imageFrame.addEventListener('lostpointercapture', cancelDetailPan);

  // ---------------------------------------------------------------------------
  // Intelligent Wheel, Trackpad Pan & Pinch-Zoom Engine
  // ---------------------------------------------------------------------------
  function normalizeWheelDelta(event) {
    let dx = event.deltaX, dy = event.deltaY;
    if (event.deltaMode === 1) { dx *= 24; dy *= 24; }
    else if (event.deltaMode === 2) { dx *= vpWidth * 0.85; dy *= vpHeight * 0.85; }
    return [dx, dy];
  }

  function zoomTarget(factor, clientX, clientY, {smooth = false} = {}) {
    const target = dialog.open ? imageFrame : viewport;
    const rect = target.getBoundingClientRect();
    // iOS gesture events carry no pointer position; zoom around the centre.
    const x = Number.isFinite(clientX) ? clientX : rect.left + rect.width / 2;
    const y = Number.isFinite(clientY) ? clientY : rect.top + rect.height / 2;
    if (dialog.open) { zoomDetail(detailZoom * factor, x, y); return; }
    syncViewportMetrics();
    const sx = x - vpLeft;
    const sy = y - vpTop;
    const base = smooth && motion?.mode === 'spring' && motion.lockAnchor ? Math.exp(motion.targetLogScale) : cam.scale;
    if (smooth) zoomAroundSpring(base * factor, sx, sy);
    else zoomAroundImmediate(cam.scale * factor, sx, sy);
  }

  let gesture = null;
  // The canvas owns pinch and Ctrl/Command + wheel zoom across the whole page.
  // Left to the browser over the header or the open detail, they magnify the
  // page itself, which then stays zoomed and hides the canvas controls.
  window.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      if (gesture) return;
      const [, dy] = normalizeWheelDelta(event);
      // Discrete physical mouse wheel notches (>= 50px or line mode) use
      // critically-damped focal-locked spring zoom; trackpad pinch stays 1:1.
      const discrete = event.deltaMode !== 0 || (Number.isInteger(event.deltaY) && Math.abs(event.deltaY) >= 50);
      const factor = Math.exp(-clamp(dy, -240, 240) * (discrete ? 0.0025 : 0.008));
      zoomTarget(factor, event.clientX, event.clientY, {smooth:discrete});
      return;
    }
    // Two-finger trackpad scroll / mouse wheel over the canvas pans infinitely.
    if (dialog.open || !viewport.contains(event.target)) return;
    event.preventDefault();
    syncViewportMetrics();
    stopMotion();
    fitting = false;
    let [dx, dy] = normalizeWheelDelta(event);
    if (event.shiftKey && dx === 0) { dx = dy; dy = 0; }
    const b = cameraBounds(cam.scale);
    const nextX = cam.x - dx;
    const nextY = cam.y - dy;
    // Soft progressive damping if scrolling past world bounds.
    cam.x = nextX < b.minX ? cam.x - dx * 0.25 : nextX > b.maxX ? cam.x - dx * 0.25 : nextX;
    cam.y = nextY < b.minY ? cam.y - dy * 0.25 : nextY > b.maxY ? cam.y - dy * 0.25 : nextY;
    cam.x = clamp(cam.x, b.minX - vpWidth * 0.35, b.maxX + vpWidth * 0.35);
    cam.y = clamp(cam.y, b.minY - vpHeight * 0.35, b.maxY + vpHeight * 0.35);
    commitCamera(false);
    scheduleWheelSettle();
  }, {passive:false});

  // Safari reports trackpad pinch as gesture events rather than Ctrl + wheel.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) window.addEventListener(type, event => {
    event.preventDefault();
    if (type === 'gestureend') gesture = null;
    else if (type === 'gesturestart') gesture = {open:dialog.open, scale:1};
    else if (gesture?.open === dialog.open) { zoomTarget(event.scale / gesture.scale, event.clientX, event.clientY); gesture.scale = event.scale; }
  }, {passive:false});

  window.addEventListener('popstate', () => { applyLocation(); settleHistory(); });
  rebuildView(); render(); setTheme(theme); applyLocation(true);
})();
