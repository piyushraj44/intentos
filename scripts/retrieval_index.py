"""Rebuild local title/URL index. Inspect the diff before accepting new titles."""
from pathlib import Path
import json, re, concurrent.futures
import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin, urlsplit

root = Path(__file__).resolve().parents[1]
sources = [
    ("3D & animation", "https://docs.blender.org/manual/en/latest/glossary/index.html", "dt[id^=term-]"),
    ("machine learning", "https://scikit-learn.org/stable/glossary.html", "dt[id^=term-]"),
    ("databases", "https://www.postgresql.org/docs/current/glossary.html", "dt[id^=GLOSSARY-]"),
    ("accessibility", "https://www.w3.org/TR/WCAG22/", "dt dfn[id]"),
    ("security", "https://cheatsheetseries.owasp.org/", 'a[href*="cheatsheets/"]'),
]

def fetch(args):
    domain, url, selector = args
    response = requests.get(url, timeout=30)
    response.raise_for_status()
    page = BeautifulSoup(response.content.decode(), "html.parser")
    out = {}
    for tag in page.select(selector):
        for link in tag.select(".headerlink"):
            link.decompose()
        term = " ".join(tag.get_text().split())
        href = urljoin(url, tag["href"] if tag.name == "a" else "#" + tag["id"])
        if (3 <= len(term) <= 75 and len(term.split()) <= 7 and
            re.fullmatch(r"[\w., '()/+&’–-]+", term) and
            urlsplit(href)[:2] == urlsplit(url)[:2]):
            out[term, domain] = href
    print(domain, len(out))
    if len(out) < 40:
        raise RuntimeError("Check source markup")
    return out

if __name__ == "__main__":
    rows = {}
    for title, url in json.loads((root / "research/references.json").read_text(encoding="utf8")).items():
        domain = {"developer.mozilla.org": "web", "docs.godotengine.org": "games", "glossary.cncf.io": "cloud"}[urlsplit(url).hostname]
        rows[title, domain] = url
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        for result in pool.map(fetch, sources):
            rows.update(result)
    # Keep original project guidance separate from upstream title metadata.
    for line in (root / "research/phrases.txt").read_text(encoding="utf8").splitlines():
        term, action, *_ = line.split("|")
        rows[term, "IntentOS"] = "research/phrases.txt"
    dst = root / "shared/retrievalData.json"
    dst.write_text(json.dumps([[*key, url] for key, url in sorted(rows.items())], ensure_ascii=False, indent=1)+"\n", encoding="utf8")
