import path from 'node:path';
import { inspectImage } from './image.js';

const DEFAULT_MOBILE_W = 200;
const DEFAULT_DESKTOP_W = 440;
const DEFAULT_DECISION_W = 160;
const DEFAULT_TEXT_W = 220;
const HEADER_H = 54;
const DECISION_H = 76;
const TEXT_H = 88;
const SPINE_GAP = 104;
const BRANCH_COL_GAP = 56;
const BRANCH_LABELED_COL_GAP = 104;
const BRANCH_ROW_GAP = 48;
const BRANCH_PAD_X = 28;
const BRANCH_PAD_TOP = 64;
const BRANCH_PAD_BOTTOM = 28;
const BRANCH_SIBLING_GAP = 36;
const CANVAS_PAD_X = 56;
const CANVAS_PAD_Y = 56;

/**
 * Identity helper for strongly typed Journey v2 specs in TypeScript / JSDoc.
 * @template T
 * @param {T} spec
 * @returns {T}
 */
export function defineJourney(spec) {
  return spec;
}

function estimateScreenHeight(screen, width) {
  const v = screen?.variants?.light;
  const aspect = v?.width && v?.height ? v.height / v.width : (screen?.platform === 'mobile' ? 2.15 : 0.64);
  return HEADER_H + Math.round(width * aspect);
}

function defaultWidthForNode(node, screens, defaultPlatform) {
  if (node.width) return node.width;
  if (node.kind === 'decision') return DEFAULT_DECISION_W;
  if (node.kind === 'text') return DEFAULT_TEXT_W;
  const screen = screens[node.screen];
  const platform = screen?.platform ?? defaultPlatform ?? 'desktop-web';
  return platform === 'mobile' ? DEFAULT_MOBILE_W : DEFAULT_DESKTOP_W;
}

function estimateNodeHeight(node, screens, width) {
  if (node.kind === 'decision') return DECISION_H;
  if (node.kind === 'text') return TEXT_H;
  return estimateScreenHeight(screens[node.screen], width);
}

async function hydrateScreens(rawScreens, { baseDir, defaultProvenance }) {
  const screens = {};
  for (const [key, screen] of Object.entries(rawScreens || {})) {
    const variants = {};
    for (const theme of ['light', 'dark']) {
      const raw = screen.variants?.[theme];
      if (!raw) throw new Error(`${key}: missing ${theme} variant`);
      let width = raw.width;
      let height = raw.height;
      let sha256 = raw.sha256;
      if (baseDir && (!width || !height || !sha256)) {
        const info = await inspectImage(path.resolve(baseDir, raw.src));
        width = width ?? info.width;
        height = height ?? info.height;
        sha256 = sha256 ?? info.sha256;
      }
      const provenance = {
        ...(defaultProvenance || {}),
        ...(raw.provenance || {}),
        theme,
      };
      variants[theme] = {
        src: raw.src,
        width,
        height,
        sha256,
        provenance,
      };
    }
    const { variants: _ignored, ...rest } = screen;
    screens[key] = { ...rest, variants };
  }
  return screens;
}

function routeBranchEdge(fromItem, toItem, { isFromSpine = false, isFirstBranchNode = false, branchBoxY = 0 } = {}) {
  const fromNode = fromItem.node;
  const fromH = fromItem.height;
  const toNode = toItem.node;
  const toH = toItem.height;

  if (isFromSpine) {
    const ax = Math.round(fromNode.x + fromNode.width / 2);
    const ay = fromNode.y + fromH + 52;
    const bx = Math.round(toNode.x + toNode.width / 2);
    const by = isFirstBranchNode ? branchBoxY : toNode.y;
    const midY = Math.round((ay + by) / 2);
    const points = ax === bx ? [[ax, ay], [bx, by]] : [[ax, ay], [ax, midY], [bx, midY], [bx, by]];
    const labelAt = [Math.round((ax + bx) / 2), ax === bx ? midY : midY - 18];
    return { points, labelAt };
  }

  const overlapTop = Math.max(fromNode.y, toNode.y);
  const overlapBot = Math.min(fromNode.y + fromH, toNode.y + toH);
  if (overlapTop < overlapBot && (fromNode.x + fromNode.width <= toNode.x || toNode.x + toNode.width <= fromNode.x)) {
    const midY = Math.round((overlapTop + overlapBot) / 2);
    const [x1, x2] = fromNode.x + fromNode.width <= toNode.x
      ? [fromNode.x + fromNode.width, toNode.x]
      : [fromNode.x, toNode.x + toNode.width];
    return {
      points: [[x1, midY], [x2, midY]],
      labelAt: [Math.round((x1 + x2) / 2), midY - 20],
    };
  }

  if (toNode.y + toH <= fromNode.y) {
    const ax = Math.round(fromNode.x + fromNode.width / 2);
    const ay = fromNode.y;
    const bx = Math.round(toNode.x + toNode.width / 2);
    const by = toNode.y + toH;
    const midY = Math.round((ay + by) / 2);
    const points = ax === bx ? [[ax, ay], [bx, by]] : [[ax, ay], [ax, midY], [bx, midY], [bx, by]];
    return { points, labelAt: [Math.round((ax + bx) / 2), midY] };
  }

  const ax = Math.round(fromNode.x + fromNode.width / 2);
  const ay = fromNode.y + fromH;
  const bx = Math.round(toNode.x + toNode.width / 2);
  const by = toNode.y;
  const midY = Math.round((ay + by) / 2);
  const points = ax === bx ? [[ax, ay], [bx, by]] : [[ax, ay], [ax, midY], [bx, midY], [bx, by]];
  return { points, labelAt: [Math.round((ax + bx) / 2), midY] };
}

/**
 * Automatically compute non-overlapping spine, edge, and collapsible-branch coordinates
 * (and optionally hydrate PNG/JPEG/WebP dimensions & SHA-256 checksums from `baseDir`).
 *
 * @param {Record<string, any>} spec
 * @param {{ baseDir?: string, defaultProvenance?: Record<string, any>, spineGap?: number, maxBranchCols?: number }} [options]
 */
export async function layoutJourney(spec, options = {}) {
  const spineGap = options.spineGap ?? SPINE_GAP;
  const defaultPlatform = spec.platform ?? 'desktop-web';
  const defaultProvenance =
    spec.defaultProvenance || options.defaultProvenance
      ? { ...(spec.defaultProvenance || {}), ...(options.defaultProvenance || {}) }
      : undefined;
  const screens = await hydrateScreens(spec.screens, {
    baseDir: options.baseDir,
    defaultProvenance,
  });

  const spineSpec = spec.nodes || spec.graph?.nodes || [];
  if (!spineSpec.length) throw new Error('layoutJourney requires at least one main-spine node');

  // Measure spine heights to establish a clean horizontal visual centerline.
  const measuredSpine = spineSpec.map(node => {
    const width = defaultWidthForNode(node, screens, defaultPlatform);
    const height = estimateNodeHeight(node, screens, width);
    return { node, width, height };
  });

  const maxSpineH = Math.max(...measuredSpine.map(m => m.height));
  const spineCenterY = CANVAS_PAD_Y + Math.round(maxSpineH / 2);

  let cursorX = CANVAS_PAD_X;
  const placedSpine = [];
  const spineById = new Map();

  for (const item of measuredSpine) {
    const x = item.node.x ?? cursorX;
    const y = item.node.y ?? Math.max(CANVAS_PAD_Y, spineCenterY - Math.round(item.height / 2));
    const placed = {
      ...item.node,
      x,
      y,
      width: item.width,
    };
    placedSpine.push(placed);
    spineById.set(placed.id, { node: placed, height: item.height });
    cursorX = x + item.width + spineGap;
  }

  // Route main-spine edges: explicit edges if provided, else sequential links along spine.
  const rawMainEdges = spec.edges || spec.graph?.edges;
  const spineEdges = [];
  if (Array.isArray(rawMainEdges)) {
    for (const edge of rawMainEdges) {
      if (Array.isArray(edge.points) && edge.points.length >= 2) {
        spineEdges.push(edge);
        continue;
      }
      const from = spineById.get(edge.from);
      const to = spineById.get(edge.to);
      if (!from || !to) throw new Error(`Edge references unknown node: ${edge.from} -> ${edge.to}`);
      const x1 = from.node.x + from.node.width;
      const x2 = to.node.x;
      const y = spineCenterY;
      const built = {
        ...edge,
        points: [[x1, y], [x2, y]],
      };
      if (edge.label && !edge.labelAt) {
        built.labelAt = [Math.round((x1 + x2) / 2), y - 20];
      }
      spineEdges.push(built);
    }
  } else {
    for (let i = 0; i < placedSpine.length - 1; i++) {
      const a = placedSpine[i];
      const b = placedSpine[i + 1];
      const x1 = a.x + a.width;
      const x2 = b.x;
      const y = spineCenterY;
      const label = a.nextLabel;
      const edge = { from: a.id, to: b.id, points: [[x1, y], [x2, y]] };
      if (label) {
        edge.label = label;
        edge.labelAt = [Math.round((x1 + x2) / 2), y - 20];
      }
      spineEdges.push(edge);
    }
  }

  // Strip helper-only `nextLabel` if present.
  const cleanSpineNodes = placedSpine.map(({ nextLabel: _n, ...rest }) => rest);

  // Place collapsible branches below the main spine with guaranteed zero horizontal overlap.
  const spineBottom = Math.max(...placedSpine.map(n => n.y + spineById.get(n.id).height));
  const branchTopY = spineBottom + 116;
  const placedBranches = [];
  let minAllowedBoxX = CANVAS_PAD_X;
  let canvasMaxX = Math.max(...placedSpine.map(n => n.x + n.width)) + CANVAS_PAD_X;
  let canvasMaxY = spineBottom + CANVAS_PAD_Y;

  for (const branch of spec.branches || []) {
    const anchor = spineById.get(branch.from);
    if (!anchor) throw new Error(`Branch ${branch.id} references unknown spine screen: ${branch.from}`);

    const branchNodesSpec = branch.nodes || [];
    if (!branchNodesSpec.length) throw new Error(`Branch ${branch.id} requires at least one node`);
    const measured = branchNodesSpec.map(n => {
      const width = defaultWidthForNode(n, screens, defaultPlatform);
      const height = estimateNodeHeight(n, screens, width);
      return { node: n, width, height };
    });

    const hasBranchLabels =
      branchNodesSpec.some(n => Boolean(n.nextLabel)) ||
      (Array.isArray(branch.edges) && branch.edges.some(e => Boolean(e.label)));
    const colGap = hasBranchLabels ? BRANCH_LABELED_COL_GAP : BRANCH_COL_GAP;

    const isMobileBranch = measured.every(m => m.width <= 260);
    const cols = Math.min(measured.length, branch.cols ?? options.maxBranchCols ?? (isMobileBranch ? 3 : 3));
    const colWidths = Array.from({ length: cols }, () => 0);
    const rows = Math.ceil(measured.length / cols);
    const rowHeights = Array.from({ length: rows }, () => 0);

    measured.forEach((m, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      colWidths[c] = Math.max(colWidths[c], m.width);
      rowHeights[r] = Math.max(rowHeights[r], m.height);
    });

    const innerW = colWidths.reduce((sum, w) => sum + w, 0) + Math.max(0, cols - 1) * colGap;
    const innerH = rowHeights.reduce((sum, h) => sum + h, 0) + Math.max(0, rows - 1) * BRANCH_ROW_GAP;
    const boxW = innerW + BRANCH_PAD_X * 2;
    const boxH = innerH + BRANCH_PAD_TOP + BRANCH_PAD_BOTTOM;

    const desiredBoxX = Math.max(CANVAS_PAD_X, anchor.node.x - BRANCH_PAD_X);
    const boxX = Math.max(desiredBoxX, minAllowedBoxX);
    const boxY = branchTopY;
    minAllowedBoxX = boxX + boxW + BRANCH_SIBLING_GAP;

    const nodes = [];
    const branchNodeById = new Map();
    measured.forEach((m, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      let nx = boxX + BRANCH_PAD_X;
      for (let i = 0; i < c; i++) nx += colWidths[i] + colGap;
      let ny = boxY + BRANCH_PAD_TOP;
      for (let i = 0; i < r; i++) ny += rowHeights[i] + BRANCH_ROW_GAP;
      const placed = { ...m.node, x: m.node.x ?? nx, y: m.node.y ?? ny, width: m.width };
      nodes.push(placed);
      branchNodeById.set(placed.id, { node: placed, height: m.height });
    });

    const bounds = branch.bounds ?? { x: boxX, y: boxY, width: boxW, height: boxH };
    const firstBranchNodeId = nodes[0]?.id;
    const edges = [];
    if (Array.isArray(branch.edges) && branch.edges.length > 0) {
      for (const edge of branch.edges) {
        if (Array.isArray(edge.points) && edge.points.length >= 2) {
          edges.push(edge);
          continue;
        }
        const fromSpine = spineById.get(edge.from);
        const from = branchNodeById.get(edge.from) || fromSpine;
        const to = branchNodeById.get(edge.to) || spineById.get(edge.to);
        if (!from || !to) throw new Error(`Branch ${branch.id} edge references unknown node: ${edge.from} -> ${edge.to}`);
        const routed = routeBranchEdge(from, to, {
          isFromSpine: Boolean(fromSpine && !branchNodeById.has(edge.from)),
          isFirstBranchNode: edge.to === firstBranchNodeId,
          branchBoxY: bounds.y,
        });
        const built = { ...edge, points: routed.points };
        if (edge.label && !edge.labelAt) built.labelAt = routed.labelAt;
        edges.push(built);
      }
    } else if (nodes.length > 0) {
      const entry = routeBranchEdge(anchor, branchNodeById.get(nodes[0].id), {
        isFromSpine: true,
        isFirstBranchNode: true,
        branchBoxY: bounds.y,
      });
      edges.push({ from: branch.from, to: nodes[0].id, points: entry.points });
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i];
        const b = nodes[i + 1];
        const routed = routeBranchEdge(branchNodeById.get(a.id), branchNodeById.get(b.id));
        const edge = { from: a.id, to: b.id, points: routed.points };
        if (a.nextLabel) {
          edge.label = a.nextLabel;
          edge.labelAt = routed.labelAt;
        }
        edges.push(edge);
      }
    }

    const cleanBranchNodes = nodes.map(({ nextLabel: _n, ...rest }) => rest);
    const { cols: _c, ...restBranch } = branch;
    placedBranches.push({
      ...restBranch,
      bounds,
      nodes: cleanBranchNodes,
      edges,
    });
  }

  if (placedBranches.length > 0) {
    canvasMaxY = spineBottom + 52 + CANVAS_PAD_Y;
  }

  const out = {
    schemaVersion: 2,
    id: spec.id,
    title: spec.title,
    ...(spec.subtitle !== undefined ? { subtitle: spec.subtitle } : {}),
    ...(spec.platform !== undefined ? { platform: spec.platform } : {}),
    ...(spec.install !== undefined ? { install: spec.install } : {}),
    ...(spec.repo !== undefined ? { repo: spec.repo } : {}),
    screens,
    graph: {
      width: spec.graph?.width ?? canvasMaxX,
      height: spec.graph?.height ?? canvasMaxY,
      nodes: cleanSpineNodes,
      edges: spineEdges,
    },
    ...(placedBranches.length ? { branches: placedBranches } : {}),
    ...(spec.nodeAliases ? { nodeAliases: spec.nodeAliases } : {}),
  };

  return out;
}
