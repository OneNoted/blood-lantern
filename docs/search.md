# Queries

Every page here uses files from this repository. After a [build](../README.md#install), run the commands in its root with `export PATH="$PWD/build:$PATH"`.

```
$ lantern search 'lamp OR "signal box"' examples/yard -n 3
examples/yard/handbook.md:10:4  4128  ## [Signal box]
examples/yard/handbook.md:7:10  3058  The blue [lamp] marks the east loop. A yellow [lamp] marks the west loop.
examples/yard/handbook.md:12:5  3045  The [signal box] sits behind the footbridge.
3 of 7 matching lines, --skip 3 shows more
```

Lantern looks at one line at a time. A result is a line, with its path, line, column and [score](results.md#scores). Everything a query asks for has to be on that line.

## Words

| Query | Finds |
| --- | --- |
| `lamp` | The word, in capitals or not |
| `"signal box"` | These words in this order |
| `signal-box` | The same. Punctuation separates words |
| `sig*` | Every word that begins with `sig` |
| `lamp NEAR/3 door` | At most three words between them, in either order |
| `lamp BEFORE/0 door` | `door` right after `lamp` |
| `*` | Every line that has a word |

A word is a run of letters and digits in any script. Everything else ends it, so `signal_box` and `don't` are two words and `parseInt` is one. A soft hyphen (U+00AD) inside a word does not end it, so `station` finds a word written as `sta` U+00AD `tion`. Chinese and Japanese are written without spaces, so there a whole run of characters is one word. Capitals are ignored in every alphabet, accents are not. The two Unicode spellings of an accented letter, composed (NFC) and with a combining mark (NFD), are the same word, and `path:`, `section:` and `heading:` match both spellings too. `lantern terms` shows how a text is cut:

```
$ lantern terms 'Signal_box 14'
0..6  signal
7..10  box
11..13  14
```

`lantern suggest sig examples/yard` lists the words that begin with some letters, the most common first.

The two sides of `NEAR` and `BEFORE` are a word, a phrase or a prefix, and the gap is at most 64. For three words, combine two pairs: `a NEAR/1 b AND b BEFORE/2 c`.

## Together

| Query | Finds |
| --- | --- |
| `lamp door` or `lamp AND door` | Lines with both |
| `lamp OR door` | Lines with one of them, or both |
| `lamp NOT night` | Lines with the first and without the second |
| `(lamp OR door) blue` | Parentheses first |

`AND`, `OR`, `NOT`, `NEAR` and `BEFORE` are written in capitals. In small letters they are words like any other, and so is `"NOT"` in quotes. `NEAR` binds first, then `NOT`, `AND` and `OR`. `lantern plan` shows how a query was read:

```
$ lantern plan 'lamp (door OR box) NOT night'
((text="lamp" AND (text="door" OR text="box")) AND NOT text="night")
```

## Where the line is

| Query | Finds lines |
| --- | --- |
| `path:releases` | with this text in their path, in this spelling |
| `project:docs` | in this top-level folder. `project:.` is files outside any |
| `ext:md` | in files with this extension |
| `line:3` or `line:2..8` | with this number |

Quotes hold a value together: `path:"east hall/"`.

For names in Blood code (`def:`, `ref:`, `symbol:`, `scope:`, `kind:`, `access:`) and for headings, sections and versions in Markdown (`heading:`, `section:`, `version:`), see [Code and Markdown](code.md).

## Mistakes and limits

A query that cannot be read is shown with the place:

```
$ lantern search 'lamp OR' examples
lantern: expected a word, phrase or group
  lamp OR
         ^
```

A query has at most 1,024 bytes and 16 levels of parentheses. The program exits with 0 when it found something, 1 when it found nothing and 2 after a mistake. `count` prints 0 and exits with 0.
