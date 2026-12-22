from collections import defaultdict
import json
from pathlib import Path
from random import Random
from tempfile import TemporaryDirectory

from support import ROOT, lantern


def module(folder):
    rng = Random(911)
    names = [f"station_{i}" for i in range(12)]
    rows = ["namespace signal"]
    homes = {}
    uses = defaultdict(list)
    for i, name in enumerate(names):
        start = len(rows) + 1
        access = "pub " if i % 2 else ""
        effect = " needs { Reader } fails { Broken }" if i % 3 == 0 else ""
        rows.append(f"{access}fn {name}(code: u64) -> u64{effect} {{")
        for _ in range(3):
            callee = rng.choice(names)
            line = f'    if code == {rng.randrange(12)} {{ return {callee}(code); }}'
            uses[callee].append((len(rows) + 1, line.index(callee), name))
            rows.append(line)
        rows.extend([f'    let note = "{name}()";', "    return code", "}", ""])
        homes[name] = (start, len(rows) - 1, bool(access))
    path = folder / "signal.blood"
    path.write_text("\n".join(rows))
    return path, homes, uses


def query(source, text, count):
    args = ["search", "--json", "--explain", "--limit", "100"]
    args.extend([text, source] if source.suffix == ".blood" else ["--index", source, text])
    result = json.loads(lantern(*args, expected=0 if count else 1))
    assert result["total"] == len(result["hits"]) == count, (text, result["total"], count)
    return result["hits"]


def verify(source, homes, uses):
    args = [source] if source.suffix == ".blood" else ["--index", source]
    outline = json.loads(lantern("outline", "--json", *args))
    assert len(outline) == 1 + len(homes)
    for item in outline[1:]:
        scope = item["scope"]
        name = scope["name"]
        assert (scope["from"], scope["to"], scope["public"]) == homes[name]
        assert scope["qualified"] == f"signal.{name}" and scope["kind"] == "fn"
    for name, (declared, _, public) in homes.items():
        access = "public" if public else "private"
        hit = query(source, f"def:{name} access:{access}", 1)[0]
        assert hit["line"] == declared and hit["proof"][0]["boost"] == 8
        hits = query(source, f"ref:{name} kind:fn", len(uses[name]))
        actual = sorted((h["line"], h["start"], h["scope"]["name"]) for h in hits)
        assert actual == uses[name], (actual, uses[name])
        for h in hits:
            assert h["snippet"][h["start"]:h["end"]] == name
        query(source, f"scope:signal.{name} note", 1)
        query(source, f"symbol:{name} note", 0)


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        root = Path(folder)
        path, homes, uses = module(root)
        verify(path, homes, uses)
        index = root / "module.lnt"
        lantern("build", index, path)
        path.unlink()
        verify(index, homes, uses)
    print("Both direct and source-free outlines matched 12 declarations and 36 generated call sites.")
