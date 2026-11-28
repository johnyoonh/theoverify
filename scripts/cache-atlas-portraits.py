#!/usr/bin/env python3
"""Explicit build step: cache listed-open-license portraits in a standalone atlas."""
import base64, concurrent.futures, json, pathlib, sys, urllib.request
root = pathlib.Path(__file__).resolve().parents[1]
source = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / "web/atlas/index.html"
out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else source.parent / "TheoVerify-Atlas-offline.html"
html = source.read_text(encoding="utf-8")
photos = json.JSONDecoder().raw_decode(html.split("const bundle=", 1)[1])[0]["atlas"]["photos"]
limit = 18 * 1024 * 1024
def fetch(item):
    key, photo = item
    if photo.get("rightsStatus") != "listed_open_license":
        return key, None, "Reuse permission pending; source link only"
    last = "No approved URL"
    for url in (photo.get("image"), photo.get("original")):
        if not url or not url.startswith("https://upload.wikimedia.org/wikipedia/commons/"):
            continue
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "TheoVerifyAtlas/2.0 (source attribution in atlas)"})
            with urllib.request.urlopen(req, timeout=30) as response:
                mime = response.headers.get_content_type()
                data = response.read(limit + 1)
            if len(data) > limit or mime not in ("image/jpeg", "image/png", "image/webp"):
                raise ValueError("Unsupported image type or size")
            if not (data.startswith(b"\xff\xd8\xff") or data.startswith(b"\x89PNG\r\n\x1a\n") or (data.startswith(b"RIFF") and data[8:12] == b"WEBP")):
                raise ValueError("Invalid image signature")
            return key, "data:" + mime + ";base64," + base64.b64encode(data).decode("ascii"), str(len(data)) + " bytes"
        except Exception as exc:
            last = str(exc)
    return key, None, last
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
    results = list(pool.map(fetch, photos.items()))
cache = {key: uri for key, uri, status in results if uri}
for key, uri, status in results:
    print(key + ": " + status)
marker = "const cachedPortraits=/*PORTRAIT_CACHE*/{};"
assert marker in html, "Missing portrait cache marker"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html.replace(marker, "const cachedPortraits=/*PORTRAIT_CACHE*/" + json.dumps(cache, separators=(",", ":")) + ";", 1), encoding="utf-8")
expected = sum(photo.get("rightsStatus") == "listed_open_license" for photo in photos.values())
print(f"Embedded {len(cache)}/{expected} open-license portraits in {out}")
sys.exit(0 if len(cache) == expected else 1)
