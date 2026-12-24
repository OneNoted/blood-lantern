#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
out=$PWD/build/site
collection=$PWD/build/collection
rm -rf "$out"
mkdir -p "$out/reader"

while read -r name _; do
    [ ! -d "$collection/$name" ] || continue
    mkdir -p "$collection/$name.part"
    curl -fsSL --retry 5 --retry-all-errors "https://codeload.github.com/OneNoted/blood-$name/tar.gz/refs/heads/main" |
        tar xz -C "$collection/$name.part" --strip-components=1
    mv "$collection/$name.part" "$collection/$name"
done < site/projects.txt

blood build -o build/lantern
blood build lantern.site.main -o build/lantern-site
blood build lantern.wasm --target wasm32-unknown-unknown --emit cdylib --opt z -o "$out/lantern.wasm"

parts=$(mktemp -d)
trap 'rm -rf "$parts"' EXIT
mkdir "$parts/shown" "$parts/book"
build/lantern build "$parts/collection.lnt" "$collection" --ext blood,md >/dev/null

git ls-files README.md docs lantern cli wasm web reader examples | grep -v 'reader/template.blood' |
    while read -r file; do
        mkdir -p "$parts/book/$(dirname "$file")"
        cp "$file" "$parts/book/$file"
    done
build/lantern export "$parts/reader.html" "$parts/book" --title "Lantern's own guides and source" -q 'phrase OR prefix' >/dev/null

cp -r examples/yard examples/platform.txt "$parts"
PATH=$PWD/build:$PATH
site=$PWD/site
cd "$parts"
show() {
    printf '$ lantern %s\n' "$1"
    eval "lantern $1" 2>&1 || :
}
show "why 'lamp NOT night' platform.txt:4" > shown/why
{
    show "search '\"signal box\" OR footbridge' yard -n 3"
    echo
    show "facets version '\"signal box\" OR lamp' yard"
    echo
    show "count 'lamp OR' yard"
} > shown/session
cd "$site/.."

{ cat web/engine.js; echo 'export {Lantern}'; } > "$out/engine.js"
cp site/*.js site/style.css site/gelasio.woff2 site/mark.svg site/*.png site/*.webp site/sitemap.xml "$out"
build/lantern-site "$parts/collection.lnt" "$parts/reader.html" "$parts/shown" "$out"
chmod -R u=rwX,go=rX "$out"
