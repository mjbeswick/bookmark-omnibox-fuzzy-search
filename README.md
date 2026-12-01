# Bookmark Omnibox Fuzzy Search

Search Chrome bookmarks from the address bar with fuzzy matching over bookmark titles, folder paths, and URLs.

## What it does

- Adds the omnibox keyword `bm`
- Matches against:
  - bookmark title
  - parent folder path
  - URL text
- Ranks closer matches first
- Opens the selected bookmark in the current tab or a new tab based on how the suggestion is chosen

## Install

1. Run `npm install`.
2. Run `npm run build`.
3. Open `chrome://extensions`.
4. Enable **Developer mode**.
5. Click **Load unpacked**.
6. Select this project directory.

## Development

- TypeScript source lives in `src/`.
- `src/search.ts` contains the extracted normalization, ranking, and suggestion helpers.
- Run `npm run check` for type-checking.
- Run `npm run build` to regenerate `dist/background.js`.
- Run `npm test` to execute search ranking and formatting regression tests.
- Reload the unpacked extension in Chrome after rebuilding.

## Usage

1. Focus the Chrome address bar.
2. Type `bm`, then press <kbd>Space</kbd> or <kbd>Tab</kbd> to activate the bookmark search.
3. Enter part of a bookmark title, folder name, or URL. The extension will show fuzzy-matched suggestions ranked by relevance.
4. Press <kbd>Enter</kbd> to open the top match in the current tab, or select a suggestion with arrow keys and press <kbd>Enter</kbd>.
5. To open a bookmark in a new tab, select it and press <kbd>Ctrl</kbd>+<kbd>Enter</kbd> (or <kbd>Cmd</kbd>+<kbd>Enter</kbd> on Mac).

### Examples
- Typing `bm github` might suggest bookmarks with "GitHub" in the title or URL.
- Typing `bm docs` could match bookmarks in a "Documentation" folder.
