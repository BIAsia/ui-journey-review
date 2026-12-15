"""Auto-hydrate PNG/JPEG/WebP dimensions, SHA-256 checksums, and non-overlapping layout (Python 3.10+)."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import struct
import sys

DEFAULT_MOBILE_W = 200
DEFAULT_DESKTOP_W = 440
DEFAULT_DECISION_W = 160
DEFAULT_TEXT_W = 220
HEADER_H = 54
DECISION_H = 76
TEXT_H = 88
SPINE_GAP = 104
BRANCH_COL_GAP = 56
BRANCH_LABELED_COL_GAP = 104
BRANCH_ROW_GAP = 48
BRANCH_PAD_X = 28
BRANCH_PAD_TOP = 64
BRANCH_PAD_BOTTOM = 28
BRANCH_SIBLING_GAP = 36
CANVAS_PAD_X = 56
CANVAS_PAD_Y = 56

PNG_SIG = b'\x89PNG\r\n\x1a\n'


def read_image_dimensions(buf: bytes) -> tuple[int, int, str]:
    """Parse pixel dimensions from PNG, JPEG, or WebP bytes without external dependencies."""
    if not isinstance(buf, (bytes, bytearray)) or len(buf) < 12:
        raise ValueError('Unsupported or truncated image buffer')

    # PNG: 8-byte signature + IHDR width/height at offsets 16..24
    if len(buf) >= 24 and buf[:8] == PNG_SIG:
        width, height = struct.unpack('>II', buf[16:24])
        return width, height, 'png'

    # WebP: RIFF....WEBP followed by VP8X / VP8L / VP8 chunk
    if buf[:4] == b'RIFF' and buf[8:12] == b'WEBP':
        chunk = buf[12:16]
        if chunk == b'VP8X' and len(buf) >= 30:
            width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16))
            height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16))
            return width, height, 'webp'
        if chunk == b'VP8L' and len(buf) >= 25 and buf[20] == 0x2F:
            bits = struct.unpack('<I', buf[21:25])[0]
            width = (bits & 0x3FFF) + 1
            height = ((bits >> 14) & 0x3FFF) + 1
            return width, height, 'webp'
        if chunk == b'VP8 ' and len(buf) >= 30:
            width = struct.unpack('<H', buf[26:28])[0] & 0x3FFF
            height = struct.unpack('<H', buf[28:30])[0] & 0x3FFF
            return width, height, 'webp'

    # JPEG: SOI (0xFF 0xD8) followed by SOF0..SOF15 markers
    if buf[0] == 0xFF and buf[1] == 0xD8:
        offset = 2
        n = len(buf)
        while offset + 4 <= n:
            while offset < n and buf[offset] != 0xFF:
                offset += 1
            while offset < n and buf[offset] == 0xFF:
                offset += 1
            if offset >= n:
                break
            marker = buf[offset]
            offset += 1
            if marker in (0xD9, 0xDA):  # EOI or SOS
                break
            if marker == 0x01 or 0xD0 <= marker <= 0xD7:
                continue
            if offset + 2 > n:
                break
            seg_len = struct.unpack('>H', buf[offset:offset + 2])[0]
            if seg_len < 2 or offset + seg_len > n:
                break
            is_sof = (
                0xC0 <= marker <= 0xC3
                or 0xC5 <= marker <= 0xC7
                or 0xC9 <= marker <= 0xCB
                or 0xCD <= marker <= 0xCF
            )
            if is_sof and offset + 7 <= n:
                height, width = struct.unpack('>HH', buf[offset + 3:offset + 7])
                return width, height, 'jpeg'
            offset += seg_len

    raise ValueError('Unrecognized raster image format (expected PNG, JPEG, or WebP)')


def inspect_image(file_path: Path | str) -> dict:
    """Inspect a local raster screenshot file: returns width, height, format, bytes, and sha256."""
    buf = Path(file_path).read_bytes()
    width, height, fmt = read_image_dimensions(buf)
    return {
        'width': width,
        'height': height,
        'format': fmt,
        'bytes': len(buf),
        'sha256': hashlib.sha256(buf).hexdigest(),
    }


def _estimate_screen_height(screen: dict | None, width: int | float) -> int:
    v = (screen or {}).get('variants', {}).get('light', {})
    if v.get('width') and v.get('height'):
        aspect = v['height'] / v['width']
    else:
        aspect = 2.15 if (screen or {}).get('platform') == 'mobile' else 0.64
    return HEADER_H + round(width * aspect)


def _default_width(node: dict, screens: dict, default_platform: str) -> int | float:
    if node.get('width') is not None:
        return node['width']
    kind = node.get('kind')
    if kind == 'decision':
        return DEFAULT_DECISION_W
    if kind == 'text':
        return DEFAULT_TEXT_W
    screen = screens.get(node.get('screen'), {})
    platform = screen.get('platform') or default_platform or 'desktop-web'
    return DEFAULT_MOBILE_W if platform == 'mobile' else DEFAULT_DESKTOP_W


def _estimate_node_height(node: dict, screens: dict, width: int | float) -> int:
    kind = node.get('kind')
    if kind == 'decision':
        return DECISION_H
    if kind == 'text':
        return TEXT_H
    return _estimate_screen_height(screens.get(node.get('screen')), width)


def _hydrate_screens(raw_screens: dict | None, base_dir: Path | None, default_provenance: dict | None) -> dict:
    screens = {}
    for key, screen in (raw_screens or {}).items():
        variants = {}
        raw_variants = screen.get('variants') or {}
        for theme in ('light', 'dark'):
            raw = raw_variants.get(theme)
            if not raw:
                raise ValueError(f'{key}: missing {theme} variant')
            width = raw.get('width')
            height = raw.get('height')
            digest = raw.get('sha256')
            if base_dir is not None and (not width or not height or not digest):
                info = inspect_image(base_dir / raw['src'])
                width = width if width is not None else info['width']
                height = height if height is not None else info['height']
                digest = digest if digest is not None else info['sha256']
            provenance = {
                **(default_provenance or {}),
                **(raw.get('provenance') or {}),
                'theme': theme,
            }
            variants[theme] = {
                'src': raw['src'],
                'width': width,
                'height': height,
                'sha256': digest,
                'provenance': provenance,
            }
        entry = {k: v for k, v in screen.items() if k != 'variants'}
        entry['variants'] = variants
        screens[key] = entry
    return screens


def _route_branch_edge(
    from_item: tuple[dict, int],
    to_item: tuple[dict, int],
    *,
    is_from_spine: bool = False,
    is_first_branch_node: bool = False,
    branch_box_y: int | float = 0,
) -> tuple[list[list[int]], list[int]]:
    from_node, from_h = from_item
    to_node, to_h = to_item

    if is_from_spine:
        ax = round(from_node['x'] + from_node['width'] / 2)
        ay = from_node['y'] + from_h + 52
        bx = round(to_node['x'] + to_node['width'] / 2)
        by = branch_box_y if is_first_branch_node else to_node['y']
        mid_y = round((ay + by) / 2)
        pts = [[ax, ay], [bx, by]] if ax == bx else [[ax, ay], [ax, mid_y], [bx, mid_y], [bx, by]]
        label_at = [round((ax + bx) / 2), mid_y if ax == bx else mid_y - 18]
        return pts, label_at

    overlap_top = max(from_node['y'], to_node['y'])
    overlap_bot = min(from_node['y'] + from_h, to_node['y'] + to_h)
    if overlap_top < overlap_bot and (
        from_node['x'] + from_node['width'] <= to_node['x']
        or to_node['x'] + to_node['width'] <= from_node['x']
    ):
        mid_y = round((overlap_top + overlap_bot) / 2)
        if from_node['x'] + from_node['width'] <= to_node['x']:
            x1, x2 = from_node['x'] + from_node['width'], to_node['x']
        else:
            x1, x2 = from_node['x'], to_node['x'] + to_node['width']
        return [[x1, mid_y], [x2, mid_y]], [round((x1 + x2) / 2), mid_y - 20]

    if to_node['y'] + to_h <= from_node['y']:
        ax = round(from_node['x'] + from_node['width'] / 2)
        ay = from_node['y']
        bx = round(to_node['x'] + to_node['width'] / 2)
        by = to_node['y'] + to_h
        mid_y = round((ay + by) / 2)
        pts = [[ax, ay], [bx, by]] if ax == bx else [[ax, ay], [ax, mid_y], [bx, mid_y], [bx, by]]
        return pts, [round((ax + bx) / 2), mid_y]

    ax = round(from_node['x'] + from_node['width'] / 2)
    ay = from_node['y'] + from_h
    bx = round(to_node['x'] + to_node['width'] / 2)
    by = to_node['y']
    mid_y = round((ay + by) / 2)
    pts = [[ax, ay], [bx, by]] if ax == bx else [[ax, ay], [ax, mid_y], [bx, mid_y], [bx, by]]
    return pts, [round((ax + bx) / 2), mid_y]


def layout_journey(
    spec: dict,
    *,
    base_dir: Path | str | None = None,
    default_provenance: dict | None = None,
    spine_gap: int = SPINE_GAP,
    max_branch_cols: int | None = None,
) -> dict:
    """Compute non-overlapping spine, edge, and branch coordinates and hydrate image metadata."""
    resolved_base = Path(base_dir).resolve() if base_dir is not None else None
    merged_prov = {**(spec.get('defaultProvenance') or {}), **(default_provenance or {})} or None
    default_platform = spec.get('platform') or 'desktop-web'
    screens = _hydrate_screens(spec.get('screens'), resolved_base, merged_prov)

    graph_in = spec.get('graph') or {}
    spine_spec = spec.get('nodes') if spec.get('nodes') is not None else graph_in.get('nodes', [])
    if not spine_spec:
        raise ValueError('layout_journey requires at least one main-spine node')

    measured_spine = []
    for node in spine_spec:
        width = _default_width(node, screens, default_platform)
        height = _estimate_node_height(node, screens, width)
        measured_spine.append((node, width, height))

    max_spine_h = max(h for _, _, h in measured_spine)
    spine_center_y = CANVAS_PAD_Y + round(max_spine_h / 2)

    cursor_x = CANVAS_PAD_X
    placed_spine = []
    spine_by_id = {}

    for node, width, height in measured_spine:
        x = node['x'] if node.get('x') is not None else cursor_x
        y = node['y'] if node.get('y') is not None else max(CANVAS_PAD_Y, spine_center_y - round(height / 2))
        placed = {**node, 'x': x, 'y': y, 'width': width}
        placed_spine.append(placed)
        spine_by_id[placed['id']] = (placed, height)
        cursor_x = x + width + spine_gap

    raw_main_edges = spec.get('edges') if spec.get('edges') is not None else graph_in.get('edges')
    spine_edges = []
    if isinstance(raw_main_edges, list):
        for edge in raw_main_edges:
            if isinstance(edge.get('points'), list) and len(edge['points']) >= 2:
                spine_edges.append(edge)
                continue
            src = spine_by_id.get(edge['from'])
            dst = spine_by_id.get(edge['to'])
            if not src or not dst:
                raise ValueError(f"Edge references unknown node: {edge['from']} -> {edge['to']}")
            x1 = src[0]['x'] + src[0]['width']
            x2 = dst[0]['x']
            y = spine_center_y
            built = {**edge, 'points': [[x1, y], [x2, y]]}
            if edge.get('label') and not edge.get('labelAt'):
                built['labelAt'] = [round((x1 + x2) / 2), y - 20]
            spine_edges.append(built)
    else:
        for i in range(len(placed_spine) - 1):
            a = placed_spine[i]
            b = placed_spine[i + 1]
            x1 = a['x'] + a['width']
            x2 = b['x']
            y = spine_center_y
            edge = {'from': a['id'], 'to': b['id'], 'points': [[x1, y], [x2, y]]}
            label = a.get('nextLabel')
            if label:
                edge['label'] = label
                edge['labelAt'] = [round((x1 + x2) / 2), y - 20]
            spine_edges.append(edge)

    clean_spine_nodes = [{k: v for k, v in n.items() if k != 'nextLabel'} for n in placed_spine]

    spine_bottom = max(n['y'] + spine_by_id[n['id']][1] for n in placed_spine)
    branch_top_y = spine_bottom + 116
    placed_branches = []
    min_allowed_box_x = CANVAS_PAD_X
    canvas_max_x = max(n['x'] + n['width'] for n in placed_spine) + CANVAS_PAD_X
    canvas_max_y = spine_bottom + CANVAS_PAD_Y

    for branch in spec.get('branches') or []:
        anchor = spine_by_id.get(branch['from'])
        if not anchor:
            raise ValueError(f"Branch {branch['id']} references unknown spine screen: {branch['from']}")

        branch_nodes_spec = branch.get('nodes') or []
        if not branch_nodes_spec:
            raise ValueError(f"Branch {branch['id']} requires at least one node")
        measured = []
        for n in branch_nodes_spec:
            width = _default_width(n, screens, default_platform)
            height = _estimate_node_height(n, screens, width)
            measured.append((n, width, height))

        raw_branch_edges = branch.get('edges')
        has_branch_labels = any(n.get('nextLabel') for n in branch_nodes_spec) or (
            isinstance(raw_branch_edges, list) and any(e.get('label') for e in raw_branch_edges)
        )
        col_gap = BRANCH_LABELED_COL_GAP if has_branch_labels else BRANCH_COL_GAP

        cols = min(len(measured), branch.get('cols') or max_branch_cols or 3)
        col_widths = [0] * cols
        rows = math.ceil(len(measured) / cols)
        row_heights = [0] * rows

        for idx, (_, w, h) in enumerate(measured):
            c = idx % cols
            r = idx // cols
            col_widths[c] = max(col_widths[c], w)
            row_heights[r] = max(row_heights[r], h)

        inner_w = sum(col_widths) + max(0, cols - 1) * col_gap
        inner_h = sum(row_heights) + max(0, rows - 1) * BRANCH_ROW_GAP
        box_w = inner_w + BRANCH_PAD_X * 2
        box_h = inner_h + BRANCH_PAD_TOP + BRANCH_PAD_BOTTOM

        desired_box_x = max(CANVAS_PAD_X, anchor[0]['x'] - BRANCH_PAD_X)
        box_x = max(desired_box_x, min_allowed_box_x)
        box_y = branch_top_y
        min_allowed_box_x = box_x + box_w + BRANCH_SIBLING_GAP

        nodes = []
        branch_node_by_id = {}
        for idx, (n, w, h) in enumerate(measured):
            c = idx % cols
            r = idx // cols
            nx = box_x + BRANCH_PAD_X + sum(col_widths[i] + col_gap for i in range(c))
            ny = box_y + BRANCH_PAD_TOP + sum(row_heights[i] + BRANCH_ROW_GAP for i in range(r))
            placed = {
                **n,
                'x': n['x'] if n.get('x') is not None else nx,
                'y': n['y'] if n.get('y') is not None else ny,
                'width': w,
            }
            nodes.append(placed)
            branch_node_by_id[placed['id']] = (placed, h)

        bounds = branch.get('bounds') or {'x': box_x, 'y': box_y, 'width': box_w, 'height': box_h}
        first_branch_node_id = nodes[0]['id']
        edges = []
        if isinstance(raw_branch_edges, list) and raw_branch_edges:
            for edge in raw_branch_edges:
                if isinstance(edge.get('points'), list) and len(edge['points']) >= 2:
                    edges.append(edge)
                    continue
                from_spine = spine_by_id.get(edge['from'])
                src = branch_node_by_id.get(edge['from']) or from_spine
                dst = branch_node_by_id.get(edge['to']) or spine_by_id.get(edge['to'])
                if not src or not dst:
                    raise ValueError(f"Branch {branch['id']} edge references unknown node: {edge['from']} -> {edge['to']}")
                pts, label_at = _route_branch_edge(
                    src,
                    dst,
                    is_from_spine=bool(from_spine and edge['from'] not in branch_node_by_id),
                    is_first_branch_node=edge['to'] == first_branch_node_id,
                    branch_box_y=bounds['y'],
                )
                built = {**edge, 'points': pts}
                if edge.get('label') and not edge.get('labelAt'):
                    built['labelAt'] = label_at
                edges.append(built)
        else:
            entry_pts, _ = _route_branch_edge(
                anchor,
                branch_node_by_id[nodes[0]['id']],
                is_from_spine=True,
                is_first_branch_node=True,
                branch_box_y=bounds['y'],
            )
            edges.append({'from': branch['from'], 'to': nodes[0]['id'], 'points': entry_pts})
            for idx in range(len(nodes) - 1):
                a = nodes[idx]
                b = nodes[idx + 1]
                pts, label_at = _route_branch_edge(branch_node_by_id[a['id']], branch_node_by_id[b['id']])
                built = {'from': a['id'], 'to': b['id'], 'points': pts}
                if a.get('nextLabel'):
                    built['label'] = a['nextLabel']
                    built['labelAt'] = label_at
                edges.append(built)

        clean_branch_nodes = [{k: v for k, v in n.items() if k != 'nextLabel'} for n in nodes]
        rest_branch = {k: v for k, v in branch.items() if k != 'cols'}
        placed_branches.append({**rest_branch, 'bounds': bounds, 'nodes': clean_branch_nodes, 'edges': edges})

    if placed_branches:
        canvas_max_y = spine_bottom + 52 + CANVAS_PAD_Y

    out = {
        'schemaVersion': 2,
        'id': spec['id'],
        'title': spec['title'],
    }
    for key in ('subtitle', 'platform', 'install', 'repo'):
        if key in spec and spec[key] is not None:
            out[key] = spec[key]
    out['screens'] = screens
    out['graph'] = {
        'width': graph_in.get('width') if graph_in.get('width') is not None else canvas_max_x,
        'height': graph_in.get('height') if graph_in.get('height') is not None else canvas_max_y,
        'nodes': clean_spine_nodes,
        'edges': spine_edges,
    }
    if placed_branches:
        out['branches'] = placed_branches
    if spec.get('nodeAliases'):
        out['nodeAliases'] = spec['nodeAliases']
    return out


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('spec', nargs='?', type=Path, help='Concise journey spec JSON (assets resolved relative to this file unless --base-dir is set)')
    parser.add_argument('--base-dir', type=Path, help='Base directory for resolving relative asset paths (default: spec parent directory)')
    parser.add_argument('-o', '--output', type=Path, help='Write hydrated Journey v2 JSON to this file (default: print to stdout)')
    parser.add_argument('--build', type=Path, metavar='SITE_DIR', help='Also validate and export the static site into SITE_DIR')
    parser.add_argument('--spine-gap', type=int, default=SPINE_GAP, help=f'Horizontal gap between main-spine nodes (default: {SPINE_GAP})')
    parser.add_argument('--max-branch-cols', type=int, help='Maximum columns inside auto-laid-out branches (default: 3)')
    parser.add_argument('--inspect', nargs='+', type=Path, metavar='IMAGE', help='Inspect PNG/JPEG/WebP dimensions and SHA-256 checksums without laying out a journey')
    args = parser.parse_args(argv)

    try:
        if args.inspect:
            results = [{**inspect_image(p), 'path': str(p)} for p in args.inspect]
            print(json.dumps(results[0] if len(results) == 1 else results, indent=2))
            return

        if not args.spec:
            parser.error('Provide a spec JSON path, or use --inspect IMAGE ...')

        spec_path = args.spec.resolve()
        base_dir = args.base_dir.resolve() if args.base_dir else spec_path.parent
        spec = json.loads(spec_path.read_text(encoding='utf-8'))
        journey = layout_journey(
            spec,
            base_dir=base_dir,
            spine_gap=args.spine_gap,
            max_branch_cols=args.max_branch_cols,
        )
        rendered = json.dumps(journey, indent=2, ensure_ascii=False) + '\n'

        if args.output:
            out_path = args.output.resolve()
            if args.build and journey['screens'] and out_path.parent != base_dir and not (out_path.parent / 'assets').is_dir():
                parser.exit(
                    1,
                    f'Cannot build journey: --output directory ({out_path.parent}) does not contain assets/; '
                    f'write journey.json alongside assets/ (e.g. {base_dir / "journey.json"}) or copy assets/ there first.\n',
                )
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_text(rendered, encoding='utf-8')
            branch_count = len(journey.get('branches', []))
            print(
                f"Wrote {out_path}: {len(journey['screens'])} screens, "
                f"{len(journey['graph']['nodes'])} main nodes, {branch_count} branches "
                f"({journey['graph']['width']}x{journey['graph']['height']})"
            )
            if args.build:
                try:
                    from build import build as build_site
                    build_site(out_path, args.build)
                except (ValueError, KeyError, TypeError, OSError) as error:
                    parser.exit(1, f'Cannot build journey: {error}\n')
        else:
            if args.build:
                parser.error('--build requires --output so build.py has a journey.json file alongside assets/')
            sys.stdout.write(rendered)
    except (ValueError, KeyError, TypeError, OSError) as error:
        parser.exit(1, f'Cannot lay out journey: {error}\n')


if __name__ == '__main__':
    main()
