from collections import Counter
import json
from math import log2
from pathlib import Path
from random import Random
import re
from tempfile import TemporaryDirectory

from concord import books, rows
from support import ROOT, invoke, lantern


def display(node):
    if isinstance(node, str):
        return f'"{node}"' if " " in node else node
    if node[0] == "NOT":
        return f"NOT ({display(node[1])})"
    return f"({display(node[1])} {node[0]} {display(node[2])})"


def random_query(rng, level):
    atoms = ["north", "night", "rail", "open", "key", "absent", "key key",
             "night rail", "*", "ext:TXT", "path:manual-1", "line:4..20"]
    if not level or rng.random() < 0.27:
        return rng.choice(atoms)
    op = rng.choice(["AND", "NOT", "OR"])
    left = random_query(rng, level - 1)
    return (op, left) if op == "NOT" else (op, left, random_query(rng, level - 1))


def membership(node, terms, negative=False):
    if isinstance(node, str):
        found = node in terms
        proof = {node} if found and not negative and node != "*" and ":" not in node else set()
        return found != negative, proof
    if node[0] == "NOT":
        return membership(node[1], terms, not negative)
    a, left = membership(node[1], terms, negative)
    b, right = membership(node[2], terms, negative)
    accept = all if (node[0] == "AND") != negative else any
    if not accept((a, b)):
        return False, set()
    return True, left | right


def analyze(inputs):
    result = []
    frequency = Counter()
    count = 0
    for path, number, text, tokens in rows(inputs):
        if not tokens:
            continue
        data = {"*": [], "ext:TXT": []}
        if path.name.startswith("manual-1"):
            data["path:manual-1"] = []
        if 4 <= number <= 20:
            data["line:4..20"] = []
        for width in (1, 2):
            for i in range(len(tokens) - width + 1):
                key = " ".join(t.group().lower() for t in tokens[i:i + width])
                span = (tokens[i].start(), tokens[i + width - 1].end())
                data.setdefault(key, []).append(span)
        frequency.update(data.keys())
        count += len(tokens)
        result.append((str(path), number, text, len(tokens), data))
    return result, frequency, count


def contribution(tf, df, width, length, n, tokens):
    rarity = max(1, int(1024 * log2(1 + (n - df + 0.5) / (df + 0.5))))
    boost = min(7, 3 + width)
    saturation = tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * length * n / tokens))
    return rarity, boost, max(1, int(saturation * rarity * boost / 4 + 0.500000001))


def expected(node, analyzed):
    corpus, frequencies, total = analyzed
    hits = []
    for path, number, text, length, data in corpus:
        found, positive = membership(node, data)
        if not found:
            continue
        proof = {}
        score = 0
        spans = []
        for key in positive:
            tf, df = len(data[key]), frequencies[key]
            idf, boost, points = contribution(tf, df, len(key.split()), length, len(corpus), total)
            proof[key] = (tf, df, idf, boost, points)
            score += points
            spans.append((-points, *data[key][0]))
        _, start, end = min(spans, default=(0, 0, 0))
        hits.append((path, number, text, length, score, start, end, proof))
    return sorted(hits, key=lambda hit: -hit[4])


def compare(folder):
    paths, _ = books(folder)
    corpus = analyze(paths)
    rng = Random(1978)
    queries = ["*", "absent", "key key", ("OR", "key key", "night rail"),
               ("NOT", ("NOT", "rail")), ("OR", "rail", "rail"),
               ("AND", ("OR", "night", "open"), ("NOT", "line:4..20"))]
    queries.extend(random_query(rng, 4) for _ in range(36))
    for node in queries:
        query = display(node)
        wanted = expected(node, corpus)
        limit = rng.choice([1, 5, 10, 100])
        code = 0 if wanted else 1
        raw = lantern("search", "--json", "--explain", "--limit", str(limit), query, *paths, expected=code)
        got = json.loads(raw)
        assert got["lines"] == len(corpus[0]) and got["tokens"] == corpus[2]
        assert got["total"] == len(wanted), (query, got["total"], len(wanted))
        assert len(got["hits"]) == min(len(wanted), limit)
        for actual, item in zip(got["hits"], wanted):
            proof = {v["value"]: tuple(v[k] for k in ("tf", "df", "idf", "boost", "points"))
                     for v in actual["proof"]}
            fields = ("path", "line", "snippet", "length", "score", "start", "end")
            assert (*[actual[k] for k in fields], proof) == item, (query, item, actual)
            assert actual["offset"] == 0 and actual["bytes"] == len(item[2])
    print(f"{len(queries)} Boolean queries matched exhaustive membership, score and proof calculations.")


def escapes(folder):
    file = folder / 'say "hi".txt'
    texts = ['\x1b\t"<script> & text </script>"', "雪 " * 120 + "text", "é " * 91 + "text " + "鳥" * 100]
    file.write_text("\n".join(texts))
    out = lantern("search", "--json", "text", file)
    assert "<script>" not in out
    report = json.loads(out)
    assert report["total"] == 3
    for hit in report["hits"]:
        line = texts[hit["line"] - 1].encode()
        assert hit["path"] == str(file)
        assert line[hit["start"]:hit["end"]] == b"text"
        snippet = hit["snippet"].encode()
        assert len(snippet) <= 144 and b"text" in snippet
        assert line[hit["offset"]:hit["offset"] + len(snippet)] == snippet
    for bad in ["term OR", "ext:", "NOT ()", "word AND )", 'a "b']:
        result = invoke("search", "--json", bad, file, expected=2)
        assert not result.stdout and re.search(r"query byte [0-9]+:", result.stderr)


def large(folder):
    file = folder / "timetable.txt"
    file.write_text("".join(f"route {n} via signal box {n % 11}\n" for n in range(3000)))
    out = json.loads(lantern("search", "--json", "--limit", "3", '"signal box" AND NOT 7', file))
    assert out["total"] == sum(n != 7 and n % 11 != 7 for n in range(3000))
    assert [h["line"] for h in out["hits"]] == [1, 2, 3]
    assert lantern("count", 'route "via signal" line:900..1200', file) == "301"


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        compare(Path(folder))
        escapes(Path(folder))
        large(Path(folder))
    print("JSON, UTF-8 snippets, malformed queries and a 3000-line timetable passed.")
