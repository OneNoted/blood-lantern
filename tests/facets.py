from collections import defaultdict
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from support import ROOT, invoke, lantern


def classify(hit):
    path = Path(hit["path"])
    scope = hit.get("scope", {})
    data = {"path": str(path), "dir": str(path.parent), "ext": path.suffix[1:].lower(),
            "version": scope.get("version"), "scope": scope.get("qualified")}
    data["project"] = path.parts[0] if len(path.parts) > 1 else "."
    if hit.get("fenced"):
        data["kind"] = "code"
    elif "level" in scope and hit["line"] > scope["from"]:
        data["kind"] = "prose"
    else:
        data["kind"] = scope.get("kind")
    if "public" in scope and scope["kind"] != "namespace":
        data["access"] = "public" if scope["public"] else "private"
    return data


def aggregate(field, rows, limit):
    missing = 0
    buckets = defaultdict(list)
    for row in rows:
        key = classify(row).get(field)
        if key:
            buckets[key].append(row)
        else:
            missing += 1
    values = []
    for key, hits in buckets.items():
        first = min((h["path"], h["line"]) for h in hits)
        values.append(dict(value=key, lines=len(hits), files=len({h["path"] for h in hits}),
                           path=first[0], line=first[1]))
    values.sort(key=lambda item: (-item["lines"], -item["files"], item["value"]))
    return dict(field=field, total=len(rows), missing=missing, distinct=len(values), values=values[:limit])


def fixtures(root):
    for folder in ("cli", "guide", "notes"):
        (root / folder).mkdir()
    for i, version in enumerate(["unreleased", "2.3.0", "2.3.0", "1.0.0"]):
        (root / "guide" / f"guide{i}.MD").write_text(
            f"# {version}\n\n## Fixed\nLamp {i} and rail\n~~~\nLamp example\n~~~\n\n## Added\nTour\n"
        )
    for name in ("red", "green", "violet"):
        (root / "cli" / f"{name}.blood").write_text(
            f"namespace {name}\nfn lamp() {{\n    see(1)\n}}\npub fn outside() {{ lamp() }}\n"
        )
    (root / "notes" / "entry.txt").write_text("track\nlamp\nexample\nlamp\n")


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        root = Path(folder)
        disk = root / "index.lnt"
        fixtures(root)
        lantern("scan", disk, root)
        library = root / "library.lnc"
        lantern("collect", library, root, "--pack-files", "1")
        for query, limit in [("*", 100), ("lamp", 2), ("ref:lamp OR version:2.3.0", 1), ("project:guide la*", 3), ("absent", 1)]:
            search = lantern("search", "--json", "--index", disk, "--limit", "100", query,
                             expected=1 if query == "absent" else 0)
            rows = json.loads(search)["hits"]
            for field in ("path", "project", "dir", "ext", "scope", "kind", "version", "access"):
                report = json.loads(lantern("facets", "--index", disk, "--json", "--limit", str(limit),
                                            field, query))
                assert report == aggregate(field, rows, limit), (field, query, report)
                packed = json.loads(lantern("facets", "--collection", library, "--json", "--limit", str(limit),
                                            field, query))
                assert packed == report, (field, query, packed, report)
        assert lantern("facets", "--index", disk, "version", "lamp") == lantern(
            "facets", "--collection", library, "version", "lamp")
        invoke("facets", "--index", disk, "unknown", "*", expected=2)
        invoke("facets", "--collection", library, "unknown", "*", expected=2)
        invoke("facets", "--collection", library, "version", "*", disk, expected=2)
    print("Eight facets over individual and packed indexes matched complete independent counts, locations and limits.")
