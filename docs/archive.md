# Index archives

## Keep a searchable snapshot

```sh
mise run run -- build rail.lnt examples/platform.txt
mise run run -- verify rail.lnt
mise run run -- stats --index rail.lnt
mise run run -- search --index rail.lnt --explain '"signal box" OR lamp'
mise run run -- count --index rail.lnt 'key NOT brass'
mise run run -- concord --index rail.lnt 'signal box'
```

`build` creates a new file and refuses to replace an existing path. It reads all its inputs before creating the destination. A failed source read leaves the destination absent. An interruption during initial file creation can leave a partial archive. Use `verify` to check it.

**The archive contains every source byte and each original path.** Treat a copy like the input files, including comments, blank lines, file names and text that never appears in search results. The index is portable between working directories. A saved path is a display label. Queries and verification never open that path.

You can [refresh particular sources or sync a directory](updates.md) while preserving the other segments. Use `sources INDEX` to list stored labels and `show INDEX LABEL` to read one.

The maximum archive size is 16 MiB. Source names take 1 through 4096 bytes. Input limits are shared with [direct search](../README.md#find-a-phrase). Combining source files with `--index` is an error.

## Reuse a loaded index

```sh
mise run run -- session --index rail.lnt
mise run run -- session --json --limit 3 examples/platform.txt
```

The session reads one [query](search.md) per line. Type `lamp`, then `"signal box" NOT night`. End a text terminal session with `:quit` or end of input. The prompt appears only for text on a terminal. When piping requests, send end of input to finish. Both forms take a snapshot at startup and keep it even if the files move or change.

`--json` writes one JSON object per request followed by a newline. A bad request yields an `error` string and the next line is still processed. A successful empty result has an empty hits array. Text diagnostics go to standard error. After an input error the process returns status 2 at end of input. A terminal `:quit` exits successfully.

CRLF, CR and LF all work. The last query may omit the line ending. Empty lines are errors. A request can contain up to 1024 bytes before its terminator. Up to 256 requests and 262656 input bytes are accepted per session. Exceeding either session limit ends processing.

Loading an archive checks the directory, reads its text and reconstructs postings. For a single query on a short manual, direct search can be faster. A session amortizes loading over repeated queries. Neither mode contacts a server.

## Binary layout

Format 1 starts with the eight bytes `4c 4e 54 01 0d 0a 1a 0a`. Every number except checksums uses unsigned base-128 little-endian groups. The high bit announces another group. Use the shortest encoding and a maximum value of 4294967295. Strings are a byte length followed by that many UTF-8 bytes.

The header continues with a segment count followed by that many pairs of encoded payload length and four-byte little-endian Adler-32. Another four-byte Adler-32 covers the magic, count and all directory entries. The payloads follow in order with no gaps or trailing bytes. A segment corresponds to one source file.

A payload contains the following data in sequence.

1. Path and complete source text as strings, then searchable row count and total token count.
2. One pair for each searchable line, giving the original line number minus the previous one and the number of tokens on the line. Start with previous line zero.
3. The number of distinct keys. Each key has a posting list in order of its first appearance in the file.
4. Each list starts with an occurrence count. Every posting gives a token address delta and a tag. Addresses number all tokens in the source starting at 1. Each list starts with previous address zero. The tag is twice the zero-based start byte within the line, plus one if a width follows.
5. The first posting always includes the original byte width. Its source slice gives the lowercase dictionary key. Later postings omit the width unless it differs from the first. For example, `K` and `K` share a key with distinct byte widths.

A reader uses the row lengths to map token addresses into line and word positions. It checks counts, spans and ordering. The normal read path trusts matching checksums for the relationship between later occurrences and the first word. `verify` also reindexes each stored text and requires its canonical bytes to match. Checksums guard against accidental damage. They do not authenticate the file or say whether the live sources have changed.

[The independent encoder](../tests/archive.py) constructs archives with Python byte operations and the standard library's Adler-32 implementation.
