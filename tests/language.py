import json
from pathlib import Path
from random import Random
from shutil import which
import subprocess
from tempfile import TemporaryDirectory

from support import ROOT, invoke
from update import pipe


def cases():
    examples = [
        "blue", "blue OR night red", "blue AND red yellow OR red", "NOT (light OR red) AND rail",
        "re* OR prefix:RE", "def:Train OR ref:Train", "scope:trail.Train access:PUBLIC", "text:one-two",
        "project:MixedCase", 'project:"Notes and books"', "project:.", "project:/", "project:a/b",
        "line:003..04", "ext:.MD", "kind:fn", "heading:\"Fixed Signs\" section:LEVEL version:v3.0.4+nr",
        "version:Unreleased", "version:3.0.0-beta.3+build.004", "red NEAR/01 green", "rail BEFORE/64 stop*",
        "角度 NEAR/0 索引", "雪 NEAR/2 light", "Åre* NEAR/0 信号*", "text:\"AND\" (NOT red) OR *",
        "path:\"road (x):east\" NOT ext:txt", 'path:"hall \\"two\\" \\\\x"', '""', "", "()", "* AND",
        "a AND )", "lamp NEAR clock", "lamp BEFORE/-2 exit", "雪 NEAR/000000065 exit",
        "ext:.", "line:0", "line:5..2", "line:1..9..10", "lamp BEFORE/0 def:exit", "prefix:x",
        "red*", "*red", "red**", "x:y", '"abc\\t"', 'x "unclosed', "AND", "NOT NOT",
        "NEAR/0 hi", "lamp NEAR/1 a BEFORE/2 b", "foo..bar*", "version:1.0", "version:01.2.3",
        "version:v3.04.1", "version:2.4.0-01", "version:v0.0.0-alpha+", "version:1.0.1+3+4",
        "(lamp OR blue", "a )", "雪 )", "雪 AND", "雪 AND x:y", "path:NOT", "lamp\x1b",
        'a "\tb"', "lamp BEFORE/1 (rail OR stop)", "lamp BEFORE/", "access:other", "x" * 1025,
        " NOT" * 17 + " y", "x " * 49, "x " * 161, " ".join(f"x{i}" for i in range(33)),
        '"' + "word " * 33 + '"', "OR /quote", "NOT (a ((NOT b OR b AND y) OR NOT c) z)"
    ]
    rng = Random(8801)
    atoms = ["a", "foo*", "path:green", '"a and b"', "line:1..3", "灯", "kind:fn", "a NEAR/2 aa*"]
    for _ in range(93):
        parts = rng.choices(atoms, k=6)
        for t in range(5):
            n = rng.randrange(len(parts) - 1)
            expr = parts[n] + rng.choice([" OR ", " AND ", " ", " OR NOT "]) + parts.pop(n + 1)
            parts[n] = rng.choice([expr, "(" + expr + ")", "NOT (" + expr + ")"])
        examples.append(parts[0])
    return examples


def check(node):
    examples = cases()
    with TemporaryDirectory(dir=ROOT) as folder:
        source = Path(folder) / "empty.txt"
        source.write_text("")
        data = ("\n".join(examples) + "\n").encode()
        raw = pipe("session", "--json", "--explain", source, raw=data, expected=2)
    answers = [json.loads(row) for row in raw.splitlines()]
    script = """
        const query = require("./web/query.js")
        const cases = JSON.parse(require("node:fs").readFileSync(0, "utf8"))
        process.stdout.write(JSON.stringify(cases.map(text => {
            try { return query.parse(text).plan }
            catch (error) { return error.message }
        })))
    """
    peer = subprocess.run([node, "-e", script], input=json.dumps(examples), cwd=ROOT, timeout=10,
                          text=True, capture_output=True, check=True)
    parsed = json.loads(peer.stdout)
    assert len(parsed) == len(examples) == len(answers)
    for query, answer, plan in zip(examples, answers, parsed):
        expected = answer.get("error", answer.get("plan"))
        if len(query.encode()) > 1024:
            assert expected == "query exceeds 1024 bytes"
            expected = invoke("plan", query, expected=2).stderr.strip().removeprefix("lantern: ")
        assert expected == plan, (query, expected, plan)
    print(f"Blood and the browser agreed on {len(parsed)} plans and diagnostics.")


if __name__ == "__main__":
    node = which("node")
    if node:
        check(node)
    else:
        print("Skipping the optional browser language comparison, which needs Node.js.")
