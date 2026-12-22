from collections import defaultdict
from pathlib import Path
import re
from struct import pack
from tempfile import TemporaryDirectory
import zlib

from support import ROOT, invoke, lantern

MAGIC = b"LNT\x01\r\n\x1a\n"


def integer(n):
    assert 0 <= n <= 0xFFFFFFFF
    chunks = bytearray()
    while n > 127:
        chunks.append((n & 127) + 128)
        n //= 128
    return bytes(chunks + bytes([n]))


def field(raw):
    return integer(len(raw)) + raw


def segment(path, raw):
    postings = defaultdict(list)
    rows = bytearray()
    last_line = total = count = 0
    for number, body in enumerate(raw.split(b"\n"), 1):
        terms = list(re.finditer(rb"[A-Za-z0-9\x80-\xff]+", body))
        if not terms:
            continue
        rows.extend(integer(number - last_line) + integer(len(terms)))
        count += 1
        last_line = number
        for match in terms:
            total += 1
            key = match.group().decode().lower()
            postings[key].append((total, match.start(), len(match.group())))
    result = bytearray(field(str(path).encode()) + field(raw))
    result.extend(integer(count) + integer(total) + rows + integer(len(postings)))
    for occurrences in postings.values():
        result.extend(integer(len(occurrences)))
        first_width = occurrences[0][2]
        prev = 0
        for address, start, width in occurrences:
            explicit = not prev or width != first_width
            result.extend(integer(address - prev) + integer(2 * start + explicit))
            if explicit:
                result.extend(integer(width))
            prev = address
    return bytes(result)


def check(raw):
    return pack("<I", zlib.adler32(raw))


def envelope(blocks):
    directory = MAGIC + integer(len(blocks)) + b"".join(integer(len(b)) + check(b) for b in blocks)
    return directory + check(directory) + b"".join(blocks)


def archive(files):
    return envelope([segment(path, path.read_bytes()) for path in files])


def round_trip(folder):
    files = [folder / p for p in ["a.txt", "Notes.md", "blank", "wide.txt"]]
    for path, data in zip(files, [
        b"north night\r\n\r\nnight signal box\nsignal box lamp\n",
        "Rail K K k\nİ i̇   key 🔑\nNight signal-box\n".encode(),
        b"",
        b"term " * 480 + b"final\n" + b"\n" * 260 + b"final stop",
    ]):
        path.write_bytes(data)
    saved = folder / "offline.lnt"
    expected = archive(files)
    cases = [
        (["search", "--explain", "--json"], ['"signal box" OR lamp']),
        (["count"], ["* NOT key"]),
        (["search"], ["night ext:md OR final"]),
        (["search", "--json"], ["K OR İ"]),
        (["concord"], ["signal box"]),
        (["stats"], []),
    ]
    baseline = [lantern(*cmd, *args, *files) for cmd, args in cases]
    assert f"stored={len(expected)}" in lantern("build", saved, *files)
    assert saved.read_bytes() == expected
    assert invoke("build", saved, files[0], expected=2).stderr
    assert saved.read_bytes() == expected
    for cmd, args in cases:
        invoke(*cmd, "--index", saved, *args, files[0], expected=2)
    for path in files:
        path.unlink()
    assert lantern("verify", saved) == "verified " + baseline[-1]
    for index, (cmd, args) in enumerate(cases):
        assert lantern(*cmd, "--index", saved, *args) == baseline[index]


def malformed(folder):
    one = segment("a", b"a a")
    good = envelope([one])
    bad = [b"", good[:-1], good + b"\x00", envelope([one, one]), envelope([one + b"\x00"])]
    for i in [3, 8, 9, 10, 14, len(good) - 1]:
        raw = bytearray(good)
        raw[i] ^= 0x30
        bad.append(bytes(raw))
    for pos, byte in [(2, 255), (8, 0), (12, 0), (13, 30), (16, 0), (16, 60)]:
        raw = bytearray(one)
        raw[pos] = byte
        bad.append(envelope([raw]))
    saved = folder / "damaged.lnt"
    for data in bad:
        saved.write_bytes(data)
        for args in [("search", "--index", saved, "a"), ("verify", saved)]:
            check_result = invoke(*args, expected=2)
            assert not check_result.stdout and check_result.stderr.startswith("lantern:")
        assert saved.read_bytes() == data
    stale = one[:5] + b"b" + one[6:]
    saved.write_bytes(envelope([stale]))
    assert "postings differ" in invoke("verify", saved, expected=2).stderr
    missing = folder / "missing.lnt"
    source = folder / "bad-input"
    source.write_bytes(b"bad\x00")
    invoke("build", missing, source, expected=2)
    assert not missing.exists()


def timetable(folder):
    path = folder / "big.txt"
    path.write_text("".join(f"train {i} via signal box {i % 23}\n" for i in range(3000)))
    saved = folder / "big.lnt"
    expected = archive([path])
    lantern("build", saved, path)
    assert saved.read_bytes() == expected
    assert len(expected) < 2 * path.stat().st_size
    assert lantern("count", "--index", saved, '"signal box"') == "3000"
    assert "lines=3000 tokens=18000" in lantern("verify", saved)


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        round_trip(Path(folder))
        malformed(Path(folder))
        timetable(Path(folder))
    print("Archive bytes, canonical verification, damaged inputs and source-free searches passed.")
