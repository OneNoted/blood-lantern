import json
from pathlib import Path
from random import Random
import sqlite3
from tempfile import TemporaryDirectory

from support import ROOT, invoke, lantern


def lexicon(path):
    rng = Random(4004)
    words = "train train TRAIN travel tram tram trace track tracking tree tripod brass bay blue bell".split()
    words.extend(["årstid", "ÅRE", "År", "åre", "角度", "角度表", "駅前"])
    entries = [" ".join(rng.choices(words, k=rng.randrange(1, 10))) for _ in range(71)]
    path.write_text("\n".join(entries))
    db = sqlite3.connect(":memory:")
    db.execute("CREATE VIRTUAL TABLE lines USING fts5(text, tokenize='unicode61 remove_diacritics 0')")
    db.execute("CREATE VIRTUAL TABLE words USING fts5vocab(lines, 'row')")
    db.executemany("INSERT INTO lines VALUES (?)", [(line,) for line in entries])
    return entries, db


def check(args, entries, db):
    for prefix in ("*", "t", "TR", "TrA", "tram", "tri", "trains", "åR", "角度", "駅前", "be"):
        key = "" if prefix == "*" else prefix.lower()
        ranked = db.execute("SELECT term, doc, cnt FROM words WHERE substr(term, 1, ?) = ? "
                            "ORDER BY doc DESC, cnt DESC, term ASC", (len(key), key)).fetchall()
        before, after = args
        result = json.loads(lantern("suggest", "--json", "--limit", "3", *before, prefix, *after,
                                    expected=0 if ranked else 1))
        assert result["total"] == len(ranked)
        assert [(h["word"], h["lines"], h["uses"]) for h in result["suggestions"]] == ranked[:3]
        if len(key) < 2:
            continue
        rows = [r[0] for r in db.execute("SELECT rowid FROM lines WHERE lines MATCH ?", (key + "*",))]
        result = json.loads(lantern("search", "--json", "--explain", "--limit", "100", *before,
                                    f"{prefix}* OR prefix:{prefix}", *after, expected=0 if rows else 1))
        assert result["total"] == len(rows) and sorted(hit["line"] for hit in result["hits"]) == rows
        for hit in result["hits"]:
            line = entries[hit["line"] - 1]
            offsets = []
            at = 0
            for word in line.split():
                end = at + len(word.encode())
                if word.lower().startswith(key):
                    offsets.append((at, end))
                at = end + 1
            assert offsets[0] == (hit["start"], hit["end"])
            proof, = hit["proof"]
            assert proof["df"] == len(rows) and proof["tf"] == len(offsets) and proof["value"] == key


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        source = Path(folder) / "timetable.txt"
        entries, db = lexicon(source)
        check(([], [source]), entries, db)
        disk = source.with_suffix(".lnt")
        lantern("build", disk, source)
        source.unlink()
        check((["--index", disk], []), entries, db)
        db.close()
        source.write_text(" ".join(f"wide{i}" for i in range(129)))
        error = invoke("search", "wide*", source, expected=2)
        assert "128 words" in error.stderr
        assert lantern("count", "wide12*", source) == "1"
    print("Both direct and archived prefixes, byte offsets and vocabulary statistics agreed with FTS5.")
