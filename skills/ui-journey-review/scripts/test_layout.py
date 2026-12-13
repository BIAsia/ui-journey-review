"""Tests for zero-dependency skill layout.py and build.py CLI flags (--validate, --serve)."""
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from urllib.request import urlopen

from build import build, validate
from layout import inspect_image, layout_journey, read_image_dimensions

SCRIPTS_DIR = Path(__file__).resolve().parent
EXAMPLE_DIR = SCRIPTS_DIR.parent / 'assets/examples/viewer-walkthrough'
EXAMPLE_JSON = EXAMPLE_DIR / 'journey.json'


class SkillLayoutAndCliTests(unittest.TestCase):
    def test_read_image_dimensions_png_jpeg_webp(self):
        # Real PNG from bundled example
        info = inspect_image(EXAMPLE_DIR / 'assets/outline-light.png')
        self.assertEqual(info['format'], 'png')
        self.assertGreater(info['width'], 0)
        self.assertGreater(info['height'], 0)
        self.assertEqual(len(info['sha256']), 64)

        # Synthetic JPEG (SOI + valid 17-byte SOF0 segment with 640x480)
        jpeg = bytearray([0xFF, 0xD8, 0xFF, 0xC0, 0x00, 0x11, 0x08])
        jpeg += struct.pack('>HH', 480, 640)
        jpeg += bytes([0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xFF, 0xD9])
        self.assertEqual(read_image_dimensions(bytes(jpeg)), (640, 480, 'jpeg'))

        # Synthetic WebP VP8X (1024x768)
        vp8x = bytearray(b'RIFF\x00\x00\x00\x00WEBPVP8X' + b'\x00' * 14)
        w, h = 1024 - 1, 768 - 1
        vp8x[24:27] = bytes([w & 0xFF, (w >> 8) & 0xFF, (w >> 16) & 0xFF])
        vp8x[27:30] = bytes([h & 0xFF, (h >> 8) & 0xFF, (h >> 16) & 0xFF])
        self.assertEqual(read_image_dimensions(bytes(vp8x)), (1024, 768, 'webp'))

        # Synthetic WebP VP8L (320x240)
        bits = (320 - 1) | ((240 - 1) << 14)
        vp8l = b'RIFF\x00\x00\x00\x00WEBPVP8L\x00\x00\x00\x00\x2f' + struct.pack('<I', bits)
        self.assertEqual(read_image_dimensions(vp8l), (320, 240, 'webp'))

    def test_layout_journey_hydrates_and_places_non_overlapping_branches(self):
        spec = {
            'id': 'auto-skill-flow',
            'title': 'Auto Layout Skill Flow',
            'subtitle': 'Hydrated via layout.py',
            'defaultProvenance': {
                'sourceRevision': 'abc1234',
                'device': 'Chrome 1280x820',
                'runtime': 'Chromium',
                'locale': 'en',
                'captureDate': '2026-12-13T21:00:00+08:00',
                'fixture': True,
            },
            'screens': {
                'overview': {
                    'title': 'Overview',
                    'variants': {
                        'light': {'src': 'assets/outline-light.png'},
                        'dark': {'src': 'assets/outline-dark.png'},
                    },
                },
                'zoom': {
                    'title': 'Zoomed view',
                    'variants': {
                        'light': {'src': 'assets/zoom-light.png'},
                        'dark': {'src': 'assets/zoom-dark.png'},
                    },
                },
            },
            'nodes': [
                {'id': 'start', 'kind': 'text', 'title': 'Start', 'nextLabel': 'Open'},
                {'id': 'overview', 'kind': 'screen', 'screen': 'overview', 'title': 'Overview', 'nextLabel': 'Zoom in'},
                {'id': 'zoom', 'kind': 'screen', 'screen': 'zoom', 'title': 'Zoomed'},
            ],
            'branches': [
                {
                    'id': 'branch-a',
                    'from': 'overview',
                    'title': 'Branch A',
                    'action': 'Explore A',
                    'nodes': [
                        {'id': 'a1', 'kind': 'screen', 'screen': 'zoom', 'title': 'A1'},
                        {'id': 'a2', 'kind': 'text', 'title': 'A2'},
                    ],
                },
                {
                    'id': 'branch-b',
                    'from': 'zoom',
                    'title': 'Branch B',
                    'action': 'Explore B',
                    'nodes': [
                        {'id': 'b1', 'kind': 'screen', 'screen': 'overview', 'title': 'B1'},
                    ],
                },
            ],
        }

        journey = layout_journey(spec, base_dir=EXAMPLE_DIR)
        files = validate(journey, EXAMPLE_DIR)
        self.assertEqual(len(files), 4)
        self.assertEqual(journey['schemaVersion'], 2)
        self.assertNotIn('defaultProvenance', journey)

        b1, b2 = journey['branches'][0]['bounds'], journey['branches'][1]['bounds']
        self.assertGreater(b2['x'], b1['x'] + b1['width'], 'sibling branches must not overlap horizontally')

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            shutil.copytree(EXAMPLE_DIR / 'assets', tmp_path / 'assets')
            spec_path = tmp_path / 'spec.json'
            out_json = tmp_path / 'journey.json'
            site_dir = tmp_path / 'site'
            spec_path.write_text(json.dumps(spec), encoding='utf-8')

            proc = subprocess.run(
                [sys.executable, str(SCRIPTS_DIR / 'layout.py'), str(spec_path), '--output', str(out_json), '--build', str(site_dir)],
                capture_output=True, text=True, check=True,
            )
            self.assertIn('Wrote', proc.stdout)
            self.assertIn('Built auto-skill-flow: 4 verified captures', proc.stdout)
            self.assertTrue((site_dir / 'index.html').is_file())

    def test_layout_cli_inspect_and_build_cli_validate_and_serve(self):
        # layout.py --inspect
        inspect_proc = subprocess.run(
            [sys.executable, str(SCRIPTS_DIR / 'layout.py'), '--inspect', str(EXAMPLE_DIR / 'assets/outline-light.png')],
            capture_output=True, text=True, check=True,
        )
        parsed = json.loads(inspect_proc.stdout)
        self.assertEqual(parsed['format'], 'png')
        self.assertEqual(len(parsed['sha256']), 64)

        # build.py --validate
        val_proc = subprocess.run(
            [sys.executable, str(SCRIPTS_DIR / 'build.py'), str(EXAMPLE_JSON), '--validate'],
            capture_output=True, text=True, check=True,
        )
        self.assertIn('Valid viewer-walkthrough: 4 verified captures', val_proc.stdout)

        # build.py --serve --port 0
        with subprocess.Popen(
            [sys.executable, str(SCRIPTS_DIR / 'build.py'), str(EXAMPLE_JSON), '--serve', '--port', '0', '--host', '127.0.0.1'],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        ) as serve_proc:
            try:
                url = None
                assert serve_proc.stdout is not None
                for line in serve_proc.stdout:
                    m = re.search(r'http://127\.0\.0\.1:\d+', line)
                    if m:
                        url = m.group(0)
                        break
                self.assertIsNotNone(url, 'build.py --serve should print preview URL')
                with urlopen(url, timeout=5) as resp:
                    self.assertEqual(resp.status, 200)
                    html = resp.read().decode('utf-8')
                    self.assertIn('journey-data.js', html)
            finally:
                serve_proc.terminate()
                serve_proc.wait(timeout=5)

    def test_symlink_escape_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            outside = root / 'outside'
            proj = root / 'proj'
            (proj / 'assets').mkdir(parents=True)
            outside.mkdir()
            secret = outside / 'secret.png'
            shutil.copyfile(EXAMPLE_DIR / 'assets/outline-light.png', secret)
            link = proj / 'assets/evil.png'
            os.symlink(secret, link)
            info = inspect_image(secret)
            data = {
                'schemaVersion': 2,
                'id': 'symlink-test',
                'title': 'Symlink Test',
                'screens': {
                    's1': {
                        'title': 'S1',
                        'variants': {
                            theme: {
                                'src': 'assets/evil.png',
                                'width': info['width'],
                                'height': info['height'],
                                'sha256': info['sha256'],
                                'provenance': {
                                    'sourceRevision': 'r1', 'device': 'd', 'runtime': 'r',
                                    'locale': 'en', 'captureDate': '2026-12-13', 'fixture': True, 'theme': theme,
                                },
                            }
                            for theme in ('light', 'dark')
                        },
                    },
                },
                'graph': {
                    'width': 400, 'height': 400,
                    'nodes': [{'id': 'n1', 'kind': 'screen', 'screen': 's1', 'title': 'N1', 'x': 10, 'y': 10}],
                    'edges': [],
                },
            }
            with self.assertRaisesRegex(ValueError, 'missing or external capture'):
                validate(data, proj)


if __name__ == '__main__':
    unittest.main()
