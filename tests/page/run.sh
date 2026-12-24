#!/bin/sh
set -eu
lantern=$(realpath "$1")
browser=${BROWSER:-$(command -v chromium || command -v google-chrome)}
probes=$(realpath "$(dirname "$0")")
folder=$(mktemp -d)
trap 'rm -r "$folder"' EXIT
cd "$folder"

mkdir tree
: > tree/blank.txt
printf '# Junction\n\n## Repairs\nA green lamp\n</script><img src=x>' > tree/manual.md
seq -f 'rail lamp stop %g' 1 201 > tree/route.txt
printf 'pub fn lamp() { light() }\nfn door() { lamp() }\n' > tree/doors.blood
"$lantern" export yard.html tree --title 'Morning run' --query def:lamp --group scope

mkdir -p yards/yard
printf 'lamp' > yards/yard/demo.md
for i in $(seq -w 0000 0529); do
    mkdir "yards/yard-$i"
    printf 'lamp\n' > "yards/yard-$i/demo.md"
done
printf 'lamp\nlamp\nlamp\nlamp\nlamp\nlamp\nlamp\nlamp\nlamp\n' > yards/yard-0000/demo.md
"$lantern" export groups.html yards --group project --query lamp

for page in yard groups; do
    { sed '$d' "$page.html"; printf '<script type="module">\n'; cat "$probes/$page.js"; printf '</script></body></html>\n'; } > "$page-probe.html"
    for width in 1200 390; do
        "$browser" --headless=new --disable-gpu --disable-extensions --no-first-run --user-data-dir="$folder/profile" \
            --host-resolver-rules='MAP * ~NOTFOUND' --window-size="$width,780" --virtual-time-budget=20000 \
            --dump-dom "file://$folder/$page-probe.html" > dom.html 2> log.txt
        if grep -q 'data-verified="yes"' dom.html; then
            echo "$page works at $width pixels"
        else
            grep -o 'Failed: .*' dom.html | tail -n 1 >&2
            exit 1
        fi
    done
done
