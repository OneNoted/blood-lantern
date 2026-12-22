from itertools import product
import json
from pathlib import Path
from random import Random
import re
import sqlite3
from tempfile import TemporaryDirectory

from ranking import contribution, display
from support import ROOT, lantern
from update import pipe


def examples():
    rng = Random(53)
    words = "lamp lamps red rail rail rails box signal exit red".split()
    terms = words[:6] + ["lamp red", "rail lamp", "rail rail", "lamp lamp", "signal box", "la*", "ra*", "missing"]
    lines = ["lamp lamp lamp lamp", "rail lamp red rail", "signal box at exit", "exit by signal box",
             "lamp rail lamp rail lamp", "rail rails lamps", "exit", "box", "lamp"]
    for _ in range(41):
        lines.append(rng.choice([" ", " - ", "_", ". "]).join(rng.choices(words, k=rng.randrange(1, 15))))
    cases = [(a, op, d, b) for a, b in [("lamp", "rail"), ("rail", "rail"), ("lamp", "la*"),
                                        ("signal box", "exit"), ("lamp red", "rail lamp")]
             for op, d in product(["BEFORE", "NEAR"], [0, 1, 3])]
    for _ in range(40):
        cases.append((rng.choice(terms), rng.choice(["BEFORE", "NEAR"]), rng.randrange(7), rng.choice(terms)))
    return lines, cases


def spans(words, expr):
    for i, word in enumerate(words):
        if expr.endswith("*"):
            if word.startswith(expr[:-1]):
                yield i, i + 1
        else:
            phrase = expr.split()
            if words[i:i + len(phrase)] == phrase:
                yield i, i + len(phrase)


def expected(tokens, a, op, d, b):
    selected = {}
    total = sum(len(row) for row in tokens)
    for row_id, row in enumerate(tokens, 1):
        words = [match.group() for match in row]
        windows = {}
        for (start, stop), (pos, end) in product(spans(words, a), spans(words, b)):
            if 0 <= pos - stop <= d:
                windows[start] = min(windows.get(start, len(words)), end)
            if op == "NEAR" and 0 <= start - end <= d:
                windows[pos] = min(windows.get(pos, len(words)), stop)
        if windows:
            first = min(windows)
            selected[row_id] = (len(windows), row[first].start(), row[windows[first] - 1].end())
    matches = []
    for row_id, (tf, start, stop) in selected.items():
        scores = contribution(tf, len(selected), 2, len(tokens[row_id - 1]), len(tokens), total)
        matches.append((row_id, start, stop, tf, len(selected), scores[-1]))
    return sorted(matches, key=lambda row: (-row[-1], row[0]))


def verify(lines, cases, args):
    queries = [f"{display(a)} {op}/{d} {display(b)}" for a, op, d, b in cases]
    data = ("\n".join(queries) + "\n").encode()
    answers = pipe("session", "--json", "--explain", "--limit", "100", *args, raw=data).splitlines()
    assert len(answers) == len(cases)
    db = sqlite3.connect(":memory:")
    db.execute("CREATE VIRTUAL TABLE lines USING fts5(body)")
    db.executemany("INSERT INTO lines VALUES (?)", [(text,) for text in lines])
    tokens = [list(re.finditer("[a-z]+", text)) for text in lines]
    for (a, op, d, b), output in zip(cases, answers):
        wanted = expected(tokens, a, op, d, b)
        result = json.loads(output)
        got = []
        for hit in result["hits"]:
            proof, = hit["proof"]
            assert proof["distance"] == d and proof["field"] == op.lower()
            got.append((hit["line"], hit["start"], hit["end"], proof["tf"], proof["df"], hit["score"]))
        assert got == wanted and len(got) == result["total"], ((a, op, d, b), got, wanted)
        if op == "NEAR" and a != b and a.isalpha() and b.isalpha():
            sql = "SELECT rowid FROM lines WHERE lines MATCH ?"
            rows = {r[0] for r in db.execute(sql, (f"NEAR({a} {b}, {d})",))}
            assert rows == {r[0] for r in got}
    db.close()


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        source = Path(folder) / "route.txt"
        disk = source.with_suffix(".lnt")
        lines, cases = examples()
        source.write_text("\n".join(lines))
        verify(lines, cases, [source])
        lantern("build", disk, source)
        source.unlink()
        verify(lines, cases, ["--index", disk])
    print(f"{len(cases)} proximity cases matched exhaustive nonoverlapping spans and scores in both modes.")
