#!/usr/bin/env python3
"""Download the official AWS, Azure and Google Cloud architecture icon sets.

Each provider gets its own directory under --out:

    <out>/aws/<category>/<icon>.svg      + <out>/aws/manifest.json
    <out>/azure/...                      + <out>/azure/manifest.json
    <out>/gcp/...                        + <out>/gcp/manifest.json
    <out>/index.json                     (providers present)

The current archive link is discovered on each provider's official icon page,
with a pinned fallback URL. Only the Python standard library is used.

Usage:
    python3 scripts/icons/fetch_icons.py --out apps/studio/public/icons [--provider aws ...]
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import io
import json
import re
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from providers import PROVIDERS  # noqa: E402
from providers.common import USER_AGENT, Archive, ProviderSource, first, slug  # noqa: E402

MAX_ARCHIVE_BYTES = 200 * 1024 * 1024
MAX_SVG_BYTES = 2 * 1024 * 1024

# SVGs are shown through <img>/<image>, where scripts never run, but strip active
# content anyway so the files are safe to inline later (exports, thumbnails).
_SANITIZERS = [
    (re.compile(rb"<script\b.*?</script\s*>", re.I | re.S), b""),
    (re.compile(rb"<foreignObject\b.*?</foreignObject\s*>", re.I | re.S), b""),
    (re.compile(rb"\son[a-z]+\s*=\s*(\"[^\"]*\"|'[^']*')", re.I), b""),
    (re.compile(rb"(href\s*=\s*[\"'])\s*javascript:[^\"']*", re.I), rb"\1#"),
]


def sanitize_svg(data: bytes) -> bytes:
    for pattern, repl in _SANITIZERS:
        data = pattern.sub(repl, data)
    return data


def http_get(url: str, limit: int) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as resp:  # noqa: S310 (fixed https hosts)
        data = resp.read(limit + 1)
    if len(data) > limit:
        raise RuntimeError(f"{url} is larger than {limit} bytes")
    return data


def resolve_url(archive: Archive, page_cache: dict[str, str]) -> str:
    try:
        if archive.page_url not in page_cache:
            page_cache[archive.page_url] = http_get(archive.page_url, 10 * 1024 * 1024).decode("utf-8", "replace")
        found = first(archive.link_pattern, page_cache[archive.page_url])
        if found:
            return found
        print(f"  ! no link matched on {archive.page_url}, using pinned fallback", file=sys.stderr)
    except Exception as exc:  # network or parse failure: fall back
        print(f"  ! could not read {archive.page_url} ({exc}), using pinned fallback", file=sys.stderr)
    return archive.fallback_url


def load_archive(url: str, cache_dir: Path) -> zipfile.ZipFile:
    cache_dir.mkdir(parents=True, exist_ok=True)
    cached = cache_dir / (hashlib.sha256(url.encode()).hexdigest()[:16] + ".zip")
    if not cached.exists():
        print(f"  downloading {url}")
        cached.write_bytes(http_get(url, MAX_ARCHIVE_BYTES))
    else:
        print(f"  using cached {cached.name} for {url}")
    return zipfile.ZipFile(io.BytesIO(cached.read_bytes()))


def fetch_provider(src: ProviderSource, out: Path, cache_dir: Path) -> dict:
    print(f"[{src.id}] {src.title}")
    target = out / src.id
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)

    categories: dict[str, dict] = {}
    used_ids: set[str] = set()
    sources: list[str] = []
    page_cache: dict[str, str] = {}

    for archive in src.archives:
        url = resolve_url(archive, page_cache)
        sources.append(url)
        with load_archive(url, cache_dir) as zf:
            for entry in archive.select(zf.namelist()):
                info = zf.getinfo(entry.member)
                if info.file_size > MAX_SVG_BYTES:
                    continue
                cat_slug = slug(entry.category)
                icon_id = f"{cat_slug}/{slug(entry.name)}"
                if icon_id in used_ids:
                    continue
                used_ids.add(icon_id)
                rel = f"{icon_id}.svg"
                dest = target / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(sanitize_svg(zf.read(entry.member)))
                cat = categories.setdefault(cat_slug, {"id": cat_slug, "name": entry.category, "icons": []})
                cat["icons"].append({"id": icon_id, "name": entry.name, "kind": entry.kind, "path": rel})

    for cat in categories.values():
        cat["icons"].sort(key=lambda i: i["name"].lower())
    ordered = sorted(categories.values(), key=lambda c: (c["id"] in ("groups", "categories"), c["name"].lower()))
    count = sum(len(c["icons"]) for c in ordered)
    manifest = {
        "provider": src.id,
        "title": src.title,
        "fetchedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "sources": sources,
        "license": {"url": src.license_url, "note": src.license_note},
        "count": count,
        "categories": ordered,
    }
    (target / "manifest.json").write_text(json.dumps(manifest, indent=1))
    (target / "NOTICE.md").write_text(
        f"# {src.title} icons\n\nDownloaded from {', '.join(sources)}\n\n{src.license_note}\n\nTerms: {src.license_url}\n"
    )
    print(f"  {count} icons in {len(ordered)} categories -> {target}")
    return {"id": src.id, "title": src.title, "count": count, "manifest": f"{src.id}/manifest.json"}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True, type=Path, help="output directory, e.g. apps/studio/public/icons")
    ap.add_argument("--provider", action="append", choices=sorted(PROVIDERS), help="limit to one or more providers")
    ap.add_argument("--cache", type=Path, default=Path.home() / ".cache" / "draw2code-icons")
    args = ap.parse_args()

    out: Path = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    index_path = out / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else {"providers": []}
    by_id = {p["id"]: p for p in index.get("providers", [])}

    for pid in args.provider or sorted(PROVIDERS):
        by_id[pid] = fetch_provider(PROVIDERS[pid], out, args.cache)

    order = ["aws", "azure", "gcp"]
    index["providers"] = sorted(by_id.values(), key=lambda p: order.index(p["id"]) if p["id"] in order else 99)
    index_path.write_text(json.dumps(index, indent=1))
    print(f"wrote {index_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
