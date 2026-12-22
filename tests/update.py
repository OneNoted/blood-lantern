from pathlib import Path
from select import select
import fcntl
import json
import os
import subprocess
from tempfile import TemporaryDirectory

from archive import archive, envelope, segment
from support import BINARY, ROOT, invoke, lantern


def pipe(*args, raw, expected=0):
    result = subprocess.run([BINARY, "run", "--", *args], input=raw,
                            cwd=ROOT, timeout=10, capture_output=True)
    assert result.returncode == expected, (args, result.stderr)
    return result.stdout


def edit(folder):
    west = folder / "west.txt"
    east = folder / "east.txt"
    more = folder / "more.txt"
    west.write_bytes(b"green west\r\nblue\n")
    east.write_bytes(b"red east\nblue")
    more.write_bytes(b"new north\nin town")
    disk = folder / "notes.lnt"
    lantern("build", disk, west, east)
    original = disk.read_bytes()
    first_stat = disk.stat()
    assert "reused=2 encoded=0" in lantern("update", disk, west, east)
    assert disk.stat().st_ino == first_stat.st_ino and disk.stat().st_mtime_ns == first_stat.st_mtime_ns
    expected_west = segment(west, west.read_bytes())
    west.unlink()
    assert pipe("show", disk, west, raw=b"") == b"green west\r\nblue\n"
    east.write_bytes(b"tan east\nblue")
    actions = ["update", disk, more, east]
    dry = lantern(*actions, "--dry-run")
    assert dry.startswith("dry-run added=1 replaced=1 dropped=0 reused=1 encoded=30")
    assert original == disk.read_bytes()
    assert lantern(*actions).startswith("updated added=1 replaced=1 dropped=0 reused=1 encoded=30")
    assert disk.read_bytes() == envelope([expected_west, segment(east, east.read_bytes()), segment(more, more.read_bytes())])
    stored = json.loads(lantern("sources", disk, "--json"))
    assert [row["path"] for row in stored] == list(map(str, (west, east, more)))
    assert stored[1]["lines"] == 2 and stored[1]["bytes"] == len(east.read_bytes())
    assert lantern("count", "--index", disk, "red OR green") == "1"
    assert lantern("count", "--index", disk, "tan OR north") == "2"
    assert "dropped=1 reused=2" in lantern("update", disk, "--drop", west)
    assert disk.read_bytes() == archive([east, more])
    lantern("verify", disk)
    return disk, east, more


def failures(disk, east, more):
    original = disk.read_bytes()
    east.write_text("an unpublished change")
    broken = disk.with_suffix(".bad")
    broken.write_bytes(b"invalid \xff")
    for args in [
        (east, broken), (east, east), ("--drop", "absent"), ("--drop", more, more),
        ("--drop", east, "--drop", more, disk.parent / "missing-file"), (disk,),
    ]:
        invoke("update", disk, *args, expected=2)
        assert original == disk.read_bytes()
    for data in [b"bad\0", b"no \xfe", b"X" * 65536, b"z" * 4194305]:
        pipe("update", disk, "--stdin", "new", raw=data, expected=2)
        assert original == disk.read_bytes()
    with disk.open("rb") as f:
        fcntl.flock(f.fileno(), fcntl.LOCK_EX)
        result = invoke("update", disk, east, expected=2)
        assert "locked" in result.stderr
        assert original == disk.read_bytes()
    damaged = bytearray(original)
    damaged[-1] ^= 16
    broken.write_bytes(damaged)
    invoke("update", broken, more, expected=2)
    assert broken.read_bytes() == damaged


def competing(disk, east):
    cmd = [BINARY, "run", "--", "update", disk, "--stdin", "waiting"]
    read, write = os.pipe()
    os.set_blocking(write, False)
    for _ in range(256):
        try:
            os.write(write, b"key\n" * 1024)
        except BlockingIOError:
            break
    assert not select([], [write], [], 0)[1]
    child = subprocess.Popen(cmd, stdin=read, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, cwd=ROOT)
    os.close(read)
    try:
        assert select([], [write], [], 4)[1]
        lantern("update", disk, east)
        newer = disk.read_bytes()
        os.close(write)
        write = -1
        output, error = child.communicate(timeout=10)
        assert child.returncode == 2 and b"changed" in error and not output
        assert disk.read_bytes() == newer
    finally:
        if write >= 0:
            os.close(write)
        if child.poll() is None:
            child.kill()
        child.wait(timeout=4)


def replace_all(disk, east, more):
    raw = "revised\n北行き\r\n".encode()
    report = pipe("update", disk, "--drop", east, "--drop", more, "--stdin", "next", raw=raw)
    assert b"added=1 replaced=0 dropped=2 reused=0" in report
    assert pipe("show", disk, "next", raw=b"") == raw
    assert disk.read_bytes() == envelope([segment("next", raw)])
    lantern("update", disk, "--drop", "next")
    assert disk.read_bytes() == envelope([])
    assert lantern("count", "--index", disk, "*") == "0"
    assert "files=0" in lantern("verify", disk)
    pipe("update", disk, "--stdin", "empty", raw=b"")
    assert disk.read_bytes() == envelope([segment("empty", b"")])


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        disk, east, more = edit(Path(folder))
        failures(disk, east, more)
        competing(disk, east)
        replace_all(disk, east, more)
    print("Incremental output matched clean builds, including reuse, no-ops, failures and competing writers.")
