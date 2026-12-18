#!/usr/bin/env python3
"""Fetch missing book cover images via DriveThruRPG's public product API."""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

CONTENT_DIR = "sites/spheres/src/content"
COVERS_DIR = "sites/spheres/src/assets/covers"
API_BASE = "https://api.drivethrurpg.com/api/vBeta/products"
CDN_BASE = "https://d1vzi28wh99zvq.cloudfront.net/images"
UA = "Mozilla/5.0 (compatible; SpheresWikiCoverFetcher/1.0)"
REQUEST_DELAY_SEC = 1.0
RATE_LIMIT_WAIT_SEC = 5.0
MAX_CONSECUTIVE_BLOCKS = 3

PRODUCT_ID_RE = re.compile(r"/product/(\d+)")


def is_webp_bytes(data: bytes) -> bool:
    return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"


def parse_simple_yaml_scalars(text: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    for line in text.splitlines():
        match = re.match(r"^\s*([A-Za-z0-9_]+)\s*:\s*(.+?)\s*$", line)
        if not match:
            continue
        key, raw_val = match.group(1), match.group(2)
        if (raw_val.startswith('"') and raw_val.endswith('"')) or (
            raw_val.startswith("'") and raw_val.endswith("'")
        ):
            raw_val = raw_val[1:-1]
        fields[key] = raw_val
    return fields


def find_missing_cover_books() -> list[tuple[str, str, str]]:
    """Return [(slug, yaml_path, product_id)] for live commercial books needing covers."""
    targets: list[tuple[str, str, str]] = []
    if not os.path.isdir(CONTENT_DIR):
        return targets

    for slug in sorted(os.listdir(CONTENT_DIR)):
        if slug == "__built-in__":
            continue
        yaml_path = os.path.join(CONTENT_DIR, slug, "_book.yaml")
        if not os.path.isfile(yaml_path):
            continue
        with open(yaml_path, encoding="utf-8") as fh:
            raw = fh.read()
        fields = parse_simple_yaml_scalars(raw)
        if fields.get("staged", "").lower() == "true":
            continue
        if fields.get("publisher", "").strip().endswith("(Community)"):
            continue

        cover_name = fields.get("coverImage", "").strip()
        if cover_name and cover_name != "undefined":
            if os.path.isfile(os.path.join(COVERS_DIR, cover_name)):
                continue
        elif os.path.isfile(os.path.join(COVERS_DIR, f"{slug}.webp")):
            # Cover already exists locally, just missing field
            update_book_yaml_cover(yaml_path, f"{slug}.webp")
            print(f"✓ {slug}: linked existing cover {slug}.webp")
            continue

        buy_url = fields.get("buyUrl", "")
        match = PRODUCT_ID_RE.search(buy_url)
        if not match:
            continue
        targets.append((slug, yaml_path, match.group(1)))

    return targets


def update_book_yaml_cover(yaml_path: str, filename: str) -> None:
    with open(yaml_path, encoding="utf-8") as fh:
        lines = fh.readlines()

    cover_line = f'coverImage: "{filename}"\n'
    for idx, line in enumerate(lines):
        if re.match(r"^\s*coverImage\s*:", line):
            lines[idx] = cover_line
            with open(yaml_path, "w", encoding="utf-8") as fh:
                fh.writelines(lines)
            return

    new_lines: list[str] = []
    inserted = False
    for line in lines:
        new_lines.append(line)
        if not inserted and re.match(r"^\s*buyUrl\s*:", line):
            if not line.endswith("\n"):
                new_lines[-1] = line + "\n"
            new_lines.append(cover_line)
            inserted = True

    if not inserted:
        if new_lines and not new_lines[-1].endswith("\n"):
            new_lines[-1] += "\n"
        new_lines.append(cover_line)

    with open(yaml_path, "w", encoding="utf-8") as fh:
        fh.writelines(new_lines)


def convert_to_webp(raw_bytes: bytes, dest_path: str) -> bool:
    if is_webp_bytes(raw_bytes):
        with open(dest_path, "wb") as fh:
            fh.write(raw_bytes)
        return True

    with tempfile.NamedTemporaryFile(delete=False) as tmp:
        tmp.write(raw_bytes)
        tmp_path = tmp.name

    try:
        try:
            from PIL import Image

            with Image.open(tmp_path) as img:
                img.save(dest_path, "WEBP", quality=85)
            with open(dest_path, "rb") as fh:
                if is_webp_bytes(fh.read()):
                    return True
            if os.path.isfile(dest_path):
                os.remove(dest_path)
        except ImportError:
            pass
        except Exception:
            if os.path.isfile(dest_path):
                os.remove(dest_path)

        converter: list[str] | None = None
        if shutil.which("cwebp"):
            converter = ["cwebp", "-quiet", "-q", "85", tmp_path, "-o", dest_path]
        elif shutil.which("magick"):
            converter = ["magick", tmp_path, dest_path]
        elif shutil.which("convert"):
            converter = ["convert", tmp_path, dest_path]
        elif shutil.which("ffmpeg"):
            converter = ["ffmpeg", "-y", "-loglevel", "error", "-i", tmp_path, dest_path]
        else:
            return False

        subprocess.run(converter, check=True, capture_output=True, timeout=30)
        if not os.path.isfile(dest_path):
            return False
        with open(dest_path, "rb") as fh:
            data = fh.read()
        if not is_webp_bytes(data):
            os.remove(dest_path)
            return False
        return True
    except (OSError, subprocess.SubprocessError):
        if os.path.isfile(dest_path):
            os.remove(dest_path)
        return False
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(
        url, headers={"User-Agent": UA, "Accept": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def fetch_json_with_retry(url: str) -> dict:
    """Fetch JSON from DriveThruRPG's public API, retrying once after HTTP 429."""
    try:
        return fetch_json(url)
    except urllib.error.HTTPError as err:
        if err.code != 429:
            raise
        time.sleep(RATE_LIMIT_WAIT_SEC)
        return fetch_json(url)


def main() -> int:
    os.makedirs(COVERS_DIR, exist_ok=True)
    targets = find_missing_cover_books()
    print(f"Found {len(targets)} live commercial books missing covers.")

    downloaded = 0
    skipped = 0
    failed = 0
    consecutive_blocks = 0

    for idx, (slug, yaml_path, product_id) in enumerate(targets):
        if idx > 0:
            time.sleep(REQUEST_DELAY_SEC)

        api_url = f"{API_BASE}/{product_id}"
        try:
            payload = fetch_json_with_retry(api_url)
            consecutive_blocks = 0
            data_obj = payload.get("data")
            attrs = (
                data_obj.get("attributes", payload)
                if isinstance(data_obj, dict)
                else payload
            )
            rel_img = attrs.get("webImage") or attrs.get("image")
            if not rel_img or not isinstance(rel_img, str):
                print(f"⚠ {slug} ({product_id}): no webImage or image in API response")
                skipped += 1
                continue

            img_url = f"{CDN_BASE}/{rel_img.lstrip('/')}"
            raw_bytes = fetch_bytes(img_url)
            dest_name = f"{slug}.webp"
            dest_path = os.path.join(COVERS_DIR, dest_name)

            if not convert_to_webp(raw_bytes, dest_path):
                print(
                    f"⚠ {slug} ({product_id}): downloaded asset from {rel_img} is not WebP and conversion failed/unavailable"
                )
                skipped += 1
                continue

            update_book_yaml_cover(yaml_path, dest_name)
            downloaded += 1
            print(f"✓ {slug} ({product_id}): saved {dest_name} ({len(raw_bytes)}B)")
        except urllib.error.HTTPError as err:
            print(f"✗ {slug} ({product_id}): HTTP {err.code} from DriveThruRPG API/CDN")
            failed += 1
            if err.code in (403, 429):
                consecutive_blocks += 1
                if consecutive_blocks >= MAX_CONSECUTIVE_BLOCKS:
                    print(
                        f"Stopping early after {consecutive_blocks} consecutive HTTP 403/429 responses."
                    )
                    break
            else:
                consecutive_blocks = 0
        except Exception as err:
            print(f"✗ {slug} ({product_id}): {err}")
            failed += 1
            consecutive_blocks = 0

    print(
        f"\nSummary: downloaded={downloaded}, skipped={skipped}, failed={failed}, total={len(targets)}"
    )
    return 1 if failed > 0 and downloaded == 0 else 0


if __name__ == "__main__":
    sys.exit(main())
