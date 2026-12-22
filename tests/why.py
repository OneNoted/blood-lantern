from collections import Counter
import json
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory

from changes import save
from concord import books
from ranking import analyze, display, expected, random_query
from support import ROOT, invoke, lantern


def decisions(node, data, facts, steps):
    if isinstance(node, str):
        clause = facts.setdefault(node, len(facts))
        step = dict(op="leaf", clause=clause, value=node in data)
    elif node[0] == "NOT":
        left = decisions(node[1], data, facts, steps)
        step = dict(op="NOT", left=left, value=not steps[left]["value"])
    else:
        left = decisions(node[1], data, facts, steps)
        right = decisions(node[2], data, facts, steps)
        result = all if node[0] == "AND" else any
        step = dict(op=node[0], left=left, right=right,
                    value=result(steps[i]["value"] for i in (left, right)))
    steps.append(step)
    return len(steps) - 1


def compare(folder):
    paths, _ = books(folder)
    corpus = analyze(paths)
    inputs = {path.name: path.read_bytes() for path in paths}
    flat = folder / "flat"
    packed = folder / "packed"
    save(inputs, flat, 0)
    save(inputs, packed, 1)
    rng = Random(53)
    probes = [
        (("AND", "key", ("NOT", "rail")), 0),
        (("OR", ("AND", "key", "absent"), "key key"), 0),
        (("NOT", ("OR", ("NOT", "night rail"), "rail")), 1),
        (("OR", "key", ("AND", "night", "key")), 0),
        (("AND", "absent", "key"), 0),
        (("AND", "ext:TXT", ("NOT", "path:manual-1")), len(corpus[0]) // 2),
    ]
    probes.extend((random_query(rng, 4), rng.randrange(len(corpus[0]))) for _ in range(32))
    seen = Counter()
    for node, row in probes:
        path, number, text, length, data = corpus[0][row]
        facts, steps = {}, []
        root = decisions(node, data, facts, steps)
        wanted = expected(node, corpus)
        chosen = next((h for h in wanted if h[:2] == (path, number)), None)
        assert bool(chosen) == steps[root]["value"]
        proof = chosen[-1] if chosen else {}
        args = [display(node), Path(path).name, str(number)]
        response = json.loads(lantern("why", "--index", flat, "--json", *args))
        assert response == json.loads(lantern("why", "--collection", packed, "--json", *args))
        assert response["status"] == ("matched" if chosen else "excluded"), (response, args)
        seen[response["status"]] += 1
        assert response["total"] == len(wanted)
        assert (response["tokens"], response["lines"]) == (corpus[2], len(corpus[0]))
        assert response["steps"] == steps and len(response["clauses"]) == len(facts)
        for word, idx in facts.items():
            value = response["clauses"][idx]
            assert value["present"] == (word in data)
            assert value["points"] == (proof[word][-1] if word in proof else 0)
            if word == "*" or ":" in word:
                assert "tf" not in value and "df" not in value
                continue
            assert value["tf"] == len(data.get(word, []))
            assert value["df"] == corpus[1][word]
            if word in data:
                assert (value["start"], value["end"]) == data[word][0]
        source = response["source"]
        assert source["score"] == (chosen[4] if chosen else 0)
        assert source["line"] == number and source["snippet"] == text and source["length"] == length
        assert {v["value"] for v in source["proof"]} == set(proof)
    assert min(seen["matched"], seen["excluded"]) > 5
    print(f"{len(probes)} line decisions over two storage layouts agreed with exhaustive Boolean steps and BM25.")


def edges(folder):
    text = "你 café lamp\r\n\r\n...\nrail\n"
    live = folder / "direct"
    live.write_text(text)
    answer = json.loads(lantern("why", "--json", "你 OR lamp", live, "1"))
    assert [clause["at"] for clause in answer["clauses"]] == [1, 8]
    assert answer["clauses"][1]["start"] == len("你 café ".encode())
    for line in (2, 3):
        value = json.loads(lantern("why", "--json", "NOT lamp", live, str(line)))
        assert value["status"] == "unindexed" and value["clauses"] == value["steps"] == []
    path = folder / "book"
    sources = {"a/file.md": b"# v1.2.3\n\n## Repairs\nsignal box lamp\n",
               "b/depot.blood": b"pub fn turn() -> bool { true }\nfn run() { turn() }\n",
               "c/last": b"west"}
    blob = save(sources, path, 1)
    for query, file, line in [
        ("access:public def:turn", "b/depot.blood", 1),
        ("scope:run ref:turn", "b/depot.blood", 2),
        ("section:Repairs version:1.2.3 sig* NEAR/1 lamp", "a/file.md", 4),
    ]:
        detail = json.loads(lantern("why", "--json", "--collection", path, query, file, str(line)))
        found = json.loads(lantern("search", "--json", "--explain", "--collection", path, query))
        assert detail["source"] == found["hits"][0]
    for args in [("*", "a/file.md", "5"), ("(", "a/file.md", "1"), ("*", "missing", "1")]:
        assert not invoke("why", "--collection", path, *args, expected=2).stdout
    path.write_bytes(blob.replace(b"west", b"east"))
    assert not invoke("why", "--collection", path, "lamp", "a/file.md", "4", expected=2).stdout
    words = {f"x-{i}": f"word{i}".encode() for i in range(129)}
    save(words, path, 9)
    failure = invoke("why", "--collection", path, "wo*", "x-0", "1", expected=2)
    assert "over 128 words" in failure.stderr and not failure.stdout


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        compare(Path(folder))
        edges(Path(folder))
    print("Physical gaps, UTF-8 argument offsets, scope evidence, global prefix limits and late damage passed.")
