# Search language and ranking

## Expressions

```sh
mise run run -- plan '("signal box" OR lamp) NOT line:3'
mise run run -- search --explain '("signal box" OR lamp) NOT line:3' examples/platform.txt
mise run run -- count 'key ext:txt' examples/platform.txt
```

Each nonempty tokenized line is a separate document. A result always refers to that line in the original file. Across files, earlier arguments take precedence when scores tie. Within one file, earlier lines win ties.

| Form | Meaning |
| --- | --- |
| `key` | Word in the line |
| `"brass key"` | Consecutive words in order |
| `signal-box` | One bare argument containing two words, equivalent to `"signal box"` |
| `x y` or `x AND y` | Both expressions on the same line |
| `x OR y` | Either or both expressions |
| `NOT x` | All searchable lines except x |
| `(x OR y) z` | Evaluate the group first |
| `*` | All searchable lines |
| `path:"east hall/"` | Case-sensitive substring of the file argument |
| `ext:md` | Filename ends with `.md`, ignoring case |
| `line:2..5` | Original line number between 2 and 5 inclusive |
| `line:3` | Original line 3 in each file |
| `text:"NOT"` | Literal word, including an operator name |

See [source and release queries](structure.md) for `def`, `ref`, `symbol`, `scope`, `kind`, `access`, `heading`, `section` and `version`.

Operators are uppercase. `NOT` binds first, then `AND`, then `OR`. Lowercase `and` is an ordinary word. Inside quotes, escape a quote or backslash with a backslash. Quote path values that contain colons, parentheses or spaces. A field takes one bare or quoted value. To require two path fragments, write two filters. Use `--` before a query beginning with a double dash.

The tokenizer keeps runs of ASCII letters, digits and non-ASCII bytes together. ASCII punctuation and whitespace split a run. It lowercases each token using Unicode case mapping, without accent removal, normalization, stemming or language-specific segmentation. For example, `Å` and `å` match but `a` is a different term. Non-ASCII punctuation stays within a run. Use `terms` to inspect exact boundaries.

A query accepts at most 1024 bytes, 160 lexical tokens, 96 evaluation operations and 32 distinct clauses. Each phrase may contain up to 32 words. Parentheses and prefix negations share a depth limit of 16. An error gives a one-based byte offset. At end of input this is one more than the query length.

## Scores

Run a search with `--explain` to see the normalized plan and one row per contributing clause. A word, phrase or symbol clause contributes when its branch succeeds in positive position. Equivalent clauses share one contribution. Negating twice restores a positive clause. Pure filters give zero points. If only filters match, results follow the original order.

Let N be the number of searchable lines, W the number of words, L the length of one line in words and D the number of lines containing this clause. TF counts overlapping occurrences of the word or phrase in that line. Filters never alter these collection statistics.

1. Compute the binary logarithm of `(2N + 2) / (2D + 1)`. Lantern uses a fixed-point value with 30 fractional bits and ten successive squarings. Take the integer part in units of 1/1024, with a minimum of 1. This gives IDF.
2. Compute the BM25 term factor `22 × TF × W / ((10 × TF + 3) × W + 9 × L × N)`. The saturation parameter is 1.2 and length normalization is 0.75.
3. Multiply the factor by IDF and the phrase boost. A single word has a boost of 1. Each additional word adds a quarter up to 1.75. An exact `def` match gets a boost of 2. Both `ref` and `symbol` use 1 regardless of the number of words in the identifier.
4. Round each contribution to the nearest positive integer with halves rounded up. Sum the contributions.

The highest contribution determines the highlighted span, using the earliest byte position in a tie. A 144-byte excerpt includes the first occurrence of that clause whenever it fits. Longer matches show their beginning. Both edges respect UTF-8 boundaries. The heap retains only the best requested hits. The full match count remains available even when only one result is displayed.

## Machine-readable results

```sh
mise run run -- search --json --limit 2 --explain '"signal box" OR lamp' examples/platform.txt
```

The report contains `total` and a ranked `hits` array. Each hit has `path`, one-based `line`, integer `score`, `snippet` and original line length in `bytes`. `offset` is the zero-based start of the snippet. `start` and `end` are zero-based, half-open byte offsets into the original line. A filter-only hit has both offsets at zero. Convert to byte coordinates within the snippet by subtracting `offset` and clipping at the snippet's byte length.

A structured result includes its enclosing `scope` and may include `fenced: true`. With `--explain` the report also includes `lines`, `tokens` and `plan`. A hit includes its token `length` and `proof` array. The `boost` field is expressed in quarters. Text mode replaces control bytes with spaces. JSON preserves their values through escaping. A successful empty query result still emits a report and exits with status 1. The `count` command prints one number and exits with status 0 even for zero matches.
