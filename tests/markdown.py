from collections import defaultdict
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from support import ROOT, lantern
from update import pipe


def history(versions):
    lines = ["Ledger", "======", ""]
    queries = defaultdict(list)
    metadata = {1: ("Ledger", "")}
    queries["kind:heading"].append(1)
    for i, version in enumerate(versions):
        title = f"[{version}] - draft"
        lines.extend([f"## {title}", ""])
        number = len(lines) - 1
        queries["kind:release"].append(number)
        queries["kind:heading"].append(number)
        queries[f"version:{version}"].append(number)
        metadata[number] = (title, version)
        for group in ("Fixed", "Added"):
            lines.extend([f"### {group} ###", f"The board displays route {i + 1}"])
            first = len(lines) - 1
            queries["kind:heading"].append(first)
            queries[f"heading:{group.lower()}"].append(first)
            queries[f"section:{group} board NOT kind:code"].append(first + 1)
            fence = ("`" if i % 2 else "~") * (3 + i)
            lines.extend([fence, "# 19.8.7", "board example", fence, ""])
            code = [first + 3, first + 4]
            queries["kind:code"].extend(code)
            for n in [first, first + 1] + code:
                queries[f"version:{version}"].append(n)
                queries[f"section:{group}"].append(n)
                metadata[n] = (group, version)
    queries["version:19.8.7"] = []
    queries.setdefault("version:3.0.0-rc.1", [])
    queries["access:private"] = []
    queries["heading:Ledger"] = [1]
    queries["section:ledger"] = sorted(metadata)
    return "\r\n".join(lines).encode(), queries, metadata


def verify(args, queries, metadata):
    raw = ("\n".join(queries) + "\n").encode()
    answers = pipe("session", "--json", "--limit", "100", *args, raw=raw).splitlines()
    assert len(answers) == len(queries)
    for (query, expected), output in zip(queries.items(), answers):
        result = json.loads(output)
        assert sorted(h["line"] for h in result["hits"]) == expected, (query, expected, result)
        assert result["total"] == len(expected)
        for h in result["hits"]:
            scope = h["scope"]
            n = h["line"]
            assert (scope["name"], scope["version"]) == metadata[n]
            assert scope["from"] <= n <= scope["to"]
            assert h.get("fenced", False) == (n in queries["kind:code"])


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        path = Path(folder) / "notes.markdown"
        disk = path.with_suffix(".lnt")
        raw, queries, metadata = history(["unreleased", "3.0.0-rc.1", "2.9.9", "2.8.0+build.2"])
        path.write_bytes(raw)
        verify([path], queries, metadata)
        lantern("build", disk, path)
        path.unlink()
        verify(["--index", disk], queries, metadata)
        revised, queries, metadata = history(["3.0.0", "2.9.9", "2.8.0+build.3"])
        pipe("update", disk, "--stdin", path, raw=revised)
        verify(["--index", disk], queries, metadata)
        lantern("verify", disk)
    print("Release membership, headings, nested fences and incremental Markdown edits passed.")
