# Languages

Each file here is one language for Runout's buttons, menus and messages. The app downloads the one you choose (about 60 KB) and keeps it.
These were written by an AI and haven't all been checked by native speakers, so corrections are very welcome.

**To fix something:** open the language's file, find the line and change the part on the right. Leave the part on the left alone.

**To add a language:** copy a language you know, like `es.json`, to a file named after the language's code, like `it.json`, and set `code`, `name` (what its speakers call it) and `en` (its English name).
Then translate the right side of each line:
```json
"s": { "Added to {0}": "Aggiunta a {0}" },
"p": { "song": { "one": "{0} brano", "other": "{0} brani" } }
```
- `{0}` and `{1}` stand for a name or a number. Keep them, in whatever order the language needs.
- `p` holds words that are counted. The forms are the ones the language needs: `one`, `few`, `many`, `other`.
- `english.json` lists every line there is.
- A line you leave out shows in English, so a half-finished file still works.
- Languages written from right to left can't be added yet, because the layout doesn't turn around.

Then run `python3 languages/make.py`, which checks every file and adds it to the list the app shows (`index.json`).

The same list says which of Mozilla's downloads translate lyrics between which languages. Those cover about 55 languages, no matter which are in this folder.
