from collections import defaultdict
import json
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory

from collection import library
from support import ROOT, invoke, lantern
from trees import encoded


def corpus():
    records = {}
    local = defaultdict(dict)
    sites = defaultdict(list)
    rng = Random(541)
    names = [f"platform_{n}" for n in range(7)]
    for i in range(12):
        label = f"line-{i:02}/signals.blood"
        data = bytearray()

        def name(key, n, role):
            start = len(data) - data.rfind(b"\n") - 1
            data.extend(key.encode())
            end = start + len(key)
            sites[key, role].append(dict(path=label, line=n, start=start, end=end))
            by_line = local[label, n]
            entry = by_line.setdefault(key, dict(name=key, start=start, end=end, local=0))
            entry["local"] += 1

        data.extend(b"pub fn ")
        name(names[i % 7], 1, "definitions")
        data.extend(b"() {\r\n")
        for line in range(2, 5):
            data.extend('    "雪 ignored()" '.encode())
            for key in rng.choices(names, k=5):
                name(key, line, "references")
                data.extend(b"() ")
            data.extend(b"\r\n")
        data.extend(b"}\r\n")
        records[label] = bytes(data)
    for entries in local.values():
        for key, entry in entries.items():
            for kind in ("definitions", "references"):
                found = sites[key, kind]
                entry[kind] = dict(count=len(found), **(found[0] if found else {}))
    return records, local


def compare(folder):
    records, positions = corpus()
    records["zz.txt"] = b"ignored text"
    flat = folder / "archive"
    book = folder / "shelf"
    flat.write_bytes(encoded(records))
    pairs = sorted(records.items())
    data = library([pairs[n:n + 3] for n in range(0, len(pairs), 3)])[0]
    book.write_bytes(data)
    for i, ((label, n), entries) in enumerate(positions.items()):
        source = ("--collection", book) if i % 3 else ("--index", flat)
        report = json.loads(lantern("links", "--json", *source, label, str(n)))
        assert report == dict(distinct=len(entries), symbols=list(entries.values())), (label, n, report)
    assert lantern("links", "--collection", book, "zz.txt", "1") == "symbols=0 shown=0"
    assert lantern("links", "--index", flat, pairs[0][0], "5") == "symbols=0 shown=0"
    for extra in [[], ["unknown", "1"], ["zz.txt", "0"], ["zz.txt", "2"], ["zz.txt", "1", "extra"]]:
        assert not invoke("links", "--collection", book, *extra, expected=2).stdout
    book.write_bytes(data.replace(b"ignored text", b"altered text"))
    assert not invoke("links", "--collection", book, pairs[0][0], "2", expected=2).stdout
    print(f"Symbol links agreed with independent per-site counts, byte ranges and first locations on {len(positions)} lines.")


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        compare(Path(folder))
