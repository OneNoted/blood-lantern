import json
import random
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

lantern = Path(sys.argv[1]).resolve()
rng = random.Random(971)
nouns = "station north south east cabin rain wheel rail railway route brass night key light Öl été 雪".split()
gaps = [". ", " ", "_", "-", "  ", "—", "” “", "\u00a0", "… ", "、"]


def line():
    text = "".join(word + rng.choice(gaps) for word in rng.choices(nouns, k=rng.randrange(1, 10)))
    return rng.choice([text, text.upper(), text.capitalize()])


def term():
    kind = rng.randrange(5)
    if kind == 0:
        return rng.choice(nouns)[:3] + "*"
    if kind == 1:
        return '"' + " ".join(rng.choices(nouns, k=2)) + '"'
    return rng.choice(nouns)


def query(depth):
    if depth == 0 or rng.random() < 0.3:
        word = term()
        return word, word
    here, there = query(depth - 1), query(depth - 1)
    operator = rng.choice(["AND", "OR", "NOT"])
    own = "AND NOT" if operator == "NOT" else operator
    return f"({here[0]} {own} {there[0]})", f"({here[1]} {operator} {there[1]})"


lines = [line() for _ in range(3000)]
table = sqlite3.connect(":memory:")
table.execute("CREATE VIRTUAL TABLE lines USING fts5(body, tokenize='unicode61 remove_diacritics 0')")
table.executemany("INSERT INTO lines VALUES (?)", [(text,) for text in lines])
queries = [query(3) for _ in range(400)]

with tempfile.TemporaryDirectory() as folder:
    Path(folder, "lines.txt").write_text("\n".join(lines))
    subprocess.run([lantern, "build", "lines.lnt", "lines.txt"], cwd=folder, check=True, stdout=subprocess.DEVNULL)
    session = subprocess.run([lantern, "session", "--json", "--limit", "3000", "--index", "lines.lnt"], cwd=folder, check=True,
                             input="".join(own + "\n" for own, _ in queries), capture_output=True, text=True)

for (own, theirs), answer in zip(queries, session.stdout.splitlines(), strict=True):
    found = {hit["line"] for hit in json.loads(answer)["hits"]}
    expected = {row[0] for row in table.execute("SELECT rowid FROM lines WHERE lines MATCH ?", (theirs,))}
    assert found == expected, (own, sorted(found ^ expected)[:5])
print(f"{len(queries)} queries found the same lines as SQLite FTS5")
