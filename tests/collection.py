from pathlib import Path
import json
import re
from struct import pack
from tempfile import TemporaryDirectory

from archive import check, envelope, integer, segment
from support import ROOT, invoke, lantern
from trees import encoded, put
from update import pipe


def library(groups):
    raw = bytearray(b"LNC\x01\r\n\x1a\n")
    directory = bytearray(integer(len(groups)))
    listing = []
    for group in groups:
        blocks = [segment(label, source) for label, source in group]
        body = envelope(blocks)
        end = len(body) - sum(map(len, blocks))
        counts = [len(re.findall(rb"[A-Za-z0-9\x80-\xff]+", line))
                  for _, source in group for line in source.split(b"\n")]
        entry = dict(length=len(body), files=len(blocks), bytes=sum(len(s) for _, s in group),
                     lines=sum(n > 0 for n in counts), tokens=sum(counts))
        directory.extend(b"".join(integer(v) for v in entry.values()) + body[end - 4:end])
        listing.append(dict(offset=len(raw), **entry))
        raw.extend(body)
    return bytes(raw + directory + check(directory) + pack("<I", len(directory) + 8)), listing


def roundtrip(folder):
    root, path = folder / "notes", folder / "notes.lnc"
    papers = {
        "high/log.md": b"## Sunday\n\nnorth north\r\n",
        "high.txt": b"stops\n",
        "a.blood": b"namespace track\npub fn west() -> bool { true }\n",
        "éast.txt": "résumé İ i̇ K\n".encode(),
        "empty.md": b"",
    }
    for label, data in reversed(papers.items()):
        put(root, label, data)
    put(root, "bad.png", b"\x00")
    put(root, ".secret.md", b"\x00")
    files = sorted(papers.items())
    groups = [files[i:i + 2] for i in range(0, len(files), 2)]
    raw, listing = library(groups)
    args = ["collect", path, root, "--pack-files", "2"]
    dry = lantern(*args, "--dry-run")
    assert not path.exists()
    assert dry.replace("dry-run", "collected") == lantern(*args)
    assert dry.endswith(f"stored={len(raw)}")
    assert path.read_bytes() == raw
    assert json.loads(lantern("packs", path, "--json")) == listing
    assert "packs=3 files=5" in lantern("verify", "--collection", path)
    invoke(*args, expected=2)
    assert path.read_bytes() == raw
    flat = folder / "flat.lnt"
    flat.write_bytes(encoded(papers))
    for label, source in files:
        (root / label).unlink()
        assert pipe("show", "--collection", path, label, raw=b"") == source
    for extra in [[], ["--json"], ["--project", "."], ["--project", "high", "--json"], ["--project", "absent"]]:
        assert lantern("sources", "--collection", path, *extra) == lantern("sources", flat, *extra)
    assert [row["path"] for row in json.loads(lantern("sources", "--collection", path, "--json",
                                                       "--project", "high"))] == ["high/log.md"]
    for label in ["../entry.txt", "a", "missing.txt", "雪.txt"]:
        result = invoke("show", "--collection", path, label, expected=2)
        assert not result.stdout and "unknown source" in result.stderr
    for entry, labels in zip(listing, groups):
        start = entry["offset"]
        extracted = folder / "extracted.lnt"
        extracted.write_bytes(raw[start:start + entry["length"]])
        assert [x["path"] for x in json.loads(lantern("sources", extracted, "--json"))] == [p for p, _ in labels]
        lantern("verify", extracted)
    for position in [0, 7, 17, listing[1]["offset"] - 1, listing[2]["offset"] + 3, -9, -4, -1]:
        broken = bytearray(raw)
        broken[position] ^= 1
        path.write_bytes(broken)
        invoke("verify", "--collection", path, expected=2)
        assert not invoke("sources", "--collection", path, "--json", expected=2).stdout
    for invalid in [raw[:-1], raw + b"x", raw[:7], library(groups[::-1])[0], library(groups * 2)[0]]:
        path.write_bytes(invalid)
        invoke("verify", "--collection", path, expected=2)


def capacity(folder):
    root, path = folder / "tree", folder / "tree.lnc"
    root.mkdir()
    lantern("collect", path, root)
    assert path.read_bytes() == library([])[0]
    assert lantern("packs", path, "--json") == "[]"
    path.unlink()
    files = [(f"{i:04}.txt", b"a b\n") for i in range(513)]
    for label, data in files:
        put(root, label, data)
    assert "512 selected" in invoke("scan", path, root, expected=2).stderr
    assert "256 packs" in invoke("collect", path, root, "--pack-files", "1", expected=2).stderr
    assert not path.exists()
    broken = put(root, "z.txt", b"bad\x00")
    assert "NUL" in invoke("collect", path, root, expected=2).stderr
    assert not path.exists()
    broken.unlink()
    assert "packs=5 files=513" in lantern("collect", path, root)
    assert path.read_bytes() == library([files[i:i + 128] for i in range(0, 513, 128)])[0]
    assert "lines=513 tokens=1026" in lantern("verify", "--collection", path)
    assert len(json.loads(lantern("sources", "--collection", path, "--json"))) == len(files)


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        roundtrip(Path(folder))
        capacity(Path(folder))
    print("Independent collection encoding, extraction, damage, ordering and 513-file bounds passed.")
