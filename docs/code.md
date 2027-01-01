# Code and Markdown

In most files Lantern searches words. In [Blood](https://blood-lang.org) code it also knows the names, and in Markdown the sections.

## Names in Blood code

```
$ lantern search 'def:split_words' lantern
lantern/index/words.blood:5:8  22432  pub fn [split_words](text: str) -> Vec<Word> {
$ lantern count 'ref:split_words' lantern
9
```

| Query | Finds |
| --- | --- |
| `def:split_words` | Where it is declared |
| `def:Query.parse` | Where a method is declared, with its type as in the code |
| `ref:split_words` | Where it is used |
| `symbol:split_words` | Both |
| `scope:Query` | The declaration and everything in it |
| `scope:lantern.Query.parse` | The same, by its full name |
| `kind:fn` | Lines in a function. Also `struct`, `enum`, `const`, `type`, `trait`, `impl`, `test`, `service`, `layer`, `bundle` and `namespace` |
| `access:public` | Lines in a declaration marked `pub`. `access:private` is the rest |

Names have to be spelled exactly, with capitals. `def:"a page can index files, search them and turn pages"` finds a test by its title.

`lantern outline` lists all declarations of the files, and `lantern links` follows the names on one line:

```
$ lantern links lantern/index/index.blood:28 lantern
name     column  defined                                  used
words    10      -                                        163 from lantern/index/index.blood:18:9
Map      17      -                                        27 from lantern/index/index.blood:28:17
str      21      -                                        235 from lantern/error.blood:4:30
Vec      26      -                                        148 from lantern/index/index.blood:6:49
Posting  30      1 from lantern/index/posting.blood:7:12  45 from lantern/index/index.blood:28:30
new      46      -                                        43 from lantern/index/index.blood:28:46
```

This reads the text, not the types. Two things with the same name are counted together. Comments and strings are left out, except the names in `$name` and `${...}`.

## Sections in Markdown

```
$ lantern search 'version:2.4.0 section:fixed door' examples/yard
examples/yard/releases/v2.4.0.md:10:26  2449  The miniature signal box [door] closes before the next tour.
```

| Query | Finds |
| --- | --- |
| `heading:fixed` | Headings with this text |
| `section:fixed` | Those headings and everything below them, until the next heading of the same level |
| `version:2.4.0` | Everything under a heading with this version, or under `Unreleased` |
| `kind:release` | Headings with a version |
| `kind:heading` | All headings |
| `kind:prose`, `kind:code` | Text below a heading, and lines in fenced code |

This works for `.md`, `.markdown` and `.mdx` files, with headings that begin with `#` or are underlined. Headings in lists, comments and front matter do not count. Heading names ignore emphasis, code marks and link targets. Together with [saved snapshots](snapshots.md) it answers questions such as which release changed the lamp:

```
$ lantern facets version lamp examples/yard
version  lines  files  first
2.4.0    1      1      examples/yard/releases/v2.4.0.md:11
2 lines without version
```
