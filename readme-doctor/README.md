# README Doctor

A small browser tool that checks a GitHub README for the sections readers expect, scores it out of 100 and generates a suggested template. Your text never leaves your device.

## Features

- Checks seven sections and flags thin ones, not only missing ones
- Weighted completeness score with suggestions ordered by points gained
- "Complete mine" template that keeps your text and adds what is missing
- Blank template, copy button, file open and drag-and-drop
- Responsive, keyboard friendly, no dependencies, works offline

## Screenshots

![README Doctor showing a diagnosis of a sample README](docs/screenshot.png)

## Installation

There is nothing to build. Clone or download the project and open `index.html`.

```bash
git clone https://github.com/YOUR_USERNAME/readme-doctor.git
cd readme-doctor
python3 -m http.server 8000
# Open http://localhost:8000 in your browser
```

Replace `YOUR_USERNAME` with your GitHub username. To publish it, push the files to a GitHub repository, then enable **Settings → Pages → Deploy from a branch** and select the `main` branch and `/ (root)` folder.

## Usage

1. Paste your README, open a `.md` file or drop one on the editor.
2. Select **Analyze README** (or press Ctrl/⌘ + Enter).
3. Fix the suggestions, or copy the suggested template and fill in each `TODO:` line.

## How scoring works

| Section             | Points | Counts as complete when                     |
|---------------------|-------:|---------------------------------------------|
| Project Description |     20 | 20+ words in the intro or an About section  |
| Installation        |     20 | A code block, or 15+ words                  |
| Usage               |     20 | A code block, or 20+ words                  |
| Features            |     10 | 2+ list items, or 15+ words                 |
| Screenshots         |     10 | A non-badge image, or a link in the section |
| Contributing        |     10 | 8+ words, or a link                         |
| License             |     10 | A known license name, or a link             |

A section that exists but does not meet its rule earns half. Lines and code blocks containing `TODO:` earn nothing.

## Known limitations

- The checks are heuristics: they measure structure, not accuracy or writing quality.
- Section headings are recognised in English only.
- The parser covers common Markdown and is not a full CommonMark implementation.
- Links and image paths are not verified.

## Development and tests

The analyzer includes a small automated test suite using Node.js built-in test runner (no third-party packages required). Run it with:

```bash
node --test
```

The browser app itself does not require Node.js; this command is only for running the tests.

## Code overview

`script.js` has pure functions (`analyze`, `buildTemplate`) followed by the UI layer. To add a section, add an entry to `SECTIONS` and a rule to `IS_COMPLETE`, keeping the weights at a total of 100.

## Contributing

Open an issue describing the bug or idea, including a small README sample that reproduces it. For changes, fork the repository, create a branch and open a pull request.

## License

This project is released under the MIT License. See [LICENSE](LICENSE) for the full terms.
