from pathlib import Path
from tempfile import TemporaryDirectory
import json
from zlib import adler32

from archive import field, integer
from collection import library
from concord import books
from ranking import analyze, display, expected
from support import ROOT, invoke, lantern
from trees import encoded


def stamp(records, plan):
    signature = bytearray(b"p1" + field(plan.encode()))
    for path, body in sorted(records.items()):
        for value in [path.encode(), body]:
            signature.extend(integer(len(value)) + integer(adler32(value)))
    return adler32(signature)


def token(stamp_value, score, row):
    body = f"p1.{stamp_value}.{score}.{row}"
    return f"{body}.{adler32(body.encode())}"


def exercise(folder):
    paths, _ = books(folder)
    records = {p.name: p.read_bytes() for p in paths}
    records["manual-1.txt"] = paths[1].read_bytes().replace(b"key", b"toy").replace(b"KEY", b"TOY")
    paths[1].write_bytes(records["manual-1.txt"])
    corpus = analyze(paths)
    positions = {(Path(path).name, n): i for i, (path, n, *_) in enumerate(corpus[0])}
    flat = folder / "flat.lnt"
    flat.write_bytes(encoded(records))
    layouts = [("--index", flat)]
    items = sorted(records.items())
    for width in [1, 2]:
        packed = folder / f"shelf-{width}"
        packed.write_bytes(library([items[i:i + width] for i in range(0, len(items), width)])[0])
        layouts.append(("--collection", packed))
    queries = ["*", "key", ("OR", "key", "night rail"), ("NOT", "rail"),
               ("AND", ("NOT", "absent"), "path:manual-1"), "absent"]
    count = 0
    for node in queries:
        query = display(node)
        wanted = expected(node, corpus)
        cursor = "first"
        seen = []
        for i in range(len(wanted) + 1):
            limit = (1, 73, 100, 19, 51)[i % 5]
            layout = layouts[i % len(layouts)]
            args = ["search", "--json", "--explain", "--spans", "--page", cursor, "--limit", str(limit)]
            page = json.loads(lantern(*args, *layout, query, expected=0 if wanted else 1))
            amount = min(len(wanted) - len(seen), limit)
            assert page["skipped"] == len(seen)
            assert page["total"] == len(wanted) and len(page["hits"]) == amount
            for hit in page["hits"]:
                actual = (hit["path"], hit["line"], hit["score"], hit["start"], hit["end"])
                path, n, _, _, score, start, end, _ = wanted[len(seen)]
                assert actual == (Path(path).name, n, score, start, end)
                assert "spans" in hit
                seen.append(actual)
            cursor = page["next"]
            count += 1
            if len(seen) == len(wanted):
                assert cursor is None
                break
            last = seen[-1]
            assert cursor == token(stamp(records, page["plan"]), last[2], positions[last[:2]])
        assert len(seen) == len(set(seen)) == len(wanted)
    print(f"{count} pages agreed with independent rankings, global ordinals and continuation bytes across three layouts.")


def errors(folder):
    a = folder / "demo-雪.txt"
    b = folder / "file.txt"
    a.write_bytes("K lamp\n\nlamp 雪\nlamp and lamp\n".encode())
    b.write_bytes(b"untouched\n")
    args = ["search", "--limit", "1", "--json", "--page"]
    first = json.loads(lantern(*args, "first", "lamp", a, b))
    cursor = first["next"]
    index = folder / "index"
    lantern("build", index, a, b)
    resumed = lantern("search", "--index", index, "--page", cursor, "--context", "1", "LAMP")
    assert "shown=2 skipped=1 next=end" in resumed
    for query, source in [("lam*", [a, b]), ("lamp", [b, a]), ("lamp", [a])]:
        result = invoke(*args, cursor, query, *source, expected=2)
        assert not result.stdout and "different query or snapshot" in result.stderr
    b.write_bytes(b"Untouched\n")
    assert not invoke(*args, cursor, "lamp", a, b, expected=2).stdout
    assert not invoke(*args, cursor[:-1], "--index", index, "lamp", expected=2).stdout
    parts = cursor.split(".")
    stale = token(int(parts[1]), int(parts[2]) + 1, int(parts[3]))
    error = invoke(*args, stale, "--index", index, "lamp", expected=2)
    assert not error.stdout and "match no longer present" in error.stderr
    print("Source edits, argument order, changed queries, stale anchors and Unicode label round trips passed.")


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        exercise(Path(folder))
        errors(Path(folder))
