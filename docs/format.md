# The snapshot format

For people who want to read a `.lnt` file without Lantern. Numbers are unsigned LEB128 in their shortest form, unless stated otherwise. A text is its length in bytes and then its UTF-8 bytes. Checksums are Adler-32, four bytes, little-endian.

## One pack

A small snapshot is a single pack:

1. The bytes `4c 4e 54 01 0d 0a 1a 0a`.
2. The number of files, then for each file the length of its block and the checksum of that block.
3. A checksum of everything before it.
4. The blocks, one after the other, with nothing between or after them.

A block is one file:

1. Its path and its text, then the number of lines that have words, then the number of words.
2. For each line with words, its distance from the previous such line, beginning at 0, and its number of words.
3. The number of different words, and for each a list of where it is, in the order of first use.

A list begins with its length. Words are numbered through the file from 1, and each place is the distance from the previous number and a tag. The tag is twice the byte where the word begins on its line, plus 1 if its width in bytes follows. The first place always has a width. Later ones have it only when it differs. The word itself is not stored: it is the text at the first place, in small letters, normalized to NFC, with soft hyphens left out.

## Several packs

A larger snapshot begins with `4c 4e 43 01 0d 0a 1a 0a`, followed by complete packs of about 1 MB. Files are sorted by path across all packs. At the end is a directory:

1. The number of packs, then for each its length, files, bytes, lines with words, words, and the checksum from step 3 above.
2. A checksum of the directory so far.
3. The length of the directory with that checksum and these four bytes, little-endian.

The checksums find damage, not forgery. `lantern verify` also builds every list again from the text and compares.
