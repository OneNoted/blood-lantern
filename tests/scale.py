from math import floor, log2
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
import json
import resource
import subprocess
import sys

from support import BINARY, ROOT

FILES = 2000
LINES = 100
QUERY = "signal NEAR/1 amber"


def create_timetables(root):
    count = 0
    size = 0
    winners = []
    for i in range(FILES):
        schedule = []
        label = f"line-{i // 100:02d}/station-{i:04d}.txt"
        for j in range(LINES):
            lamp = "amber" if (j + i) % 5 == 0 else "bright"
            line = f"train {i} signal {j} {lamp}\n"
            schedule.append(line)
            if lamp == "amber":
                count += 1
                if len(winners) < 25:
                    winners.append((label, j + 1, line.rstrip()))
        path = root / label
        path.parent.mkdir(parents=True, exist_ok=True)
        data = "".join(schedule).encode()
        path.write_bytes(data)
        size += len(data)
    return count, size, winners


def run(*args):
    start = perf_counter()
    result = subprocess.run([BINARY, "run", "--", *args], cwd=ROOT, timeout=180, capture_output=True, text=True)
    elapsed = perf_counter() - start
    assert result.returncode == 0, (args, result.stderr[:512])
    print(f"{args[0]:<10} {elapsed:7.3f} s", flush=True)
    return result.stdout.strip()


def check_hits(found, expected, winners):
    total = FILES * LINES
    assert found["total"] == expected
    assert found["lines"] == total and found["tokens"] == total * 5
    assert len(found["hits"]) == len(winners)
    idf = floor(1024 * log2((2 * total + 2) / (2 * expected + 1)))
    score = (idf * 5 + 2) // 4
    for hit, (path, number, line) in zip(found["hits"], winners):
        assert (hit["path"], hit["line"], hit["snippet"]) == (path, number, line)
        assert hit["score"] == score and hit["spans"] == [[line.index("signal"), len(line)]]
        proof, = hit["proof"]
        assert proof["df"] == expected and proof["idf"] == idf and proof["tf"] == 1


def exercise(folder):
    root, archive = folder / "timetable", folder / "timetable.lnc"
    count, source_bytes, winners = create_timetables(root)
    print(f"{FILES} files, {FILES * LINES} lines, {source_bytes} source bytes", flush=True)
    print(run("collect", archive, root), flush=True)
    parts = json.loads(run("packs", archive, "--json"))
    assert sum(p["files"] for p in parts) == FILES
    assert sum(p["lines"] for p in parts) == FILES * LINES
    assert sum(p["bytes"] for p in parts) == source_bytes
    assert len(parts) > 1 and max(p["tokens"] for p in parts) <= 65536
    target = "line-19/station-1999.txt"
    updated = folder / "updated.lnc"
    changed = (root / target).read_text().replace("train", "coach")
    (root / target).write_text(changed)
    summary = run("collect", updated, root, "--reuse", archive)
    print(summary, flush=True)
    assert summary.endswith(f"added=0 replaced=1 dropped=0 reused={FILES - 1} encoded={len(changed.encode())}")
    assert run("show", "--collection", updated, target) == changed.strip()
    found = json.loads(run("search", "--collection", updated, "--json", "--explain",
                           "--spans", "--limit", str(len(winners)), QUERY))
    check_hits(found, count, winners)
    print(f"{count} matching rows, all {len(winners)} top results and global scores checked.")
    peak = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
    if sys.platform in ("linux", "darwin"):
        unit = 1024 if sys.platform == "linux" else 1024 * 1024
        print(f"Peak child resident set {peak / unit:.1f} MiB across commands.")


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        exercise(Path(folder))
