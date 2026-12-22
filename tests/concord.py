from pathlib import Path
from random import Random
import re
import sqlite3
from tempfile import TemporaryDirectory

from support import ROOT, invoke, lantern


def books(folder):
    rng = Random(971)
    nouns = "station north south east cabin rain wheel rail route brass night key light open".split()
    docs = []
    for i in range(3):
        file = folder / f"manual-{i}.txt"
        raw = ["", "key_key key", "night:rail", "open\nroute", "12 30", "!!"]
        for _ in range(103):
            terms = [rng.choice(nouns) for _ in range(rng.randrange(1, 10))]
            body = rng.choice([". ", " ", "_", "-", "  "]).join(terms)
            raw.append(body.upper() if rng.randrange(3) == 1 else body)
        file.write_bytes("\r\n".join(raw).encode())
        docs.append(file)
    return docs, nouns


def rows(paths):
    for path in paths:
        for i, body in enumerate(path.read_text().splitlines(), 1):
            yield path, i, body, list(re.finditer("[A-Za-z0-9]+", body))


def occurrences(postings, phrase):
    desired = phrase.split()
    for doc, (path, number, body, words) in enumerate(postings, 1):
        keys = [w.group().lower() for w in words]
        for j, w in enumerate(words):
            if keys[j:j + len(desired)] == desired:
                yield doc, f"{path}:{number}:{w.start() + 1}: {body}"


def phrases(folder):
    paths, nouns = books(folder)
    corpus = list(rows(paths))
    with sqlite3.connect(":memory:") as connection:
        connection.execute("CREATE VIRTUAL TABLE lines USING fts5(body, tokenize='ascii')")
        connection.executemany("INSERT INTO lines VALUES (?)", [(p[2],) for p in corpus])
        rng = Random(263)
        probes = ["night rail", "key key", "key key key", "open route", "12 30", "absent"]
        probes.extend(nouns)
        for size in (2, 3):
            probes.extend(" ".join(rng.choices(nouns, k=size)) for _ in range(12))
        for probe in probes:
            expected = list(occurrences(corpus, probe))
            fts = connection.execute('SELECT rowid FROM lines WHERE lines MATCH ?', (f'"{probe}"',))
            assert {r[0] for r in fts} == {doc for doc, _ in expected}, probe
            actual = lantern("concord", probe.upper(), *paths, expected=0 if expected else 1)
            assert actual.splitlines() == [text for _, text in expected], probe
    print(f"{len(probes)} phrases agreed with SQLite FTS5 and a byte-column scanner.")


def boundaries(folder):
    a = folder / "book"
    a.write_bytes("Ångström rail\r\n調査\n".encode())
    assert lantern("concord", "rail", a) == f"{a}:1:12: Ångström rail"
    assert lantern("terms", "A_b ÉCLAIR") == "0..1\ta\n2..3\tb\n4..11\téclair"
    link = folder / "link"
    link.symlink_to(a)
    for args in [
        ("concord", ".", a), ("concord", "a " * 33, a), ("stats", a, a),
        ("stats", link), ("stats", folder), ("stats", folder / "missing"),
    ]:
        result = invoke(*args, expected=2)
        assert not result.stdout and result.stderr.startswith("lantern:")
    for data, why in [
        (b"ab\x00c", "NUL"), (b"a\xff", "invalid UTF-8 at byte 1"),
        (b"x" * 65536, "line exceeds"), (b"x" * 4194305, "file exceeds"),
    ]:
        a.write_bytes(data)
        assert why in invoke("stats", a, expected=2).stderr
    a.write_text("key\n" * 257)
    result = invoke("concord", "key", a)
    assert len(result.stdout.splitlines()) == 200 and "200 of 257" in result.stderr


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        phrases(Path(folder))
        boundaries(Path(folder))
