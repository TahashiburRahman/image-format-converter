"""Check public Pages discoverability from compiled HTML without requiring JavaScript."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import urlopen
from xml.etree import ElementTree
import json
import sys

BASE = "https://tahashiburrahman.github.io/image-format-converter/"
DIST = Path(__file__).resolve().parents[1] / "dist"
LIVE = "--live" in sys.argv


def read(path):
    if LIVE:
        with urlopen(urljoin(BASE, path), timeout=20) as response:
            assert response.status == 200, path
            return response.read()
    path = path if not path.endswith("/") and path else path + "index.html"
    return (DIST / path).read_bytes()


class Document(HTMLParser):
    def __init__(self, raw):
        super().__init__()
        self.tags = {}
        self.feed(raw.decode())

    def handle_starttag(self, tag, attrs):
        self.tags.setdefault(tag, []).append(dict(attrs))


sitemap = ElementTree.fromstring(read("sitemap.xml"))
urls = [el.text for el in sitemap.findall(".//{*}loc")]
assert len(urls) == len(set(urls)) == 5
for url in urls:
    assert url.startswith(BASE)
    path = url.removeprefix(BASE)
    raw = read(path)
    doc = Document(raw)
    assert [a["href"] for a in doc.tags["link"] if a.get("rel") == "canonical"] == [url], url
    meta = {m.get("property") or m.get("name"): m.get("content") for m in doc.tags["meta"]}
    assert meta["og:url"] == url and meta.get("description"), url
    assert "noindex" not in (meta.get("robots") or ""), url
    assert meta["og:image"].startswith(BASE)
    assert read(meta["og:image"].removeprefix(BASE)).startswith(b"\xff\xd8"), meta["og:image"]
    if not path:
        assert b"LocalConvert Toolbox | Free Image, PDF &amp; OCR Tools" in raw
        assert b"Convert and resize." in raw and b"Keep your files yours." in raw
        links = {urljoin(BASE, a["href"]) for a in doc.tags["a"]}
        assert set(urls[1:]) <= links, "Guide links unavailable in the original HTML"
        assert {BASE + "?tool=all", BASE + "?tool=ocr"} <= links, "Toolbox links unavailable in the original HTML"
    if path == "animation-demo/":
        data = json.loads(raw.split(b'<script type="application/ld+json">')[1].split(b"</script>")[0])
        assert data["@type"] == "VideoObject"
        assert data["contentUrl"] == urljoin(url, doc.tags["source"][0]["src"])
        assert data["thumbnailUrl"] == urljoin(url, doc.tags["video"][0]["poster"])
        assert read(data["contentUrl"].removeprefix(BASE))[4:8] == b"ftyp"
print("PASS: project sitemap, canonicals, static guide links, share images and the demo video")
