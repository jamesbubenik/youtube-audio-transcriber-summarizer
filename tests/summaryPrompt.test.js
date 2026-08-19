import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLlmDispatcherOptions,
  buildSummaryPrompt,
  enforceSummaryFormat,
  normalizeSummaryMarkdown,
  normalizeOrderedListNumbers,
  repairCollapsedMarkdownLists
} from '../src/services/summaryService.js';

test('LLM dispatcher disables response timeouts by default and supports an explicit limit', () => {
  assert.deepEqual(buildLlmDispatcherOptions(), {
    headersTimeout: 0,
    bodyTimeout: 0
  });
  assert.deepEqual(buildLlmDispatcherOptions(900_000), {
    headersTimeout: 900_000,
    bodyTimeout: 900_000
  });
});

test('buildSummaryPrompt asks for markdown output while preserving content sections', () => {
  const prompt = buildSummaryPrompt('example transcript');

  assert.match(prompt, /GitHub Flavored Markdown/);
  assert.doesNotMatch(prompt, /# VIDEO SUMMARY/);
  assert.doesNotMatch(prompt, /## Metadata/);
  assert.doesNotMatch(prompt, /## Timestamped Outline/);
  assert.doesNotMatch(prompt, /## Action Items/);
  assert.doesNotMatch(prompt, /## Claims, Opinions, and Evidence/);
  assert.doesNotMatch(prompt, /## Speaker \/ Tone Analysis/);
  assert.doesNotMatch(prompt, /## Questions Raised/);
  assert.match(prompt, /Do not wrap the response in a code block/);
  assert.match(prompt, /Do not output HTML tags/);
  assert.match(prompt, /STRICT OUTPUT CONTRACT/);
  assert.match(prompt, /## Summary/);
  assert.doesNotMatch(prompt, /## Technical Details/);
  assert.match(prompt, /example transcript/);
});

test('normalizeSummaryMarkdown removes markdown fences and raw html tags', () => {
  assert.equal(
    normalizeSummaryMarkdown('```markdown\n<h2>Overview</h2>\n- Item<br>Next\n```'),
    'Overview\n\n- Item\nNext'
  );
});

test('enforceSummaryFormat outputs all required headings in order', () => {
  const summary = enforceSummaryFormat('## Key Takeaways\n- One point');

  assert.match(summary, /^## Summary\nNone identified in the transcript\./m);
  assert.doesNotMatch(summary, /# VIDEO SUMMARY/);
  assert.doesNotMatch(summary, /## Metadata/);
  assert.match(summary, /## Key Takeaways\n- One point/);
  assert.doesNotMatch(summary, /## Technical Details/);
  assert.doesNotMatch(summary, /## Timestamped Outline/);
  assert.doesNotMatch(summary, /## Action Items/);
  assert.doesNotMatch(summary, /## Claims, Opinions, and Evidence/);
  assert.doesNotMatch(summary, /## Speaker \/ Tone Analysis/);
  assert.doesNotMatch(summary, /## Questions Raised/);
  assert.match(summary, /## Overall Usefulness\n- Usefulness: Not discussed\./);
});

test('enforceSummaryFormat coerces prose details into table rows', () => {
  const config = {
    documentTitle: 'TEST SUMMARY',
    sections: [
      {
        heading: 'Important Details',
        type: 'table',
        columns: ['Topic', 'Details'],
        fallbackRow: ['None identified', 'None identified']
      }
    ]
  };
  const summary = enforceSummaryFormat('## Important Details\nThis is a detail', config);

  assert.match(summary, /\| Topic \| Details \|/);
  assert.match(summary, /\| This is a detail \|  \|/);
});

test('repairCollapsedMarkdownLists splits collapsed bullets and numbered lists', () => {
  assert.equal(
    repairCollapsedMarkdownLists('- First point - Second point - Third point'),
    '- First point\n- Second point\n- Third point'
  );

  assert.equal(
    repairCollapsedMarkdownLists('1. First point 2. Second point 3. Third point'),
    '1. First point\n2. Second point\n3. Third point'
  );
});

test('normalizeOrderedListNumbers corrects single-digit rollover after item nine', () => {
  const list = [
    '1. One', '2. Two', '3. Three', '4. Four', '5. Five',
    '6. Six', '7. Seven', '8. Eight', '9. Nine', '0. Ten', '1. Eleven'
  ].join('\n');

  assert.equal(
    normalizeOrderedListNumbers(list),
    [
      '1. One', '2. Two', '3. Three', '4. Four', '5. Five',
      '6. Six', '7. Seven', '8. Eight', '9. Nine', '10. Ten', '11. Eleven'
    ].join('\n')
  );
});

test('repairCollapsedMarkdownLists splits collapsed labeled bullet fields', () => {
  assert.equal(
    repairCollapsedMarkdownLists('- **Usefulness**: High. **Technical Depth**: Moderate. **Actionability**: High. **Recommended For**: QA teams.'),
    '- **Usefulness**: High.\n- **Technical Depth**: Moderate.\n- **Actionability**: High.\n- **Recommended For**: QA teams.'
  );

  assert.equal(
    repairCollapsedMarkdownLists('- Usefulness: High. Technical Depth: Moderate. Actionability: High. Recommended For: QA teams.'),
    '- Usefulness: High.\n- Technical Depth: Moderate.\n- Actionability: High.\n- Recommended For: QA teams.'
  );
});

test('repairCollapsedMarkdownLists does not alter code blocks or tables', () => {
  const markdown = '```bash\ncmd -flag -other\n```\n\n| A | B |\n| --- | --- |\n| x - y | z |';

  assert.equal(repairCollapsedMarkdownLists(markdown), markdown);
});

test('enforceSummaryFormat repairs inline headings and collapsed lists', () => {
  const summary = enforceSummaryFormat('## Key Takeaways - First point - Second point\n\n## Overall Usefulness\n- **Usefulness**: High. **Technical Depth**: Moderate. **Actionability**: High. **Recommended For**: QA teams.');

  assert.match(summary, /## Key Takeaways\n- First point\n- Second point/);
  assert.match(summary, /## Overall Usefulness\n- \*\*Usefulness\*\*: High\.\n- \*\*Technical Depth\*\*: Moderate\.\n- \*\*Actionability\*\*: High\.\n- \*\*Recommended For\*\*: QA teams\./);
});
