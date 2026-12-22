from collections import defaultdict, deque
import json
from pathlib import Path
from random import Random
import re
from tempfile import TemporaryDirectory

from changes import save
from support import ROOT, invoke, lantern


def matches(data, query):
    lines = []
    pos = 0
    for i, raw in enumerate(data.split(b"\n"), 1):
        body = raw.removesuffix(b"\r")
        words = list(re.finditer(rb"[A-Za-z0-9\x80-\xff]+", body))
        lamp = next((w for w in words if w.group().lower() == b"lamp"), None)
        if query == "*":
            keep = bool(words)
        elif query == "NOT lamp":
            keep = bool(words) and not lamp
        else:
            keep = lamp and (query == "lamp" or 2 <= i <= 8)
        if keep:
            left, right = lamp.span() if query in ("lamp", "lamp line:2..8") else (0, 0)
            lines.append(dict(line=i, origin=pos, bytes=len(body), snippet=body.decode(), offset=0,
                              start=left, end=right))
        pos += len(raw) + 1
    return lines


def oracle(before, after, query, limit):
    report = dict(added=0, removed=0, retained=0, moved=0, changes=[])
    for path in sorted(before.keys() | after.keys()):
        old = matches(before.get(path, b""), query)
        fresh = matches(after.get(path, b""), query)
        a = {(row["line"], row["snippet"]) for row in old}
        b = {(row["line"], row["snippet"]) for row in fresh}
        fixed = a & b
        report["retained"] += len(fixed)
        remaining = {row["line"]: row for row in old if (row["line"], row["snippet"]) not in fixed}
        waiting = defaultdict(deque)
        for n, row in remaining.items():
            waiting[row["snippet"]].append(n)
        added = []
        for row in fresh:
            text = row["snippet"]
            if (row["line"], text) in fixed:
                continue
            if waiting[text]:
                remaining.pop(waiting[text].popleft())
                report["retained"] += 1
                report["moved"] += 1
            else:
                added.append(row)
        for kind, rows in [("removed", remaining.values()), ("added", added)]:
            report[kind] += len(rows)
            for row in rows:
                if len(report["changes"]) < limit:
                    report["changes"].append(dict(path=path, kind=kind, **row))
    return report


def exercise(folder):
    rng = Random(720)
    cases = ["", "Lamp", "north lamp", "lamp lamp", "south?", "snow 雪 lamp", "Lamp", "!", "lamp!"]
    before, after = {}, {}
    for i in range(9):
        label = f"{i % 3}/file {i}.txt"
        lines = rng.choices(cases, k=15)
        if i != 3:
            before[label] = "\r\n".join(lines).encode()
        if i != 4:
            rng.shuffle(lines)
            lines[:3] = rng.choices(cases, k=4)
            after[label] = "\n".join(lines).encode()
    left, right = folder / "old", folder / "new"
    for old_width, new_width in [(0, 4), (1, 0), (3, 2)]:
        save(before, left, old_width)
        save(after, right, new_width)
        for query in ["*", "lamp", "NOT lamp", "lamp line:2..8"]:
            for limit in [1, 100]:
                args = ["changes", left, right, "--query", query, "--limit", str(limit), "--json"]
                actual = json.loads(lantern(*args))
                assert actual == oracle(before, after, query, limit), (actual, query)
    scoped = json.loads(lantern("changes", left, right, "--query", "lamp", "--project", "1", "--json"))
    narrow = lambda books: {k: v for k, v in books.items() if k.startswith("1/")}
    assert scoped == oracle(narrow(before), narrow(after), "lamp", 20)
    invoke("changes", left, right, "--query", "bad OR", expected=2)
    invoke("changes", left, right, "--query", "lamp", "--query", "lamp", expected=2)
    words = {f"x-{i}": f"word{i}".encode() for i in range(200)}
    save(dict(list(words.items())[:100]), left, 10)
    save(dict(list(words.items())[100:]), right, 10)
    combined = json.loads(lantern("changes", left, right, "--query", "wo*", "--json"))
    assert combined["removed"] == combined["added"] == 100
    save(words, left, 10)
    assert "over 128 words" in invoke("changes", left, right, "--query", "wo*", expected=2).stderr


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        exercise(Path(folder))
    print("Line changes matched independent multiset pairing across moves, repeated lines, filters and pack boundaries.")
