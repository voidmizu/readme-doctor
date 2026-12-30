# Contributing

Thanks for considering a contribution to README Doctor. Bug reports, documentation improvements, accessibility fixes and focused feature changes are welcome.

## Before you start

1. Search existing issues to avoid duplicating work.
2. For a substantial change, open an issue first to discuss the approach.
3. Keep the application dependency-free unless a dependency is essential and justified.

## Local development

The app is static. Open `index.html` directly, or run a local server:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

Run the automated tests with Node.js:

```bash
node --test
```

## Pull requests

1. Fork the repository and create a focused branch.
2. Make the smallest change that addresses the issue.
3. Run `node --test` and manually test the affected browser flow.
4. Update documentation when behaviour or usage changes.
5. Open a pull request describing the problem, solution and testing performed.

Please do not include API keys, credentials, private data or generated files that are not needed by the project.
