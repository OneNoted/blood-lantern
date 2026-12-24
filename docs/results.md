# Results and scores

## Scores

`-e` shows how a line earned its place, and `-C 1` shows one line around it:

```
$ lantern search -e -C 1 'section:fixed lamp' examples/yard
167 words on 20 lines, searched for (section="fixed" AND text="lamp")
examples/yard/releases/v2.4.0.md:11:10  2565
    10 | The miniature signal box door closes before the next tour.
  > 11 | The blue [lamp] stays lit during a timetable reset.
    in heading Bracken Yard 2.4.0 / Fixed, lines 8 to 11
    +2565  text="lamp"  1 here, on 3 lines, rarity 2647 × 1.00
```

The score is [BM25](https://en.wikipedia.org/wiki/Okapi_BM25) over lines, calculated in whole numbers so that every machine agrees. For each word, phrase or pair in the query:

1. **Rarity** is 1,024 × log₂((2N + 2) / (2D + 1)), where N is the number of lines with words and D the number of lines that have this one.
2. **Repetition** counts less and less: 22 × n / (10 × n + 3 + 9 × length / average length), for n occurrences on the line.
3. **Boost** is 1 for a word, a quarter more for each further word of a phrase up to 1.75, 1.25 for `NEAR` and `BEFORE`, and 2 for `def:`.

The product of the three is the number behind the `+`, and the sum is the score. Fields such as `ext:` or `section:` choose lines and earn nothing. Lines with the same score keep the order of the files.

## Why a line is missing

`lantern why` takes a query and a place as `search` prints it:

```
$ lantern why 'lamp NOT night' examples/platform.txt:4
examples/platform.txt:4  excluded, score 0
  Check the platform lamp after the night train arrives.
  #0  yes  text="lamp"  1 here, on 2 lines, +0
  #1  yes  text="night"  1 here, on 1 line, +0
  #2  no   NOT #1
  #3  no   #0 AND #2
```

The steps build on each other, and the last one decides. A line is `matched`, `excluded`, or `unindexed` when it has no words. Rarity depends on all files that are searched, so name the same files as in the search. In the browser, press a line number to get the same answer.

## Groups

`lantern facets` counts the matching lines by `path`, `project`, `dir`, `ext`, `scope`, `kind`, `access` or `version`:

```
$ lantern facets path 'lamp OR box' examples/yard
path                              lines  files  first
examples/yard/handbook.md         4      1      examples/yard/handbook.md:7
examples/yard/logs/saturday.txt   2      1      examples/yard/logs/saturday.txt:1
examples/yard/releases/v2.4.0.md  2      1      examples/yard/releases/v2.4.0.md:10
```

`lantern count` prints only the total, and `lantern concord` lists every use of a word or phrase in the order of the files, not by score.

## More, and JSON

`-n 20` shows twenty lines instead of ten and `--skip 20` the ones after them. With `--json`, a search is one document:

```
$ lantern search --json -n 1 'door' examples/platform.txt
{"total":1,"skipped":0,"lines":5,"words":38,"plan":"text=\"door\"","hits":[{"path":"examples/platform.txt","line":5,"score":1731,"start":20,"end":24,"origin":114,"bytes":60,"words":11,"offset":0,"snippet":"Keep the signal-box door clear until the lamp flashes twice.","spans":[{"start":20,"end":24}],"fenced":false,"proof":[{"name":"text=\"door\"","count":1,"lines":1,"rarity":2048,"boost":4,"points":1731}]}]}
```

| Field | Is |
| --- | --- |
| `total` | All matching lines, also those not shown |
| `origin` | Where the line starts in the file |
| `start`, `end` | The best match on the line |
| `spans` | Every match in the snippet |
| `offset` | Where the snippet starts on the line, for lines over 144 bytes |
| `boost` | In quarters, so 4 is 1.00 |

All positions are bytes and start at 0. Lines start at 1. `scope` is there when the line is inside a declaration or a section.

## Many queries

`lantern session` reads the files once and then answers a query per line. On a terminal it shows a prompt, and `:quit` ends it. In a pipe with `--json` it writes one document per line, for editors and scripts:

```sh
printf 'lamp\n"signal box" NOT door\n' | lantern session --json -n 1 examples/yard
```
