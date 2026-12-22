from base64 import b64decode
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory

from collection import library
from support import ROOT, invoke, lantern
from trees import put


def subset(folder):
    selected = {
        "guide/README.md": b"# v1.2.3\n\n## Changes\n\nThe lamp is green.\n",
        "guide/reference.txt": b"Signal box 4\r\n",
        "guide/data/other.TXT": b"signal lamp",
        "log/notes.md": b"",
        "log/archive/run.MD": "## Notes\n再见\n".encode(),
    }
    hidden = {
        "guide-old/README.md": b"PRIVATE-SIBLING",
        "guide/src/test.blood": b"PRIVATE-SOURCE",
        "other/log/run.md": b"PRIVATE-NESTED",
        "top.txt": b"PRIVATE-ROOT",
    }
    all_files = sorted((selected | hidden).items())
    groups = [all_files[i:i + 2] for i in range(0, len(all_files), 2)]
    raw, listing = library(groups)
    original = folder / "before.lnc"
    original.write_bytes(raw)
    output = folder / "after.lnc"
    args = ["subset", original, output, "--project", "log", "--project", "guide",
            "--ext", "md,.txt", "--pack-files", "3"]
    expected = lantern(*args, "--dry-run")
    assert not output.exists()
    assert lantern(*args) == expected.replace("dry-run", "collected")
    assert original.read_bytes() == raw
    root = folder / "tree"
    for label, content in selected.items():
        put(root, label, content)
    clean = folder / "clean.lnc"
    lantern("collect", clean, root, "--pack-files", "3")
    result = output.read_bytes()
    assert result == clean.read_bytes()
    assert result == library([sorted(selected.items())[:3], sorted(selected.items())[3:]])[0]
    assert b"PRIVATE-" not in result
    assert lantern("count", "--collection", output, "project:guide lamp") == "2"
    assert lantern("count", "--collection", output, "private") == "0"
    assert [row["path"] for row in json.loads(lantern("sources", "--collection", output, "--json"))] == sorted(selected)
    page = folder / "subset.html"
    lantern("export", "--collection", output, page)
    bodies = re.findall(r'<script class="pack" type="application/octet-stream">([^<]+)</script>', page.read_text())
    assert len(bodies) == 2
    for encoded in bodies:
        data = b64decode(encoded, validate=True)
        assert b"PRIVATE-" not in data and all(label.encode() not in data for label in hidden)
    invoke(*args, expected=2)
    assert output.read_bytes() == result
    output.unlink()
    for switches in [
        ["--project", "missing"], ["--project", "guide", "--project", "other", "--ext", "txt"],
        ["--project", "guide-old", "--ext", "blood"], ["--ext", "rst"], ["--dry-run"],
    ]:
        invoke("subset", original, output, *switches, expected=2)
        assert not output.exists()
    partial = bytearray(raw)
    partial[listing[-1]["offset"] + 15] ^= 16
    original.write_bytes(partial)
    assert "checksum" in invoke(*args, expected=2).stderr
    assert not output.exists()
    original.write_bytes(raw)
    lantern("subset", original, output, "--project", ".")
    assert output.read_bytes() == library([[("top.txt", hidden["top.txt"])]])[0]


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        subset(Path(folder))
    print("Selected packs matched fresh builds and independent bytes. Excluded labels and content stayed out of HTML.")
