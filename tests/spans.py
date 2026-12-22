from itertools import product
import json
from pathlib import Path
from random import Random
import re
from tempfile import TemporaryDirectory

from proximity import spans
from support import ROOT, lantern
from update import pipe


def windows(words, clause):
    value = clause["value"]
    if clause["field"] == "prefix":
        value += "*"
    left = list(spans(words, value))
    if "right" not in clause:
        return left
    gap = clause["distance"]
    best = {}
    for (s, t), (u, v) in product(left, spans(words, clause["right"])):
        if 0 <= u - t <= gap:
            best[s] = min(best.get(s, len(words)), v)
        if clause["field"] == "near" and 0 <= s - v <= gap:
            best[u] = min(best.get(u, len(words)), t)
    return list(best.items())


def highlight(raw, hit):
    tokens = list(re.finditer(rb"[a-zA-Z\x80-\xff]+", raw))
    words = [token.group().decode().lower() for token in tokens]
    marked = set()
    for clause in hit["proof"]:
        found = windows(words, clause)
        assert clause["tf"] == len(found)
        for start, end in found:
            marked.update(range(tokens[start].start(), tokens[end - 1].end()))
    runs = []
    left = hit["offset"]
    right = left + len(hit["snippet"].encode())
    for i in range(left, right):
        if i not in marked:
            continue
        if not runs or runs[-1][1] < i:
            runs.append([i, i + 1])
        else:
            runs[-1][1] = i + 1
    assert hit["spans"] == runs, (raw, hit["spans"], runs)
    for start, end in runs:
        assert raw[start:end].decode()


def check(args, lines):
    queries = ["*", 'exit OR rail OR "signal box"', 'exit AND ("rail rail" OR ra*)',
               "rail NEAR/3 ra* OR signal", '"signal box" BEFORE/4 ra* OR 雪',
               "(red AND absent) OR exit", "NOT NOT ra* OR 雪", "(exit AND NOT rail) OR red"]
    data = ("\n".join(queries) + "\n").encode()
    options = ["session", "--json", "--explain", "--limit", "100"]
    baseline = pipe(*options, *args, raw=data).splitlines()
    detailed = pipe(*options, "--spans", *args, raw=data).splitlines()
    assert len(baseline) == len(detailed) == len(queries)
    for before, after in zip(baseline, detailed):
        result = json.loads(after)
        for hit in result["hits"]:
            highlight(lines[hit["line"] - 1].encode(), hit)
            del hit["spans"]
        assert result == json.loads(before)


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        root = Path(folder)
        file = root / "timetable.txt"
        disk = root / "timetable.lnt"
        rng = Random(774)
        words = ["rails", "RAIL", "rail", "red", "snow", "雪", "exit", "signal box"]
        lines = [rng.choice([" ", " - ", "_"]).join(rng.choices(words, k=rng.randrange(1, 70)))
                 for _ in range(40)]
        file.write_text("\n".join(lines))
        check([file], lines)
        lantern("build", disk, file)
        file.unlink()
        check(["--index", disk], lines)
    print("Every visible highlight agreed with a byte mask, with stable rankings, explanations and offsets.")
