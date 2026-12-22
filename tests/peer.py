import json
from pathlib import Path
from random import Random
from shutil import which
import subprocess
from tempfile import TemporaryDirectory

from language import cases
from support import ROOT, lantern
from update import pipe


def mixed(folder):
    rng = Random(5555)
    books = folder / "origin"
    books.mkdir()
    module = (
        "namespace rail.west\n\npub struct Train { light: bool }\nimpl Train {\n"
        "    pub fn lamps(self: Train) -> bool needs { Reader } fails { Broken } {\n"
        "        if self.light { return switch_on(self.light) }\n        false\n    }\n}\n"
        "fn switch_on(x: bool) -> bool { x }\n"
        'test "lamp on" { assert switch_on(true) }\n'
    )
    (books / "rail.blood").write_text(module)
    (books / "guide.md").write_text(
        "# Manual\n## [Unreleased]\n### Added\nLamp above the track\n"
        "## v1.2.3-beta+3\n### Fixed\nTrack lamp replaced.\n~~~\nfn switch_on() {}\n~~~\n"
    )
    text = ["red red red", "lamp near rail", "lamp light rail", "snow 雪 red <script> blue",
            "信号 角度 角度", "green red 雪", "railway railroad rail", "Siding", "lamp rail lamp rail"]
    for _ in range(50):
        text.append(rng.choice([" ", " - ", ".", "_"]).join(
            rng.choices("lamp rail rails light lit red station blue green Åre K k 雪 stop".split(), k=rng.randrange(1, 21))))
    text.append("雪" * 60 + " lamp " + "鳥" * 80 + " rail rail")
    text.append(" ".join(f"wide{i}" for i in range(130)))
    (books / 'yard "snow".TXT').write_bytes("\r\n".join(text).encode())
    (books / "empty").write_text("")
    disk = folder / "mixed.lnt"
    page = folder / "offline.html"
    lantern("scan", disk, books)
    lantern("export", disk, page)
    for path in books.iterdir():
        path.unlink()
    return disk, page


def examples():
    more = ["ref:switch_on OR def:switch_on", "symbol:light", "kind:fn ref:light", "scope:Train light",
            "access:private", "kind:prose", "kind:release", "kind:code", "kind:heading", "heading:fixed",
            "section:manual", "version:v1.2.3-beta+3", "version:Unreleased", "kind:fn AND NOT ref:Train",
            "scope:rail.west.Train.lamps", "NOT kind:fn", "def:\"lamp on\"", "version:9.9.9",
            "lamp NEAR/0 rail", "rail BEFORE/3 la*", "ra* NEAR/4 ra*", "line:2..40", "NOT NOT lamp",
            'path:"yard \\"snow\\"" li*', "lamp AND (blue OR rail) NOT green", "(red AND absent) OR light",
            "ra* OR rail OR red OR lamp", "snow OR title", "K OR k OR red", "雪 OR lamp OR Åre",
            "wide*", "ra* NEAR/1 wide*", " ".join(["NOT absent"] * 9),
            " OR ".join([f"none{i}" for i in range(31)] + ["lamp"])]
    return [s for s in cases() if len(s.encode()) <= 1024] + more


def compare(node, root):
    disk, page = mixed(root)
    queries = examples()
    data = ("\n".join(queries) + "\n").encode()
    limit = 7
    baseline = pipe("session", "--json", "--explain", "--spans", "--limit", str(limit),
                    "--index", disk, raw=data, expected=2)
    disk.unlink()
    replies = [json.loads(row) for row in baseline.splitlines()]
    result = subprocess.run([node, "tests/peer.cjs", page], cwd=ROOT, timeout=15, text=True, capture_output=True,
                            input=json.dumps({"queries": queries, "limit": limit}), check=True)
    parsed = json.loads(result.stdout)
    assert len(queries) == len(replies) == len(parsed)
    for query, wanted, actual in zip(queries, replies, parsed):
        if wanted == actual:
            continue
        if wanted.get("total") == actual.get("total") and "hits" in wanted:
            for a, b in zip(wanted["hits"], actual["hits"]):
                assert a == b, (query, a, b)
        raise AssertionError((query, str(wanted)[:300], str(actual)[:300]))
    print(f"Browser and Blood agreed exactly on {len(queries)} ranked responses, explanations, spans and errors.")


if __name__ == "__main__":
    node = which("node")
    if node:
        with TemporaryDirectory(dir=ROOT) as folder:
            compare(node, Path(folder))
    else:
        print("Skipping the optional browser result comparison, which needs Node.js.")
