from os import geteuid
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory
from time import perf_counter

from book import read_book
from offline import browse
from scale import FILES, LINES, QUERY, check_hits, create_timetables, run
from support import ROOT


def exercise(folder):
    root, archive, page = folder / "tree", folder / "archive.lnc", folder / "trains.html"
    count, _, winners = create_timetables(root)
    print(run("collect", archive, root), flush=True)
    print(run("export", "--collection", archive, page, "--query", QUERY, "--title", "Stations"), flush=True)
    archive.unlink()
    for path in root.rglob("*.txt"):
        path.unlink()
    queries = [QUERY, '"train 1999"', "path:line-19 amber", "*"]
    found = read_book(page, queries, limit=len(winners), large=True)
    check_hits(found["replies"][0], count, winners)
    assert [r["total"] for r in found["replies"]] == [count, LINES, 100 * LINES // 5, FILES * LINES]
    assert found["replies"][1]["hits"][0]["path"] == "line-19/station-1999.txt"
    stats = found["stats"]
    print(f"Node decoded the book in {stats['loadMs']:.0f} ms. Peak process RSS {stats['peakKiB'] / 1024:.1f} MiB.")
    for query, elapsed in zip(queries, stats["queryMs"]):
        print(f"{elapsed:8.1f} ms  {query}")
    chromium = which("chromium")
    if chromium and geteuid() != 0:
        probe = (ROOT / "tests" / "reader_scale.js").read_text()
        page.write_text(page.read_text().replace("</body>", f"<script>{probe}</script></body>"))
        start = perf_counter()
        browse(chromium, folder, page, 1200)
        print(f"Chromium opened, queried and checked the exported page in {perf_counter() - start:.2f} s.")


if __name__ == "__main__":
    if not which("node"):
        raise SystemExit("Install Node.js for the reader benchmark.")
    with TemporaryDirectory(dir=ROOT) as folder:
        exercise(Path(folder))
