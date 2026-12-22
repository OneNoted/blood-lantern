from base64 import b64decode
import json
from pathlib import Path
import re
from shutil import which
import subprocess
from tempfile import TemporaryDirectory

from archive import field, integer, check
from collection import library
from export import Inspect
from pack_search import shelf
from peer import examples
from support import ROOT, invoke, lantern
from trees import encoded
from update import pipe


def read_book(page, queries, limit=7, large=False):
    request = json.dumps(dict(queries=queries, limit=limit, large=large))
    reply = subprocess.run(["node", "tests/book.cjs", page], cwd=ROOT, timeout=60 if large else 15,
                           capture_output=True, input=request, text=True)
    assert reply.returncode == 0, reply.stderr[-1000:]
    return json.loads(reply.stdout)


def export(folder):
    papers = shelf()
    files = sorted(papers.items())
    groups = [files[i:i + 2] for i in range(0, len(files), 2)]
    raw, listing = library(groups)
    disk = folder / "test.lnc"
    disk.write_bytes(raw)
    page = folder / "library.html"
    title = "Between projects </script> 雪"
    initial = "def:west OR version:1.2.3"
    args = ["export", "--collection", disk, page, "--title", title, "--query", initial]
    assert f"packs={len(groups)}" in lantern(*args)
    first = page.read_bytes()
    invoke(*args, expected=2)
    assert page.read_bytes() == first
    page.unlink()
    lantern(*args)
    assert page.read_bytes() == first
    html = first.decode()
    parser = Inspect()
    parser.feed(html)
    assert "connect-src 'none'" in parser.policy and title not in html and initial not in html
    payloads = re.findall(r'<script class="pack" type="application/octet-stream">([^<]+)</script>', html)
    manifest = re.search(r'<script id="library" type="application/octet-stream">([^<]+)</script>', html)
    assert len(payloads) == len(groups)
    identity = field(title.encode()) + field(initial.encode())
    counts = [len(groups), *(sum(p[k] for p in listing) for k in ("files", "bytes", "lines", "tokens")), 9]
    header = b"LNW\x01" + identity + b"".join(map(integer, counts))
    for payload, group in zip(payloads, groups):
        part = b64decode(payload, validate=True)
        assert part.startswith(b"LNB\x01" + identity + field(encoded(dict(group))))
        assert check(part[:-4]) == part[-4:]
        header += part[-4:]
    assert b64decode(manifest[1], validate=True) == header + check(header)
    disk.unlink()
    if which("node"):
        queries = examples() + [initial, "symbol:west", "ref:west", "def:north", "access:private",
                                "NEAR/3", "line:2..4", "same", "path:notes-11", "lamp NEAR/0 line",
                                "NOT section:repairs", "section:repairs OR kind:code", "kind:prose",
                                "project:a def:west", "project:z lamp", "NOT project:z", "project:b symbol:west"]
        flat = folder / "flat.lnt"
        flat.write_bytes(encoded(papers))
        expected = pipe("session", "--index", flat, "--json", "--explain", "--spans", "--limit", "7",
                        raw=("\n".join(queries) + "\n").encode(), expected=2)
        flat.unlink()
        actual = read_book(page, queries)
        assert actual["title"] == title and actual["initial"] == initial
        assert actual["paths"] == sorted(papers) and actual["tail"][0]["text"] == "same sentence"
        assert actual["replies"] == [json.loads(row) for row in expected.splitlines()]
        print(f"{len(queries)} browser searches over {len(groups)} packs matched a flat Blood index.")


def errors(folder):
    disk = folder / "bad.lnc"
    page = folder / "bad.html"
    args = ["export", "--collection", disk, page]
    groups = [[("a", b"alpha")], [("b", b"beta")], [("c", b"gamma")]]
    raw, offsets = library(groups)
    broken = bytearray(raw)
    broken[offsets[-1]["offset"] - 1] ^= 1
    disk.write_bytes(broken)
    assert "checksum" in invoke(*args, expected=2).stderr
    assert not page.exists()
    broad = [[(str(i), " ".join(f"wide{n}" for n in range(70 * i, 70 * (i + 1))).encode())] for i in range(2)]
    disk.write_bytes(library(broad)[0])
    assert "128 words" in invoke(*args, "--query", "wi*", expected=2).stderr
    assert not page.exists()
    disk.write_bytes(library([])[0])
    assert "packs=0" in lantern(*args)
    if which("node"):
        assert read_book(page, ["*"])["replies"][0]["total"] == 0


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        export(Path(folder))
        errors(Path(folder))
    print("Independent multi-pack HTML framing, empty collections and partial output cleanup passed.")
