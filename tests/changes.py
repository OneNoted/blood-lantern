from itertools import product
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import re

from archive import envelope, segment
from collection import library
from support import ROOT, invoke, lantern


def save(records, path, width):
    files = sorted(records.items())
    if width:
        data = library([files[i:i + width] for i in range(0, len(files), width)])[0]
    else:
        data = envelope([segment(label, text) for label, text in reversed(files)])
    path.write_bytes(data)
    return data


def stats(text):
    if text is None:
        return None
    terms = [re.findall(rb"[A-Za-z0-9\x80-\xff]+", row) for row in text.split(b"\n")]
    return dict(bytes=len(text), lines=sum(bool(v) for v in terms), tokens=sum(map(len, terms)))


def location(left, right):
    pos = next((i for i, (a, b) in enumerate(zip(left, right)) if a != b), min(len(left), len(right)))
    return dict(offset=pos, line=1 + left.count(b"\n", 0, pos), column=pos - left.rfind(b"\n", 0, pos))


def expected(before, after, project=None, limit=20):
    report = dict(added=0, removed=0, modified=0, unchanged=0, changes=[])
    for path in sorted(before.keys() | after.keys()):
        if project is not None and (path.split("/", 1)[0] if "/" in path else ".") != project:
            continue
        a, b = before.get(path), after.get(path)
        if a == b:
            report["unchanged"] += 1
            continue
        kind = "added" if a is None else "removed" if b is None else "modified"
        report[kind] += 1
        entry = dict(kind=kind, path=path, before=stats(a), after=stats(b))
        if kind == "modified":
            entry.update(location(a, b))
        if len(report["changes"]) < limit:
            report["changes"].append(entry)
    return report


def run(folder):
    before = {"a/book.md": b"# v1.0.0\r\n\nEast", "b/empty": b"", "a/log.txt": b"one\ntwo\n",
              "root": b"end", "c/old": b"gone", "tab\tfile": "雪é".encode()}
    after = {"a/book.md": b"# v1.0.0\r\n\nWest", "b/added": b"", "a/log.txt": b"one\ntwo\nthree\n",
             "root": b"", "c/new": b"gone", "tab\tfile": "雪ê".encode()}
    for n in range(13):
        before[f"set/entry-{n:02}.txt"] = after[f"set/entry-{n:02}.txt"] = f"value {n}".encode()
    left, right = folder / "first", folder / "last"
    for old_width, new_width in product([0, 1, 4], [0, 2, 5]):
        old = save(before, left, old_width)
        new = save(after, right, new_width)
        for project, limit in [(None, 100), (None, 1), ("a", 3), (".", 4), ("absent", 1)]:
            extra = ["--project", project] if project else []
            response = lantern("changes", left, right, "--json", "--limit", str(limit), *extra)
            assert json.loads(response) == expected(before, after, project, limit), (old_width, new_width, response)
        assert left.read_bytes() == old and right.read_bytes() == new
    note = lantern("changes", left, right)
    assert "modified a/book.md:3:1" in note and "tab file" in note and "tab\tfile" not in note
    for other in (before, {}):
        save(other, right, 7)
        assert json.loads(lantern("changes", left, right, "--json")) == expected(before, other)
        assert json.loads(lantern("changes", right, left, "--json")) == expected(other, before)
    save(before, right, 1)
    raw = bytearray(right.read_bytes())
    raw[raw.rfind(b"LNT\x01") + 10] ^= 16
    right.write_bytes(raw)
    for a, b in [(left, right), (right, left)]:
        result = invoke("changes", a, b, "--limit", "1", "--project", "a", expected=2)
        assert not result.stdout
    invoke("changes", left, folder / "missing", expected=2)


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        run(Path(folder))
    print("Snapshot comparison agreed with independent bytes, offsets and line counts across both formats.")
