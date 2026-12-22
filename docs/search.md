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
| `sig*` or `prefix:sig` | Any word beginning with `sig` |
| `lamp NEAR/3 door` | At most three intervening words, either order |
| `lamp BEFORE/0 door` | Lamp immediately followed by door |
| `x y` or `x AND y` | Both expressions on the same line |
| `x OR y` | Either or both expressions |
| `NOT x` | All searchable lines except x |
| `(x OR y) z` | Evaluate the group first |
| `*` | All searchable lines |
| `path:"east hall/"` | Case-sensitive substring of the stored label |
| `project:"east hall"` | Exact case-sensitive first directory of the stored label |
| `project:.` | Files in the root of a scanned tree |
| `ext:md` | Filename ends with `.md`, ignoring case |
| `line:2..5` | Original line number between 2 and 5 inclusive |
| `line:3` | Original line 3 in each file |
| `text:"NOT"` | Literal word, including an operator name |

See [source and release queries](structure.md) for `def`, `ref`, `symbol`, `scope`, `kind`, `access`, `heading`, `section` and `version`.

Operators are uppercase. Proximity binds first, then `NOT`, then `AND`, then `OR`. Lowercase `and` is an ordinary word. Inside quotes, escape a quote or backslash with a backslash. Quote path values that contain colons, parentheses or spaces. A field takes one bare or quoted value. To require two path fragments, write two filters. Use `--` before a query beginning with a double dash.

The tokenizer keeps runs of ASCII letters, digits and non-ASCII bytes together. ASCII punctuation and whitespace split a run. It lowercases each token using Unicode case mapping, without accent removal, normalization, stemming or language-specific segmentation. For example, `Å` and `å` match but `a` is a different term. Non-ASCII punctuation stays within a run. Use `terms` to inspect exact boundaries.

A query accepts at most 1024 bytes, 160 lexical tokens, 96 evaluation operations and 32 distinct clauses. Each phrase may contain up to 32 words. Parentheses and prefix negations share a depth limit of 16. An error gives a one-based byte offset. At end of input this is one more than the query length.

## Word completion and distance

```sh
mise run run -- suggest --limit 3 '*' examples/platform.txt
mise run run -- suggest --json ke examples/platform.txt
mise run run -- search --explain '"signal box" BEFORE/4 lamp' examples/platform.txt
mise run run -- search 'lamp NEAR/5 sig*' examples/platform.txt
```

`suggest` accepts a single prefix or `*` for all terms. A binary search locates the first candidate in the sorted vocabulary. Completions favor terms on more distinct lines, then terms with more total occurrences. Ties use ascending UTF-8 byte order. The report gives the complete number of candidates and up to `--limit` entries, default 10. JSON entries contain `word`, `lines` and `uses`.

For a search use a single word of at least two Unicode characters followed by one star. Do not include punctuation that would split the word. Inside quotes a star acts like ordinary punctuation. Search expands up to 128 distinct words for each prefix. All the expansions share a single score, using the number of matching lines and the combined occurrence count. Suggestions accept shorter prefixes and have no expansion cap.

A proximity operand may be a word, a phrase or a prefix. Both must fit on one line and occupy disjoint tokens. The gap counts words between complete operands, ignoring punctuation. Use `NEAR/N` for either order and `BEFORE/N` to require the left operand first. A gap of 0 requires adjacent spans. Gaps above 64 are rejected. Quote the uppercase operator names to search for them as words.

For each valid start, Lantern keeps the shortest matching window. In `lamp lamp lamp`, the pair `lamp NEAR/2 lamp` has two windows. They can share a word with each other. A single occurrence can never satisfy both sides of one window. This rule allows a pair of cursors to advance through the two sorted lists without generating all possible combinations.

Use `a NEAR/1 b AND b BEFORE/2 c` to combine pairs. The two pairs may match different occurrences of `b`. Chained proximity operators and grouped operands are rejected. `NOT a NEAR/0 b` excludes the whole pair.

## Scores

Run a search with `--explain` to see the normalized plan and one row per contributing clause. A word, phrase, prefix, proximity or symbol clause contributes when its branch succeeds in positive position. Equivalent clauses share one contribution. Negating twice restores a positive clause. Pure filters give zero points. If only filters match, results follow the original order.

Let N be the number of searchable lines, W the number of words, L the length of one line in words and D the number of lines containing this clause. TF counts overlapping occurrences of the word or phrase in that line. Filters never alter these collection statistics.

1. Compute the binary logarithm of `(2N + 2) / (2D + 1)`. Lantern uses a fixed-point value with 30 fractional bits and ten successive squarings. Take the integer part in units of 1/1024, with a minimum of 1. This gives IDF.
2. Compute the BM25 term factor `22 × TF × W / ((10 × TF + 3) × W + 9 × L × N)`. The saturation parameter is 1.2 and length normalization is 0.75.
3. Multiply the factor by IDF and the phrase boost. A single word or prefix has a boost of 1. A proximity pair gets 1.25. Each additional word adds a quarter up to 1.75. An exact `def` match gets a boost of 2. Both `ref` and `symbol` use 1 regardless of the number of words in the identifier.
4. Round each contribution to the nearest positive integer with halves rounded up. Sum the contributions.

The highest contribution determines the highlighted span, using the earliest byte position in a tie. A 144-byte excerpt includes the first occurrence of that clause whenever it fits. Longer matches show their beginning. Both edges respect UTF-8 boundaries. The heap retains only the best requested hits. The full match count remains available even when only one result is displayed.

## Machine-readable results

```sh
mise run run -- search --json --limit 2 --explain '"signal box" OR lamp' examples/platform.txt
```

The report contains `total` and a ranked `hits` array. Each hit has `path`, one-based `line`, integer `score`, `snippet` and original line length in `bytes`. `offset` is the zero-based start of the snippet. `start` and `end` are zero-based, half-open byte offsets into the original line. A filter-only hit has both offsets at zero. Convert to byte coordinates within the snippet by subtracting `offset` and clipping at the snippet's byte length.

The `origin` of the line is a byte offset from the beginning of the file. See [context and highlights](results.md#inspect-the-surrounding-text) for the optional `context` and `spans` arrays. Use [pagination](results.md#page-through-the-ranking) to continue beyond the top results and [line traces](results.md#explain-a-specific-line) to diagnose one missing hit.

A structured result includes its enclosing `scope` and may include `fenced: true`. With `--explain` the report also includes `lines`, `tokens` and `plan`. A hit includes its token `length` and `proof` array. The `boost` field is expressed in quarters. A proximity contribution carries its first operand in `value`, the second in `right` and the maximum gap in `distance`. `NEAR` orders the operands lexically to merge equivalent clauses. Text mode replaces control bytes with spaces. JSON preserves their values through escaping. A successful empty query result still emits a report and exits with status 1. The `count` command prints one number and exits with status 0 even for zero matches.
