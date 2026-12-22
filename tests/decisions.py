import json
from pathlib import Path
from shutil import which
import subprocess
from tempfile import TemporaryDirectory

from collection import library
from pack_search import shelf
from support import ROOT, lantern
from trees import encoded


def compare(folder):
    papers = shelf()
    papers["a/extra.txt"] = ("::\n\n" + "雪 " * 60 + " lamp\n" + "." * 200).encode()
    records = sorted(papers.items())
    packed = folder / "test.lnc"
    flat = folder / "test.lnt"
    packed.write_bytes(library([records[n:n + 2] for n in range(0, len(records), 2)])[0])
    flat.write_bytes(encoded(papers))
    page = folder / "book.html"
    small = folder / "snapshot.html"
    lantern("export", "--collection", packed, page)
    lantern("export", flat, small)
    tests = []
    for query in ["*", "(lamp AND missing) OR west", "NOT (NOT lamp OR west)", "NOT lamp",
                  "lamp OR lamp", "lamp NEAR/3 line", "ext:md section:Repairs kind:code",
                  "def:west OR scope:call", "access:public NOT ref:west", "project:b OR (project:c sig*)",
                  "NOT line:3..7", "雪 BEFORE/1 lamp", "雪 OR lamp", "version:1.2.3 lamp"]:
        for path, number in [("a/line.blood", 2), ("c/notes.md", 7), ("a/extra.txt", 3)]:
            tests.append((query, path, number))
    for line in (1, 2, 4):
        tests.append(("NOT lamp", "a/extra.txt", line))
    tests.append(("line:2 OR lamp", "e/line.txt", 2))
    expected = [json.loads(lantern("why", "--index", flat, "--json", q, path, str(n))) for q, path, n in tests]
    result = subprocess.run(["node", "tests/decisions.cjs", page, small], cwd=ROOT, timeout=15,
                            input=json.dumps(tests), text=True, capture_output=True)
    assert result.returncode == 0, result.stderr[-900:]
    got = json.loads(result.stdout)
    assert len(got) == len(tests)
    for probe, actual, wanted in zip(tests, got, expected):
        assert actual == wanted, (probe, actual, wanted)
    print(f"{len(tests)} offline line traces matched Blood on both HTML formats, including blank lines and nested logic.")


if __name__ == "__main__":
    if which("node"):
        with TemporaryDirectory(dir=ROOT) as folder:
            compare(Path(folder))
    else:
        print("Skipping optional line trace comparison because Node.js is unavailable.")
