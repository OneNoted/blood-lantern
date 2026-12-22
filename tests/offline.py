from os import environ, geteuid
from pathlib import Path
from shutil import which
import subprocess
from tempfile import TemporaryDirectory

from collection import library
from support import ROOT, lantern


def browse(chromium, root, page, width):
    profile = root / f"profile-{page.stem}-{width}"
    profile.mkdir()
    variables = {**environ, "HOME": str(profile), "XDG_CACHE_HOME": str(profile / "cache"),
                 "XDG_CONFIG_HOME": str(profile / "config")}
    result = subprocess.run(
        [chromium, "--headless", "--disable-gpu", "--disable-background-networking",
         "--disable-extensions", "--disable-component-update", "--disable-sync", "--no-first-run",
         "--no-default-browser-check", "--host-resolver-rules=MAP * ~NOTFOUND",
         f"--user-data-dir={profile}", f"--window-size={width},780", "--dump-dom", page.as_uri()],
        env=variables, cwd=ROOT, timeout=15, capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stderr[-500:]
    assert 'data-verified="yes"' in result.stdout, (result.stderr[-500:], result.stdout[-800:])


def large_groups(chromium, root):
    disk = root / "projects.lnc"
    page = root / "projects.html"
    records = [(f"yard-{i:04d}/demo.md", b"lamp\n" * (9 if i == 0 else 1)) for i in range(530)]
    records.append(("yard/demo.md", b"lamp"))
    disk.write_bytes(library([records[n:n + 80] for n in range(0, len(records), 80)])[0])
    lantern("export", "--collection", disk, page, "--group", "project", "--query", "lamp")
    disk.unlink()
    probe = (ROOT / "tests" / "large_groups.js").read_text()
    page.write_text(page.read_text().replace("</body>", f"<script>{probe}</script></body>"))
    for width in (1200, 390):
        browse(chromium, root, page, width)


def run(chromium, root):
    tree = root / "collection"
    tree.mkdir()
    (tree / "manual.md").write_text("# Junction\n\n## Repairs\nA green lamp\n</script><img src=x>")
    (tree / "route.txt").write_text("".join(f"rail lamp stop {i}\n" for i in range(1, 202)))
    (tree / "doors.blood").write_text("pub fn lamp() { light() }\nfn door() { lamp() }\n")
    disk = root / "library.lnt"
    page = root / "read.html"
    lantern("scan", disk, tree)
    lantern("export", disk, page, "--title", "Morning run", "--query", "def:lamp", "--group", "scope")
    assert '<body data-group="scope">' in page.read_text()
    collection = root / "library.lnc"
    multi = root / "packed.html"
    lantern("collect", collection, tree, "--pack-files", "1")
    lantern("export", "--collection", collection, multi, "--title", "Morning run", "--query", "def:lamp")
    probe = (ROOT / "tests" / "offline.js").read_text()
    collection.unlink()
    disk.unlink()
    for path in tree.iterdir():
        path.unlink()
    for current in [page, multi]:
        current.write_text(current.read_text().replace("</body>", f"<script>{probe}</script></body>"))
        for width in (1200, 390):
            browse(chromium, root, current, width)


if __name__ == "__main__":
    chromium = which("chromium")
    if chromium and geteuid() != 0:
        with TemporaryDirectory(dir=ROOT) as folder:
            run(chromium, Path(folder))
            large_groups(chromium, Path(folder))
        print("Chromium exercised both exports, traces and a 531-project group picker on desktop and phone layouts.")
    else:
        print("Skipping the optional browser run, which needs Chromium and an unprivileged user.")
