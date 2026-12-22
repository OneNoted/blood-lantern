from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory
import json

from collection import library
from support import ROOT, invoke, lantern
from trees import encoded


def shelf():
    papers = {
        "a/line.blood": b"namespace rail\npub fn west() -> bool { true }\nfn call() { west() }\n",
        "b/line.blood": b"namespace rail\npub fn north() -> bool { west() }\n",
        "c/notes.md": b"# v1.2.3\n\n## Repairs\n\nNorth lamp\n\n~~~\nline lamp\n~~~\n",
        "d/empty.md": b"",
        "e/line.txt": "K K signal 雪 \n\n雪 lamp\n".encode(),
    }
    rng = Random(501)
    for i in range(13):
        terms = ["lamp", "box", "line", "west", "express", "rail", "north", "signal", "sign"]
        if i % 3:
            terms += ["sign", "sign", "lamp"]
        lines = [" ".join(rng.choices(terms, k=rng.randrange(1, 13))) for _ in range(7)]
        papers[f"z/notes-{i:02}.txt"] = ("\r\n".join([*lines, "", "same sentence"])).encode()
    return papers


def compare(folder):
    papers = shelf()
    path = folder / "test.lnc"
    index = folder / "flat.lnt"
    index.write_bytes(encoded(papers))
    files = sorted(papers.items())
    queries = [
        "*", "lamp", "version:1.2.3", "NOT lamp", "lamp OR north OR west", "kind:code",
        'sig* BEFORE/3 "lamp box" OR box NEAR/0 rail', "line:2..4", "def:west OR ref:west",
        "same", "path:notes-11", '"same sentence"', "(west AND rail) OR (lamp AND north)",
        "NOT (NOT west AND NOT rail)", "K OR 雪", "ext:blood access:public", "unseen",
    ]
    grouped = {n: library([files[i:i + n] for i in range(0, len(files), n)])[0] for n in (1, 4, len(files))}
    for i, query in enumerate(queries):
        flags = ["--spans", "--explain", "--context", "2", "--limit", str([1, 10, 100][i % 3])]
        if i % 4:
            flags.append("--json")
        n = lantern("count", "--index", index, query)
        code = 0 if int(n) else 1
        expected = lantern("search", *flags, "--index", index, query, expected=code)
        for raw in grouped.values():
            path.write_bytes(raw)
            got = lantern("search", *flags, "--collection", path, query, expected=code)
            assert got == expected, (query, got[:300], expected[:300])
        assert lantern("count", "--collection", path, query) == n
    damaged = bytearray(grouped[4])
    damaged[50] ^= 1
    path.write_bytes(damaged)
    result = invoke("search", "--collection", path, "same", expected=2)
    assert not result.stdout and "checksum" in result.stderr
    invoke("search", "--collection", path, "same", index, expected=2)
    path.write_bytes(library([])[0])
    assert json.loads(lantern("search", "--collection", path, "--json", "*", expected=1)) == {"total": 0, "hits": []}
    assert lantern("count", "--collection", path, "NOT west") == "0"


def global_limits(folder):
    path = folder / "terms.lnc"
    words = [f"word{i} echo" for i in range(129)]
    groups = [[("a", "\n".join(words[:80]).encode())], [("b", "\n".join(words[48:-1]).encode())]]
    path.write_bytes(library(groups)[0])
    assert lantern("count", "--collection", path, "wo* NEAR/0 echo") == "160"
    groups.append([("c", words[-1].encode())])
    path.write_bytes(library(groups)[0])
    for query in ["wo*", "echo NEAR/0 wo*", "NOT wo*", "wo* BEFORE/2 echo"]:
        result = invoke("search", "--collection", path, query, expected=2)
        assert not result.stdout and "over 128 words" in result.stderr, result


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        compare(Path(folder))
        global_limits(Path(folder))
    print("51 repartitioned searches matched flat archives including text, JSON, scores, spans and context.")
