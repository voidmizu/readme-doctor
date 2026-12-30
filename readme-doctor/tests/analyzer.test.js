'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { SECTIONS, analyze, buildTemplate } = require('../script.js');

const completeReadme = `# Example Project

A useful example project that helps developers understand and improve their documentation with a simple local tool for teams and independent maintainers.

## Features

- Checks README structure.
- Suggests missing documentation.

## Screenshots

![Application screenshot](docs/screenshot.png)

## Installation

\`\`\`bash
npm install
\`\`\`

## Usage

\`\`\`bash
npm start
\`\`\`

## Contributing

Fork the repository, create a branch, make a focused change and open a pull request with a clear description.

## License

MIT License.
`;

test('section weights total 100', () => {
  assert.equal(SECTIONS.reduce((sum, section) => sum + section.weight, 0), 100);
});

test('a README meeting all checks receives 100', () => {
  assert.equal(analyze(completeReadme).score, 100);
});

test('an empty README scores zero', () => {
  assert.equal(analyze('').score, 0);
});

test('headings inside fenced code do not count as sections', () => {
  const result = analyze('# Demo\n\n```md\n## Installation\n```');
  assert.equal(result.results.find((item) => item.id === 'installation').status, 'missing');
});

test('TODO placeholders do not earn section points', () => {
  const result = analyze('# Demo\n\n## Features\n\n- TODO: first feature\n- TODO: second feature');
  assert.equal(result.results.find((item) => item.id === 'features').points, 0);
});

test('template generation preserves existing README text and adds missing sections', () => {
  const source = '# Demo\n\nA short project description.\n\n## Features\n\n- One feature\n- Another feature\n';
  const generated = buildTemplate(source, 'complete');
  assert.ok(generated.includes('A short project description.'));
  assert.ok(generated.includes('## Installation'));
  assert.ok(generated.includes('## License'));
});

test('blank template includes all seven checked sections', () => {
  const generated = buildTemplate('', 'blank');
  for (const section of SECTIONS) assert.match(generated, new RegExp(`## ${section.id === 'description' ? 'Description' : section.name}`));
});
