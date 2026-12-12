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
  // Oreo icons from the design, drawn in currentColor.
  const line = {fill:'none', stroke:'currentColor', 'stroke-linecap':'round', 'stroke-linejoin':'round'};
  const ICONS = {
    minus: [14, [['path', {...line, d:'M3.79167 7H10.2083'}]]],
    plus: [14, [['path', {...line, d:'M3.79167 7H10.2083M7 3.79167V10.2083'}]]],
    expand: [14, [['path', {...line, d:'M8.60417 8.60417L11.8125 11.8125M8.60417 5.39583L11.8125 2.1875M11.8125 9.13894V11.8125H9.1389M11.8125 4.86111V2.1875H9.1389M2.1875 9.13894V11.8125H4.86111M2.1875 11.8125L5.39583 8.60417M2.1875 4.86111V2.1875H4.86111M5.39583 5.39583L2.1875 2.1875'}]]],
    arrowLeft: [14, [['path', {...line, d:'M7 11.5208L2.47917 7L7 2.47917M11.5208 7H2.47917'}]]],
    arrowRight: [14, [['path', {...line, d:'M2.47917 7H11.5208M7 2.47917L11.5208 7L7 11.5208'}]]],
    chevron: [12, [['path', {...line, 'stroke-width':.75, d:'M3.375 4.6875L6 7.3125L8.625 4.6875'}]]],
    sun: [14, [['path', {fill:'currentColor', d:'M7 9.625C8.44975 9.625 9.625 8.44975 9.625 7C9.625 5.55025 8.44975 4.375 7 4.375C5.55025 4.375 4.375 5.55025 4.375 7C4.375 8.44975 5.55025 9.625 7 9.625Z'}],
      ['path', {...line, 'stroke-width':1.2, d:'M7 1.12306V2.29845M7 11.7015V12.8769M2.84591 2.84496L3.67456 3.67361M10.3266 10.3263L11.1552 11.1549M1.12308 7H2.29846M11.7018 7H12.8772M3.67456 10.3263L2.84591 11.1549M11.1552 2.84496L10.3266 3.67361'}]]],
    moon: [14, [['path', {fill:'currentColor', opacity:.3, d:'M12.1037 7.27177C12.0505 8.25706 11.7131 9.20586 11.1322 10.0035C10.5513 10.8011 9.75175 11.4133 8.83029 11.7662C7.90883 12.1192 6.90488 12.1976 5.93979 11.9921C4.97469 11.7866 4.08978 11.306 3.39202 10.6083C2.69426 9.91061 2.21353 9.02575 2.00794 8.06068C1.80234 7.09561 1.88069 6.09164 2.2335 5.17015C2.58632 4.24865 3.1985 3.44908 3.99604 2.86808C4.79358 2.28709 5.74234 1.94954 6.72763 1.89625C6.95747 1.88376 7.07779 2.1573 6.95577 2.35196C5.99802 3.88433 5.59498 5.59893 6.998 7.00196C8.40103 8.40499 10.1156 8.00194 11.648 7.04419C11.8432 6.92218 12.1162 7.04192 12.1037 7.27177Z'}]]],
  };
  const icon = name => {
    const [size, shapes] = ICONS[name];
    return svg('svg', {class:`icon icon-${name}`, width:size, height:size, viewBox:`0 0 ${size} ${size}`, 'aria-hidden':'true'},
      ...shapes.map(([tag, props]) => svg(tag, props)));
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
  // Typefaces from the design; inserted by script so a slow or offline network never blocks rendering.
  document.head.append(make('link', {rel:'stylesheet', href:'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700&family=Mona+Sans:wght@400;500&display=swap'}));
  // The pill shows only "Zoom"; the current scale stays available to assistive technology.
  const zoomValue = make('span', {class:'sr-only zoom-value', id:'zoom-value'}, '100%');
  const zoomOut = make('button', {class:'zoom-step', type:'button', 'aria-label':'Zoom out', title:'Zoom out', 'aria-describedby':'zoom-value'}, icon('minus'));
  const zoomIn = make('button', {class:'zoom-step', type:'button', 'aria-label':'Zoom in', title:'Zoom in', 'aria-describedby':'zoom-value'}, icon('plus'));
  const fit = make('button', {class:'fit-control', type:'button', 'aria-label':'Fit to screen', title:'Fit to screen'}, icon('expand'));
  const viewport = make('section', {class:'journey-viewport', tabindex:'0', 'aria-label':'User journey canvas. Drag or scroll to explore.'});
  const stage = make('div', {class:'journey-stage'});
  const canvas = make('div', {class:'journey-canvas'});
  stage.append(canvas); viewport.append(stage);
  const announcement = make('span', {class:'sr-only', 'aria-live':'polite'});
  let theme = 'light';
  try { theme = localStorage.getItem('journey-theme') === 'dark' ? 'dark' : 'light'; } catch {}
  document.documentElement.dataset.theme = theme;
  const themeButtons = [];
  const imageBindings = [];
  const variantFor = screen => screen.variants?.[theme] || screen;
  // Card shape follows the capture's platform: the screen's own, else the journey's, else a portrait capture is mobile.
  const platformFor = screen => screen.platform || data.platform || (screen.variants?.light?.height > screen.variants?.light?.width ? 'mobile' : 'desktop-web');
  // Light / Dark as two pressed-state buttons in the header.
  function themeSwitch() {
    const option = (value, label, iconName) => {
      const button = make('button', {class:'control theme-option', type:'button', 'aria-pressed':String(theme === value), onClick:() => { if (theme !== value) setTheme(value); }}, icon(iconName), label);
      themeButtons.push({button, value});
      return button;
    };
    return make('div', {class:'theme-switch', role:'group', 'aria-label':'Theme'},
      option('light', 'Light', 'sun'), make('span', {class:'theme-separator', 'aria-hidden':'true'}, '/'), option('dark', 'Dark', 'moon'));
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
    for (const {button, value} of themeButtons) button.setAttribute('aria-pressed', String(theme === value));
    for (const binding of imageBindings) updateImage(binding);
  }
  const headerActions = make('div', {class:'header-actions'});
  const overflow = make('details', {class:'header-overflow'});
  const overflowToggle = make('summary', {class:'control', 'aria-label':'More actions'}, 'More');
  const branchControls = make('div', {class:'branch-controls smooth-corners'});
  overflow.append(overflowToggle);
  headerActions.append(branchControls, overflow, themeSwitch());
  const header = make('header', {class:'journey-header'}, make('div', {class:'journey-title'}, make('h1', {}, data.title), data.subtitle ? make('span', {}, data.subtitle) : null), headerActions);
  const canvasRegion = make('div', {class:'canvas-region'}, viewport,
    make('div', {class:'canvas-controls'},
      make('div', {class:'zoom-controls', role:'group', 'aria-label':'Canvas zoom'}, zoomOut, make('span', {class:'zoom-label', 'aria-hidden':'true'}, 'Zoom'), zoomValue, zoomIn), fit));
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
  // The detail is a full-window viewer: an outline of every screen, the
  // enlarged screenshot, and Prev / branch actions / Next below it. Its title
  // stays for assistive technology; Escape, the empty overlay and Back close it.
  const dialogTitle = make('h2', {id:'screen-dialog-title', class:'sr-only'});
  const dialogStatus = make('p', {class:'dialog-status', id:'detail-status'});
  // Narrow windows hide the outline; this caption repeats the open screen's title and state there.
  const caption = make('p', {class:'detail-caption', 'aria-hidden':'true'});
  const fullImage = make('img', {});
  const imageFrame = make('div', {class:'dialog-image smooth-corners'}, fullImage);
  const dialogActions = make('div', {class:'dialog-actions'});
  // Main-path screens in graph order, each followed by the screens of the branches it opens.
  const sequence = [];
  for (const node of data.graph.nodes) {
    if (node.kind === 'screen') sequence.push({node, depth:0});
    for (const branch of (data.branches || []).filter(branch => branch.from === node.id))
      for (const item of branch.nodes) if (item.kind === 'screen') sequence.push({node:item, depth:1});
  }
  const outlineItems = new Map(sequence.map(({node, depth}) => [node.id, make('li', {class:`outline-entry depth-${depth}`},
    make('button', {class:'outline-item', type:'button', onClick:() => switchDetail(node)}, node.title))]));
  const outline = make('nav', {class:'detail-outline', 'aria-label':'Screens'}, make('ol', {}, ...outlineItems.values()));
  const step = (label, iconName, offset) => {
    const parts = [make('span', {class:'detail-step-icon'}, icon(iconName)), make('span', {}, label)];
    return make('button', {class:'control detail-step', type:'button', onClick:() => {
      const index = sequence.findIndex(entry => entry.node.id === detail.node?.id);
      if (sequence[index + offset]) switchDetail(sequence[index + offset].node);
    }}, ...(offset < 0 ? parts : parts.reverse()));
  };
  const previous = step('Prev', 'arrowLeft', -1), next = step('Next', 'arrowRight', 1);
  const detailStage = make('div', {class:'detail-stage'}, imageFrame);
  const bar = make('div', {class:'detail-bar'}, previous, dialogActions, next);
  const dialog = make('dialog', {class:'image-dialog', 'aria-labelledby':'screen-dialog-title', 'aria-describedby':'detail-status'}, dialogTitle, outline, detailStage, caption, bar);
  document.body.append(dialog);
  dialog.addEventListener('click', event => {
    // The second click of a double-click that opened the detail is not a dismissal.
    if (event.detail < 2 && [dialog, detailStage].includes(event.target)) closeDetail();
  });
  // The enlarged card keeps the canvas card's proportions: radius, hairline and shadow scale with it.
  // Reserve the widest set of branch actions so Prev and Next never move under the pointer.
  let actionsWidth = 0;
  function reserveActions() {
    for (const {node} of sequence) {
      const triggers = [...document.querySelectorAll(`#node-${node.id} > .branch-trigger`)];
      if (triggers.length) actionsWidth = Math.max(actionsWidth, triggers.reduce((sum, button) => sum + button.offsetWidth, 0) + 8 * (triggers.length - 1));
    }
    actionsWidth = Math.max(actionsWidth, dialogActions.scrollWidth);
    bar.style.setProperty('--actions-width', `${Math.ceil(actionsWidth)}px`);
  }
  // Keep the open screen visible inside a long outline.
  function revealCurrent(entry) {
    if (!entry || !outline.clientHeight) return;
    const top = entry.offsetTop, bottom = top + entry.offsetHeight;
    if (top < outline.scrollTop) outline.scrollTop = top;
    else if (bottom > outline.scrollTop + outline.clientHeight) outline.scrollTop = bottom - outline.clientHeight;
  }
  const updateDetailScale = () => {
    if (detail.node && imageFrame.offsetWidth) dialog.style.setProperty('--detail-scale', String(imageFrame.offsetWidth / (detail.node.width || 160)));
  };
  new ResizeObserver(updateDetailScale).observe(imageFrame);
  fullImage.addEventListener('load', updateDetailScale);
  let view = data.graph;
  const expanded = new Set();
  const returnViews = new Map();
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
  function focusBounds(bounds) {
    fitting = false;
    setScale(Math.min(1, (viewport.clientWidth - 48) / bounds.width, (viewport.clientHeight - 48) / bounds.height), false);
    // A canvas that fits across stays centred whichever node is located.
    const across = view.width * scale <= viewport.clientWidth;
    scrollStage(across ? 0 : Math.max(0, (bounds.x + bounds.width / 2) * scale - viewport.clientWidth / 2),
      Math.max(0, (bounds.y + bounds.height / 2) * scale - viewport.clientHeight / 2));
  }
  // The stage grows past the canvas only when a view sits beyond its right or
  // bottom edge; otherwise it keeps the scaled size, so a narrow canvas stays centred.
  function scrollStage(left, top) {
    const width = view.width * scale, height = view.height * scale;
    if (left > Math.max(0, width - viewport.clientWidth)) stage.style.width = `${left + viewport.clientWidth}px`;
    if (top > Math.max(0, height - viewport.clientHeight)) stage.style.height = `${top + viewport.clientHeight}px`;
    viewport.scrollLeft = left; viewport.scrollTop = top;
  }
  function toggleBranch(branch, show = !expanded.has(branch.id)) {
    overflow.open = false;
    // The branch takes over the view and focus, so the detail must not restore them.
    closeDetail({restore:false});
    if (show) {
      returnViews.set(branch.id, {scale, left:viewport.scrollLeft, top:viewport.scrollTop, fitting});
      expanded.add(branch.id);
    } else expanded.delete(branch.id);
    rebuildView(); render();
    if (show) {
      focusBounds(branch.bounds);
      document.getElementById(`node-${branch.nodes[0].id}`).focus({preventScroll:true});
    } else {
      const origin = view.nodes.find(node => node.id === branch.from);
      const previous = returnViews.get(branch.id);
      if (previous) {
        fitting = previous.fitting; setScale(previous.scale, false);
        scrollStage(previous.left, previous.top); returnViews.delete(branch.id);
      } else focusBounds({x:origin.x - 40, y:origin.y - 40, width:640, height:600});
      document.querySelector(`#node-${branch.from} .branch-trigger`).focus({preventScroll:true});
    }
  }
  function branchButton(branch) {
    return make('button', {class:'control branch-trigger', type:'button', 'aria-expanded':expanded.has(branch.id), onClick:() => toggleBranch(branch)}, branch.action, icon('chevron'));
  }
  // The canvas opens at 100% from its top-left corner; only Fit to screen makes it follow the window.
  let scale = 1, fitting = false;
  // The enlarged screenshot is one history entry (`?detail=<node>`). Every way
  // back — Escape, the empty overlay, a branch action, browser Back or a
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
    if (awaitingPop) { queuedOpen = () => openScreen(node, trigger); return; }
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
      if (covered.scale === scale && covered.width === viewport.clientWidth && covered.height === viewport.clientHeight) viewport.scrollTo(covered.left, covered.top);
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
    next?.();
  }
  // Browsers may deliver that event only after a quick reopen (a popstate can
  // land first); by then the open dialog belongs to the next detail.
  dialog.addEventListener('close', () => { if (!dialog.open) finishDetail(); });
  function showDetail(node, trigger) {
    const screen = data.screens[node.screen];
    cancelGesture();
    if (!dialog.open) Object.assign(detail, {trigger, origin:node.id, view:{scale, left:viewport.scrollLeft, top:viewport.scrollTop, width:viewport.clientWidth, height:viewport.clientHeight}});
    detail.node = node;
    resetDetailZoom();
    dialogTitle.textContent = node.title;
    dialogStatus.textContent = [node.state, screen.historical ? screen.versionLabel : null].filter(Boolean).join(' · ');
    for (const [id, entry] of outlineItems) {
      if (id === node.id) entry.firstChild.setAttribute('aria-current', 'step'); else entry.firstChild.removeAttribute('aria-current');
    }
    outlineItems.get(node.id)?.append(dialogStatus);
    caption.replaceChildren(make('strong', {}, node.title), dialogStatus.textContent ? make('span', {}, dialogStatus.textContent) : null);
    const index = sequence.findIndex(entry => entry.node.id === node.id);
    // A step button that disables itself while focused hands focus to its partner.
    const stepped = document.activeElement;
    previous.disabled = index <= 0; next.disabled = index < 0 || index === sequence.length - 1;
    if (stepped?.disabled) {
      const partner = stepped === previous ? next : previous;
      (partner.disabled ? outlineItems.get(node.id)?.firstChild : partner)?.focus();
    }
    imageFrame.dataset.platform = platformFor(screen);
    fullImage.src = variantFor(screen).src; fullImage.alt = `${node.title} · ${node.state || screen.title}`;
    dialogActions.replaceChildren(...(data.branches || []).filter(branch => branch.from === node.id).map(branchButton));
    if (!dialog.open) {
      dialog.showModal();
      reserveActions();
      // Start keyboard navigation at the open screen rather than the first entry.
      const current = outlineItems.get(node.id)?.firstChild;
      if (current?.offsetParent) current.focus({preventScroll:true});
    } else reserveActions();
    revealCurrent(outlineItems.get(node.id));
  }
  // Prev, Next and the outline move within the one detail history entry, so
  // Back still closes the detail. A branch screen expands its branch first.
  function switchDetail(node) {
    if (!dialog.open || detail.node?.id === node.id) return;
    // A branch opened from the detail collapses back to the view the detail covered.
    const branch = (data.branches || []).find(branch => !expanded.has(branch.id) && branch.nodes.some(item => item.id === node.id));
    if (branch) returnViews.set(branch.id, {...detail.view, fitting});
    const target = resolveNode(node.id);
    // Closing still returns focus to the screenshot that opened the detail.
    detail.trigger = triggerFor({id:detail.origin});
    showDetail(target, detail.trigger);
    const state = history.state?.journeyPage === page ? {...history.state, journeyDetail:target.id} : history.state;
    history.replaceState(state, '', detailURL(target.id));
  }
  function setScale(next, preserveCenter = true) {
    const previous = scale;
    const center = [(viewport.scrollLeft + viewport.clientWidth / 2 - stage.offsetLeft) / previous, (viewport.scrollTop + viewport.clientHeight / 2) / previous];
    scale = Math.max(.05, Math.min(1.5, next));
    canvas.style.transform = `scale(${scale})`;
    stage.classList.toggle('is-fitted', fitting);
    stage.style.width = `${view.width * scale}px`; stage.style.height = `${view.height * scale}px`;
    zoomValue.textContent = `${Math.round(scale * 100)}%`;
    zoomOut.disabled = scale <= .05; zoomIn.disabled = scale >= 1.5;
    if (preserveCenter) {
      viewport.scrollLeft = center[0] * scale + stage.offsetLeft - viewport.clientWidth / 2;
      viewport.scrollTop = center[1] * scale - viewport.clientHeight / 2;
    }
  }
  function fitCanvas() {
    fitting = true;
    setScale(Math.min(1, (viewport.clientWidth - 24) / view.width, (viewport.clientHeight - 24) / view.height), false);
    viewport.scrollTo(0, 0);
  }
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
        svg('marker', {id:`arrow-${tone}`, viewBox:'0 0 8 8', refX:6, refY:4, markerWidth:8.8, markerHeight:8.8, markerUnits:'userSpaceOnUse', orient:'auto'},
          svg('path', {class:`arrow-head ${tone}`, d:'M 2 0 L 6 4 L 2 8'})))));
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
        const button = make('button', {class:'screen-button smooth-corners', type:'button', 'data-platform':platformFor(screen), 'aria-label':`Enlarge: ${node.title}`, onClick:() => {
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
      } else if (node.kind === 'note') {
        wrapper.classList.add('note-node');
        wrapper.append(make('h2', {class:'note-title'}, node.title), ...(node.body || []).map(text => make('p', {class:'note-body'}, text)),
          ...(node.code || []).map(noteSnippet));
        if (node.links?.length) wrapper.append(make('nav', {class:'note-links', 'aria-label':`${node.title}: links`}, ...node.links.map(noteLink)));
      } else {
        wrapper.classList.add('text-node'); wrapper.append(make('strong', {}, node.title));
        if (node.state) wrapper.append(make('small', {}, node.state));
      }
      const outgoing = view.edges.filter(edge => edge.from === node.id);
      if (outgoing.length) wrapper.append(make('p', {class:'sr-only'}, outgoing.map(edge => `${edge.label || 'Continue'} → ${view.nodes.find(target => target.id === edge.to).title}`).join('; ')));
      canvas.append(wrapper);
    }
    canvas.append(...labels);
    setScale(scale, false);
    announcement.textContent = `${data.title}, complete user journey, ${view.nodes.filter(node => node.kind === 'screen').length} screen states`;
  }
  // A note's command copies in one click; where the clipboard is unavailable the
  // text is selected instead so the reader can copy it themselves.
  function noteSnippet(block) {
    const code = make('code', {}, block.text);
    const status = make('span', {class:'note-copy-label'}, 'Copy');
    const copy = make('button', {class:'control note-copy', type:'button', 'aria-label':`Copy ${block.label || 'command'}`, onClick:async () => {
      clearTimeout(copy.timer);
      try { await navigator.clipboard.writeText(block.text); status.textContent = 'Copied'; }
      catch { getSelection().selectAllChildren(code); status.textContent = 'Selected'; }
      announcement.textContent = `${status.textContent} ${block.label || 'command'}`;
      copy.timer = setTimeout(() => { status.textContent = 'Copy'; }, 1600);
    }}, status);
    return make('figure', {class:'note-snippet'}, make('figcaption', {}, make('span', {}, block.label || ''), copy), make('pre', {}, code));
  }
  // External links open in a new tab. `?node=` and `?detail=` links stay in this
  // document: the URL owns location and detail, so they go through the same owners
  // as browser navigation instead of reloading the page. Anything else renders inert.
  function noteLink({label, href}) {
    if (/^https:\/\/\S+$/.test(href)) return make('a', {class:'note-link', href, target:'_blank', rel:'noopener noreferrer'}, label);
    const local = /^\?(node|detail)=([A-Za-z][A-Za-z0-9_-]*)$/.exec(href);
    if (!local) return make('span', {class:'note-link'}, label);
    const link = make('a', {class:'note-link', href}, label);
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (local[1] === 'node') { followNode(local[2]); return; }
      const node = resolveNode(local[2]);
      // Expanding a branch re-renders the note; then focus returns to the screenshot instead.
      if (node?.kind === 'screen') openScreen(node, link.isConnected ? link : triggerFor(node));
    });
    return link;
  }
  // A followed `?node=` link is one history entry. The entry it leaves keeps the
  // reader's view, so Back returns there instead of refitting the canvas.
  function followNode(id) {
    if (!dialog.open) finishDetail();
    if (awaitingPop) { queuedOpen = () => followNode(id); return; }
    const leaving = new URLSearchParams(location.search).get('node') !== id;
    // Save the view before a branch opens for the target and re-renders the canvas.
    if (leaving) saveView();
    const node = resolveNode(id);
    if (!node) return;
    if (leaving) {
      const url = new URL(location.href);
      url.search = new URLSearchParams({node:id}).toString();
      // If the browser refuses the entry (history call limits), still move.
      try { history.pushState(null, '', url); locatedID = id; } catch {}
    }
    locateNode(node);
    document.getElementById(`node-${node.id}`)?.focus({preventScroll:true});
  }
  // Saves are skipped when nothing moved; a refused write (browsers limit
  // history calls) is dropped rather than thrown to the caller.
  function saveView() {
    const saved = history.state?.journeyView, left = viewport.scrollLeft, top = viewport.scrollTop;
    if (saved && saved.scale === scale && saved.left === left && saved.top === top && saved.fitting === fitting) return;
    try { history.replaceState({...history.state, journeyView:{scale, left, top, fitting}}, ''); } catch {}
  }
  // An entry a link left keeps following the reader, so Back after Forward returns
  // to where they last were, not to where they first followed the link.
  let viewSaveTimer;
  viewport.addEventListener('scroll', () => {
    clearTimeout(viewSaveTimer);
    viewSaveTimer = setTimeout(() => { if (!dialog.open && history.state?.journeyView) saveView(); }, 200);
  }, {passive:true});
  // URL ids may be aliases or live in a collapsed branch, which opens on demand.
  function resolveNode(id) {
    const targetID = data.nodeAliases?.[id] || id;
    if (!targetID) return null;
    const branch = (data.branches || []).find(branch => branch.nodes.some(node => node.id === targetID));
    if (branch && !expanded.has(branch.id)) { expanded.add(branch.id); rebuildView(); render(); }
    return view.nodes.find(item => item.id === targetID) || null;
  }
  // A linked node is fitted to the available window; without one, start at 100% from the top-left corner.
  function locateNode(node) {
    if (!node) { fitting = false; setScale(1, false); viewport.scrollTo(0, 0); return; }
    const element = document.getElementById(`node-${node.id}`);
    focusBounds({x:node.x, y:node.y, width:element.offsetWidth, height:element.offsetHeight});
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
    const relocate = initial || nodeID !== locatedID;
    // A detail left for another location must not put back the view it covered.
    if (!target) closeDetail({restore:!relocate});
    if (relocate) {
      locatedID = nodeID;
      const saved = !initial && history.state?.journeyView;
      // A fitted view comes back fitted (centred, following the window); any other view as it was.
      if (saved) { fitting = !!saved.fitting; setScale(saved.scale, false); scrollStage(saved.left, saved.top); }
      else locateNode(nodeID ? resolveNode(nodeID) : target);
    }
    if (!target) {
      // Drop an id that names no screenshot so it cannot linger in the URL.
      if (params.has('detail')) history.replaceState(history.state, '', detailURL(null));
    } else if (detail.node?.id !== target.id) showDetail(target, triggerFor(target));
  }
  zoomOut.addEventListener('click', () => { fitting = false; setScale(scale - .1); });
  zoomIn.addEventListener('click', () => { fitting = false; setScale(scale + .1); });
  fit.addEventListener('click', fitCanvas);
  new ResizeObserver(() => { if (fitting) fitCanvas(); }).observe(viewport);
  // One pan gesture at a time, from blank canvas or a screenshot. Screenshots
  // stay clickable to enlarge; other controls keep their native actions and
  // touch scrolling stays native. The gesture ends on any release, wherever it
  // lands, and is dropped whenever the canvas stops owning input, so no stale
  // press can pan on a later hover.
  let pan = null, suppressPanClick = false;
  function cancelGesture() {
    if (pan && viewport.hasPointerCapture(pan.id)) viewport.releasePointerCapture(pan.id);
    pan = null; viewport.classList.remove('is-panning');
  }
  viewport.addEventListener('pointerdown', event => {
    cancelGesture();
    suppressPanClick = false;
    const control = event.target.closest('button, a, input, select, textarea, summary');
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    if (control && !control.matches('.screen-button')) return;
    // A note's text stays selectable.
    if (event.target.closest('.note-node')) return;
    pan = {id:event.pointerId, x:event.clientX, y:event.clientY, left:viewport.scrollLeft, top:viewport.scrollTop, active:false};
  });
  viewport.addEventListener('pointermove', event => {
    if (!pan || pan.id !== event.pointerId) return;
    // The release happened where this page could not see it.
    if (!(event.buttons & 1)) { cancelGesture(); return; }
    if (!pan.active && Math.hypot(event.clientX - pan.x, event.clientY - pan.y) < 4) return;
    event.preventDefault();
    pan.active = true; fitting = false;
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add('is-panning');
    viewport.scrollLeft = pan.left - (event.clientX - pan.x);
    viewport.scrollTop = pan.top - (event.clientY - pan.y);
  });
  const endPan = event => {
    if (!pan || pan.id !== event.pointerId) return;
    suppressPanClick = pan.active;
    cancelGesture();
  };
  window.addEventListener('pointerup', endPan, true);
  window.addEventListener('pointercancel', endPan, true);
  viewport.addEventListener('lostpointercapture', endPan);
  window.addEventListener('blur', cancelGesture);
  window.addEventListener('pagehide', cancelGesture);
  // A drag that ends on a screenshot must not also enlarge it.
  viewport.addEventListener('click', event => {
    if (!suppressPanClick || event.detail === 0) return;
    suppressPanClick = false;
    event.preventDefault(); event.stopPropagation();
  }, true);
  // The canvas owns pinch and Ctrl/Command + wheel zoom across the whole page.
  // Left to the browser over the header or the open detail, they magnify the
  // page itself, which then stays zoomed and hides the canvas controls.
  function zoomAround(next, clientX, clientY) {
    fitting = false;
    const rect = viewport.getBoundingClientRect();
    const x = Math.min(Math.max(clientX - rect.left, 0), viewport.clientWidth);
    const y = Math.min(Math.max(clientY - rect.top, 0), viewport.clientHeight);
    const anchor = [(viewport.scrollLeft + x - stage.offsetLeft) / scale, (viewport.scrollTop + y) / scale];
    setScale(next, false);
    viewport.scrollLeft = anchor[0] * scale + stage.offsetLeft - x; viewport.scrollTop = anchor[1] * scale - y;
  }
  // While the detail is open the same pinch magnifies the screenshot inside
  // its frame instead, and is reset whenever the detail closes or changes.
  let detailZoom = 1, detailWidth = 0;
  function resetDetailZoom() {
    detailZoom = 1;
    imageFrame.removeAttribute('style'); fullImage.removeAttribute('style');
  }
  function zoomDetail(next, clientX, clientY) {
    const zoom = Math.min(4, Math.max(1, next));
    const before = fullImage.getBoundingClientRect();
    if (!before.width || !before.height) return;
    const px = Math.min(Math.max((clientX - before.left) / before.width, 0), 1);
    const py = Math.min(Math.max((clientY - before.top) / before.height, 0), 1);
    if (detailZoom === 1) {
      detailWidth = before.width;
      imageFrame.style.width = `${imageFrame.clientWidth}px`; imageFrame.style.height = `${imageFrame.clientHeight}px`;
    }
    if (zoom === 1) { resetDetailZoom(); return; }
    detailZoom = zoom;
    Object.assign(fullImage.style, {width:`${detailWidth * zoom}px`, height:'auto', maxWidth:'none', maxHeight:'none'});
    const after = fullImage.getBoundingClientRect();
    imageFrame.scrollLeft += after.left + px * after.width - clientX;
    imageFrame.scrollTop += after.top + py * after.height - clientY;
  }
  function zoomTarget(factor, clientX, clientY) {
    const target = dialog.open ? imageFrame : viewport;
    // iOS gesture events carry no pointer position; zoom around the centre.
    const rect = target.getBoundingClientRect();
    const x = Number.isFinite(clientX) ? clientX : rect.left + rect.width / 2;
    const y = Number.isFinite(clientY) ? clientY : rect.top + rect.height / 2;
    if (dialog.open) zoomDetail(detailZoom * factor, x, y); else zoomAround(scale * factor, x, y);
  }
  let gesture = null;
  window.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (!gesture) zoomTarget(Math.exp(-event.deltaY * .008), event.clientX, event.clientY);
  }, {passive:false});
  // Safari reports trackpad pinch as gesture events rather than Ctrl + wheel.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) window.addEventListener(type, event => {
    event.preventDefault();
    if (type === 'gestureend') gesture = null;
    else if (type === 'gesturestart') gesture = {open:dialog.open, scale:1};
    else if (gesture?.open === dialog.open) { zoomTarget(event.scale / gesture.scale, event.clientX, event.clientY); gesture.scale = event.scale; }
  }, {passive:false});
  window.addEventListener('blur', () => { gesture = null; });
  window.addEventListener('popstate', () => { applyLocation(); settleHistory(); });
  rebuildView(); render(); setTheme(theme); applyLocation(true);
})();
