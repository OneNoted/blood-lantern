from pathlib import Path
import os
from random import Random
from tempfile import TemporaryDirectory

from collection import library
from support import ROOT, invoke, lantern
from trees import put


def expected(files, size):
    records = sorted(files.items())
    return library([records[i:i + size] for i in range(0, len(records), size)])[0]


def verify(folder, root, previous, prior, current, generation, size):
    output = folder / f"saved-{generation}.lnc"
    clean = folder / f"clean-{generation}.lnc"
    before = previous.read_bytes()
    added = current.keys() - prior.keys()
    removed = prior.keys() - current.keys()
    changed = {p for p in prior.keys() & current.keys() if prior[p] != current[p]}
    reused = len(current) - len(added) - len(changed)
    encoded = sum(len(current[p]) for p in added | changed)
    report = f"added={len(added)} replaced={len(changed)} dropped={len(removed)} reused={reused} encoded={encoded}"
    args = ["collect", output, root, "--reuse", previous, "--pack-files", str(size)]
    plan = lantern(*args, "--dry-run")
    assert not output.exists() and plan.endswith(report), (plan, report)
    assert lantern(*args) == plan.replace("dry-run", "collected")
    lantern("collect", clean, root, "--pack-files", str(size))
    assert output.read_bytes() == clean.read_bytes() == expected(current, size)
    assert previous.read_bytes() == before
    lantern("verify", "--collection", output)
    return output


def generations(folder):
    root, previous = folder / "yard", folder / "empty.lnc"
    root.mkdir()
    lantern("collect", previous, root)
    prior = {}
    files = {f"book-{i % 5}/item-{i:02}.txt": f"word {i}\r\n".encode() for i in range(30)}
    rng = Random(8630)
    for generation in range(8):
        if generation == 2:
            files["book-0/item-00.txt"] = b"east 0\r\n"
            files["book-1/item-01.txt"] = b"word 1\n"
            files["intro.md"] = b"# Stations\n"
            files["empty.txt"] = b""
        if 3 <= generation < 7:
            for path in rng.sample(sorted(files), 4):
                files.pop(path)
            for path in rng.sample(sorted(files), 6):
                files[path] += f"Extra page {generation}\n".encode()
            files[f"new/{generation}.txt"] = "備考".encode()
        if generation == 7:
            files.clear()
        for path in prior.keys() - files.keys():
            (root / path).unlink()
        for path, data in files.items():
            dest = put(root, path, data)
            os.utime(dest, ns=(1000000000, 1000000000))
        previous = verify(folder, root, previous, prior, files, generation, rng.randint(1, 7))
        prior = dict(files)


def errors(folder):
    root = folder / "manual"
    put(root, "first.txt", b"alpha\n")
    tail = put(root, "last.txt", b"omega")
    put(root, "ignored.md", b"# ignored")
    disk, output = root / "index.txt", folder / "next.lnc"
    lantern("collect", disk, root, "--pack-files", "1")
    original = disk.read_bytes()
    os.link(disk, root / "linked.txt")
    args = ["collect", output, root, "--reuse", disk, "--ext", "txt"]
    assert lantern(*args).endswith("added=0 replaced=0 dropped=1 reused=2 encoded=0")
    assert output.read_bytes() == expected({"first.txt": b"alpha\n", "last.txt": b"omega"}, 128)
    invoke("collect", disk, root, "--reuse", disk, expected=2)
    assert disk.read_bytes() == original
    output.unlink()
    tail.write_bytes(b"bad\x00")
    invoke(*args, expected=2)
    assert disk.read_bytes() == original and not output.exists()
    tail.unlink()
    broken = bytearray(original)
    positions = [i for i in range(len(original)) if original.startswith(b"LNT\x01", i)]
    assert len(positions) == 3
    broken[positions[-1] + 8] ^= 1
    disk.write_bytes(broken)
    invoke(*args, expected=2)
    assert not output.exists()


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        generations(Path(folder))
        errors(Path(folder))
    print("Eight incremental generations matched clean, independent bytes across edits, removals, additions and repacking.")
