import json
from pathlib import Path
from tempfile import TemporaryDirectory

from support import ROOT, lantern
from update import pipe


def lines(raw):
    result = []
    pos = 0
    while pos < len(raw):
        stop = raw.find(b"\n", pos)
        if stop == -1:
            stop = len(raw)
        line = raw[pos:stop].removesuffix(b"\r")
        result.append(dict(line=len(result) + 1, origin=pos, bytes=len(line),
                           text=line[:144].decode("utf-8", errors="ignore")))
        pos = stop + 1
    return result


def compare(originals, args):
    responses = pipe("session", "--json", "--context", "5", "--limit", "100", *args,
                     raw=b"lamp\n*\n").splitlines()
    assert len(responses) == 2
    for pos, response in enumerate(responses):
        report = json.loads(response)
        expected = 0
        for path, raw in originals.items():
            ordered = lines(raw)
            for i, row in enumerate(ordered):
                text = row["text"]
                if "lamp" in text or (pos == 1 and any(c.isalnum() for c in text)):
                    expected += 1
        assert report["total"] == len(report["hits"]) == expected
        for h in report["hits"]:
            raw = originals[Path(h["path"])]
            ordered = lines(raw)
            index = h["line"] - 1
            row = ordered[index]
            assert h["origin"] == row["origin"] and h["bytes"] == row["bytes"]
            start = row["origin"] + h["offset"]
            snippet = h["snippet"].encode()
            assert raw[start:start + len(snippet)] == snippet
            if pos == 0:
                assert raw[h["origin"] + h["start"]:h["origin"] + h["end"]] == b"lamp"
            assert h["context"] == ordered[max(index - 5, 0):index] + ordered[index + 1:index + 6]


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        root = Path(folder)
        disk = root / "guide.lnt"
        sources = {
            root / "a.txt": b"lamp\n\n\n{}\n",
            root / "empty.txt": b"\n\n\n",
            root / "b.txt": ("Tide\r\n" + "雪" * 21845 + "\r\nlamp\r\n}\n\nhold\nlamp\r").encode(),
            root / "c.blood": b"pub fn lamp() {\n\tlamp\n}\n\n\n\n\n\nlamp",
            root / "d.md": b"# Line\n" + b"\n" * 500 + b"lamp\n",
        }
        for path, raw in sources.items():
            path.write_bytes(raw)
        compare(sources, list(sources))
        lantern("build", disk, *sources)
        for path in sources:
            path.unlink()
        compare(sources, ["--index", disk])
    print("Physical context and byte origins matched source slices through CRLF, 65535-byte lines and file boundaries.")
