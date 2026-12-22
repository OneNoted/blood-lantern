from pathlib import Path
import json
import os
from tempfile import TemporaryDirectory

from archive import envelope, segment
from support import ROOT, invoke, lantern


def paths(index):
    return [row["path"] for row in json.loads(lantern("sources", index, "--json"))]


def encoded(records):
    return envelope([segment(name, records[name]) for name in sorted(records)])


def put(root, label, content):
    path = root / label
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return path


def lifecycle(folder):
    root = folder / "yard"
    index = root / "notes.txt"
    files = {
        "A.md": b"signal box\n",
        "a/file.txt": b"switch\n",
        "a.blood": b"namespace yard\npub fn lever() -> bool { true }\n",
        "a-b.MD": b"last stop\n",
        "station/雪.txt": "lamp 42\n".encode(),
    }
    for label in reversed(files):
        put(root, label, files[label])
    for skip in [".git", "build", "target", "node_modules", ".drafts", "dist"]:
        put(root, f"{skip}/bad.txt", b"do not index\x00")
    put(root, "bad.png", b"\x00")
    put(root, ".secret.txt", b"private")
    (root / "shortcut.txt").symlink_to(root / "A.md")
    (root / "loop").symlink_to(root, target_is_directory=True)
    os.mkfifo(root / "events.txt")
    assert "dry-run files=5" in lantern("scan", index, root, "--dry-run")
    assert not index.exists()
    assert "scanned files=5" in lantern("scan", index, root)
    assert paths(index) == sorted(files)
    assert index.read_bytes() == encoded(files)
    assert lantern("count", "--index", index, "path:station lamp") == "1"
    before = index.stat()
    os.link(index, root / "alias.txt")
    assert "unchanged" in lantern("sync", index, root)
    assert index.stat().st_ino == before.st_ino
    (root / "alias.txt").unlink()
    (root / "a/file.txt").unlink()
    files["A.md"] = b"revised signal\n"
    files["Z.md"] = b"new signal\n"
    put(root, "A.md", files["A.md"])
    put(root, "Z.md", files["Z.md"])
    old = index.read_bytes()
    dry = lantern("sync", index, root, "--dry-run", "--prune")
    assert "added=1 replaced=1 dropped=1 reused=3" in dry
    assert index.read_bytes() == old
    assert "dropped=0 reused=4" in lantern("sync", index, root)
    assert index.read_bytes() == encoded(files)
    assert "dropped=1 reused=5" in lantern("sync", index, root, "--prune")
    del files["a/file.txt"]
    assert index.read_bytes() == encoded(files)
    assert "unchanged" in lantern("sync", index, root, "--ext", "md")
    assert "dropped=2" in lantern("sync", index, root, "--ext", ".md", "--prune")
    expected = {p: text for p, text in files.items() if p.endswith((".md", ".MD"))}
    assert index.read_bytes() == encoded(expected)
    copy = folder / "copy"
    for label, content in expected.items():
        put(copy, label, content)
    mirror = folder / "mirror.lnt"
    lantern("scan", mirror, copy)
    assert index.read_bytes() == mirror.read_bytes()
    assert "unchanged" in lantern("sync", index, copy, "--prune")


def boundaries(folder):
    root = folder / "bad"
    disk = folder / "bad.lnt"
    put(root, "manual.md", b"valid\n")
    lantern("scan", disk, root)
    original = disk.read_bytes()
    put(root, "broken.txt", b"\xff")
    invoke("sync", disk, root, "--prune", expected=2)
    assert disk.read_bytes() == original
    (root / "broken.txt").unlink()
    invalid = os.fsencode(root) + b"/bad\xff.txt"
    with open(invalid, "wb") as file:
        file.write(b"title\n")
    result = invoke("sync", disk, root, expected=2)
    assert "invalid UTF-8 name" in result.stderr and disk.read_bytes() == original
    os.unlink(invalid)
    alias = folder / "alias"
    alias.symlink_to(root, target_is_directory=True)
    for location in [alias, str(alias) + "/", folder / "missing", root / "manual.md"]:
        invoke("sync", disk, location, "--prune", expected=2)
        assert disk.read_bytes() == original
    parent = root.joinpath(*(["sub"] * 25))
    parent.mkdir(parents=True)
    assert "depth exceeds" in invoke("sync", disk, root, expected=2).stderr
    assert disk.read_bytes() == original


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        lifecycle(Path(folder))
        boundaries(Path(folder))
    print("Portable directory scans, pruning, dry runs, skipped paths and invalid trees passed.")
