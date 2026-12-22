from base64 import b64decode
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from shutil import which
import subprocess
from tempfile import TemporaryDirectory

from archive import field, check
from support import ROOT, invoke, lantern


class Inspect(HTMLParser):
    def __init__(self):
        super().__init__()
        self.script = False
        self.policy = None
        self.snapshot = None
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        assert not {"src", "href", "srcset", "action"} & values.keys()
        assert all(not name.startswith("on") for name in values)
        if "id" in values:
            assert values["id"] not in self.ids
            self.ids.add(values["id"])
        if tag == "meta" and values.get("http-equiv") == "Content-Security-Policy":
            self.policy = values["content"]
        if tag == "script":
            self.script = values.get("id") == "snapshot"

    def handle_data(self, data):
        if self.script:
            self.snapshot = b64decode(data, validate=True)

    def handle_endtag(self, tag):
        if tag == "script":
            self.script = False


def inspect(page, data, title, initial=""):
    text = page.read_text()
    parser = Inspect()
    parser.feed(text)
    assert "default-src 'none'" in parser.policy and "connect-src 'none'" in parser.policy
    assert "base-uri 'none'" in parser.policy and "form-action 'none'" in parser.policy
    prefix = b"LNB\x01" + field(title.encode()) + field(initial.encode()) + field(data)
    assert parser.snapshot.startswith(prefix)
    assert parser.snapshot[-4:] == check(parser.snapshot[:-4])
    assert "<img" not in text and "raw-marker" not in text
    assert "</script><h2>" not in text and "Station </script>" not in text


def expected_rows(originals):
    files, rows = [], []
    for file_id, (path, raw) in enumerate(originals.items()):
        lines = []
        origin = 0
        while origin < len(raw):
            end = raw.find(b"\n", origin)
            if end < 0:
                end = len(raw)
            body = raw[origin:end].removesuffix(b"\r")
            number = len(lines) + 1
            lines.append([number, origin, body.decode()])
            terms = [[m.group().decode().lower(), m.start(), m.end()]
                     for m in re.finditer(rb"[A-Za-z0-9\x80-\xff]+", body)]
            if terms:
                rows.append([file_id, number, origin, body.decode(), terms])
            origin = end + 1
        files.append([str(path), lines])
    return files, rows


def reader(page, disk, originals, title):
    node = which("node")
    if not node:
        return
    child = subprocess.run([node, "tests/reader.cjs", page], cwd=ROOT, timeout=10,
                           text=True, capture_output=True, check=True)
    parsed = json.loads(child.stdout)
    assert parsed["title"] == title and not parsed["initial"]
    assert parsed["scopes"] == json.loads(lantern("outline", "--index", disk, "--json"))
    files, rows = expected_rows(originals)
    assert (parsed["files"], parsed["rows"]) == (files, rows)
    sites = [p for p in parsed["sites"] if p[0] == "lamp"]
    assert sites == [["lamp", True, 0, 3, 11, 15], ["lamp", False, 0, 5, 14, 18]]
    print("JavaScript decoded file origins, postings, declarations and nested sections.")


def export(root):
    page = root / "collection.html"
    disk = root / "yard.lnt"
    title = 'Station </script><h2>雪 "12"'
    originals = {
        root / 'book <灯>.blood': b'namespace rail\nimpl Lamp {\n    pub fn lamp() { code() }\n}\nfn toggle() { lamp() }',
        root / "notes.md": "# Changes\n## [v0.2.0]\n### Fixed\nraw-marker </script><img src=x>\n~~~\nexample\n~~~".encode(),
        root / "manual.txt": b"\n" * 799 + "\ufeffHello Àre\r\nK k K\n".encode(),
        root / "empty": b"",
    }
    for path, body in originals.items():
        path.write_bytes(body)
    lantern("build", disk, *originals)
    for path in originals:
        path.unlink()
    lantern("export", disk, page, "--title", title)
    inspect(page, disk.read_bytes(), title)
    reader(page, disk, originals, title)
    first = page.read_bytes()
    invoke("export", disk, page, "--title", "New", expected=2)
    assert first == page.read_bytes()
    duplicate = root / "copy.html"
    lantern("export", disk, duplicate, "--title", title)
    assert first == duplicate.read_bytes()
    preset = root / "preset.html"
    invoke("export", disk, preset, "--query", "NEAR/3", expected=2)
    assert not preset.exists()
    lantern("export", disk, preset, "--title", title, "--query", "ref:lamp")
    inspect(preset, disk.read_bytes(), title, "ref:lamp")
    disk.write_bytes(disk.read_bytes()[:-1])
    invalid = root / "failed.html"
    invoke("export", disk, invalid, expected=2)
    assert not invalid.exists()


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        export(Path(folder))
    print("Standalone export preserved the archive, kept all source data inert and refused existing targets.")
