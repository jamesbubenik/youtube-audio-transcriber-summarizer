import path from 'node:path';
import { Agent } from 'undici';
import { config } from '../config.js';
import { writeTextFile } from './fileService.js';
import { getSummaryConfig, DEFAULT_SUMMARY_CONFIG } from './summaryConfigService.js';
import { summarizeWithAccountProvider } from './oauthLlmService.js';
import { logger } from '../utils/logger.js';

// Node's built-in fetch uses a 300-second Undici response-header timeout.
// Local models can legitimately take longer before returning a non-streaming response.
const llmDispatcher = new Agent(buildLlmDispatcherOptions());

export function buildLlmDispatcherOptions(timeoutMs = config.llmTimeoutMs) {
  return {
    headersTimeout: timeoutMs,
    bodyTimeout: timeoutMs
  };
}

export function buildSummaryPrompt(transcript, summaryConfig = DEFAULT_SUMMARY_CONFIG) {
  const rules = summaryConfig.strictRules.map((rule) => `- ${rule}`).join('\n');
  const documentTitle = summaryConfig.documentTitle || '';
  const titleLine = documentTitle ? `# ${documentTitle}\n` : '';
  const headings = summaryConfig.sections.map((section) => `## ${section.heading}`).join('\n');
  const format = summaryConfig.sections.map(formatSectionInstructions).join('\n\n');

  return `You are summarizing a YouTube video transcript.

STRICT OUTPUT CONTRACT:
${rules}

REQUIRED HEADINGS:
${titleLine}${headings}

REQUIRED OUTPUT FORMAT:

${titleLine}
${format}

Transcript:
${transcript}`;
}

export async function summarizeTranscript({
  transcript,
  baseFilename,
  outputDir = path.join(config.projectRoot, 'SUMMARY'),
  outputTemplate = null
}, fetchImpl = fetch) {
  const savedConfig = await getSummaryConfig();
  const summaryConfig = outputTemplate
    ? { ...savedConfig, ...outputTemplate }
    : savedConfig;
  const endpoint = `${summaryConfig.llmBaseUrl.replace(/\/+$/, '')}/chat/completions`;
  const headers = {
    'Content-Type': 'application/json'
  };

  if (summaryConfig.llmApiKey) {
    headers.Authorization = `Bearer ${summaryConfig.llmApiKey}`;
  }

  const userPrompt = buildSummaryPrompt(transcript, summaryConfig);
  const rawSummary = summaryConfig.llmProvider === 'compatible'
    ? await requestCompatibleSummary({ endpoint, headers, summaryConfig, userPrompt }, fetchImpl)
    : await summarizeWithAccountProvider({
      provider: summaryConfig.llmProvider,
      systemPrompt: summaryConfig.systemPrompt,
      userPrompt,
      model: summaryConfig.llmProvider === 'openai'
        ? summaryConfig.openaiModel
        : undefined,
      effort: summaryConfig.llmProvider === 'openai'
        ? summaryConfig.openaiReasoningEffort
        : undefined
    });
  const summary = enforceSummaryFormat(rawSummary, summaryConfig);

  if (!summary) {
    throw new Error('LLM returned an empty summary.');
  }

  const summaryPath = path.join(outputDir, `${baseFilename}-summary.txt`);
  await writeTextFile(summaryPath, summary);
  logger.debug('Summary written to file', {
    summaryPath,
    summaryCharacters: summary.length
  });
  return { summary, summaryPath };
}

async function requestCompatibleSummary({ endpoint, headers, summaryConfig, userPrompt }, fetchImpl) {
  logger.debug('Sending transcript to LLM API', {
    endpoint,
    model: summaryConfig.llmModel,
    transcriptCharacters: userPrompt.length
  });

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    dispatcher: llmDispatcher,
    body: JSON.stringify({
      model: summaryConfig.llmModel,
      messages: [
        {
          role: 'system',
          content: summaryConfig.systemPrompt
        },
        {
          role: 'user',
          content: userPrompt
        }
      ],
      temperature: 0.3
    })
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`LLM request failed with HTTP ${response.status}. ${body}`.trim());
  }

  const data = await response.json();
  return data?.choices?.[0]?.message?.content;
}

export function normalizeSummaryMarkdown(content) {
  return String(content || '')
    .trim()
    .replace(/^```(?:markdown|md)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(/<\/(p|div|h[1-6]|li|tr|table|ul|ol)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .trim();
}

export function enforceSummaryFormat(content, summaryConfig = DEFAULT_SUMMARY_CONFIG) {
  const markdown = repairInlineSectionHeadings(normalizeSummaryMarkdown(content), summaryConfig);
  const extractedSections = extractSummarySections(markdown);
  const documentTitle = summaryConfig.documentTitle || '';

  const sections = summaryConfig.sections
    .map((section) => {
      const fallback = sectionFallback(section);
      const body = extractedSections.get(canonicalHeading(section.heading))?.trim() || fallback;
      return `## ${section.heading}\n${normalizeSectionBody(section, body, fallback)}`;
    })
    .join('\n\n');

  return documentTitle ? `# ${documentTitle}\n\n${sections}` : sections;
}

function extractSummarySections(markdown) {
  const sections = new Map();
  const headingPattern = /^##\s+(.+?)\s*$/gm;
  const matches = [...markdown.matchAll(headingPattern)];

  matches.forEach((match, index) => {
    const heading = canonicalHeading(match[1]);
    const start = match.index + match[0].length;
    const end = matches[index + 1]?.index ?? markdown.length;
    sections.set(heading, markdown.slice(start, end).trim());
  });

  return sections;
}

function canonicalHeading(heading) {
  return String(heading || '')
    .replace(/[:#*`]/g, '')
    .trim()
    .toLowerCase();
}

function normalizeSectionBody(section, body, fallback) {
  const repairedBody = repairCollapsedMarkdownLists(body);

  if (section.type === 'table') {
    return ensureTable(repairedBody, section.columns, fallback);
  }

  if (section.type === 'mixed') {
    return repairedBody.trim() || fallback;
  }

  if (section.type === 'paragraph') {
    return repairedBody
      .split(/\n+/)
      .map((line) => line.trim().replace(/^[-*]\s+/, ''))
      .filter(Boolean)
      .join('\n\n') || fallback;
  }

  if (repairedBody.includes('|') || repairedBody.match(/^\s*[-*]\s+/m) || repairedBody.match(/^\s*\d+[.)]\s+/m)) {
    return repairedBody;
  }

  return repairedBody
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `- ${line}`)
    .join('\n') || fallback;
}

function repairInlineSectionHeadings(markdown, summaryConfig) {
  return summaryConfig.sections.reduce((current, section) => {
    const escapedHeading = escapeRegex(section.heading);
    return current
      .replace(new RegExp(`([^\\n])\\s+(##\\s+${escapedHeading}\\s*)`, 'gi'), '$1\n\n$2')
      .replace(new RegExp(`^(##\\s+${escapedHeading})\\s+(?=\\S)`, 'gim'), '$1\n');
  }, markdown);
}

export function repairCollapsedMarkdownLists(markdown) {
  const { segments, codeBlocks } = extractCodeBlocks(String(markdown || ''));
  const repaired = segments.map((segment) => (
    segment.startsWith('__CODE_BLOCK_')
      ? segment
      : repairListLines(segment)
  )).join('');

  return codeBlocks.reduce((current, codeBlock, index) => (
    current.replace(`__CODE_BLOCK_${index}__`, codeBlock)
  ), repaired);
}

function repairListLines(markdown) {
  const repaired = markdown
    .split('\n')
    .map((line) => {
      if (isTableLine(line)) {
        return line;
      }

      return repairCollapsedListLine(line);
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  return normalizeOrderedListNumbers(repaired);
}

// Some models occasionally emit one-digit rollover markers after item 9
// (for example, "9.", "0.", "1."). Normalize each contiguous ordered list
// before Markdown rendering so the stored text and displayed browser markers agree.
export function normalizeOrderedListNumbers(markdown) {
  const nextByIndent = new Map();
  let followsBlankLine = false;

  return String(markdown || '')
    .split('\n')
    .map((line) => {
      const match = line.match(/^(\s*)(\d+)([.)])(\s+)(\S.*)$/);

      if (match) {
        const [, indent, rawNumber, delimiter, spacing, content] = match;
        const indentWidth = indent.replace(/\t/g, '    ').length;

        for (const key of nextByIndent.keys()) {
          if (key > indentWidth) {
            nextByIndent.delete(key);
          }
        }

        // A new top-level list conventionally starts at 1 after a blank line.
        // Without that boundary, retain the sequence even when a model emits 0/1
        // after 9 as a one-digit rollover.
        if (followsBlankLine && indentWidth === 0 && Number(rawNumber) === 1) {
          nextByIndent.clear();
        }

        const number = nextByIndent.get(indentWidth) ?? Number(rawNumber);
        nextByIndent.set(indentWidth, number + 1);
        followsBlankLine = false;
        return `${indent}${number}${delimiter}${spacing}${content}`;
      }

      if (!line.trim()) {
        followsBlankLine = true;
      } else if (/^\s*#{1,6}\s/.test(line) || /^\S/.test(line)) {
        nextByIndent.clear();
        followsBlankLine = false;
      }

      return line;
    })
    .join('\n');
}

function repairCollapsedListLine(line) {
  const trimmed = line.trimStart();

  if (/^[-*]\s+\S/.test(trimmed)) {
    const repairedLabelList = repairCollapsedLabelBullet(line);
    if (repairedLabelList !== line) {
      return repairedLabelList;
    }

    return line
      .replace(/\s+([-*])\s+(?=\S)/g, '\n$1 ')
      .replace(/\s+(\d+[.)])\s+(?=\S)/g, '\n$1 ');
  }

  if (/^\d+[.)]\s+\S/.test(trimmed)) {
    return line
      .replace(/\s+(\d+[.)])\s+(?=\S)/g, '\n$1 ')
      .replace(/\s+([-*])\s+(?=\S)/g, '\n$1 ');
  }

  return line;
}

function repairCollapsedLabelBullet(line) {
  const bulletMatch = line.match(/^(\s*)[-*]\s+(.+)$/);
  if (!bulletMatch) {
    return line;
  }

  const [, indent, body] = bulletMatch;
  const labels = [
    'Usefulness',
    'Technical Depth',
    'Actionability',
    'Recommended For',
    'Speaker Perspective',
    'Tone',
    'Sentiment',
    'Audience Level'
  ];
  const labelPattern = new RegExp(`(?:\\*\\*(${labels.map(escapeRegex).join('|')})\\*\\*|(${labels.map(escapeRegex).join('|')}))\\s*:`, 'g');
  const matches = [...body.matchAll(labelPattern)];

  if (matches.length < 2 || matches[0].index > 4) {
    return line;
  }

  return matches
    .map((match, index) => {
      const start = match.index;
      const end = matches[index + 1]?.index ?? body.length;
      return `${indent}- ${body.slice(start, end).trim()}`;
    })
    .join('\n');
}

function extractCodeBlocks(markdown) {
  const codeBlocks = [];
  const segments = [];
  let lastIndex = 0;
  const codeBlockPattern = /```[\s\S]*?```/g;

  for (const match of markdown.matchAll(codeBlockPattern)) {
    segments.push(markdown.slice(lastIndex, match.index));
    const placeholder = `__CODE_BLOCK_${codeBlocks.length}__`;
    segments.push(placeholder);
    codeBlocks.push(match[0]);
    lastIndex = match.index + match[0].length;
  }

  segments.push(markdown.slice(lastIndex));
  return { segments, codeBlocks };
}

function isTableLine(line) {
  return line.includes('|') || /^\s*\|?\s*:?-{3,}:?\s*\|/.test(line);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatSectionInstructions(section) {
  if (section.type === 'table') {
    const row = section.columns.map((column, index) => exampleCell(section, column, index));
    return `## ${section.heading}
${section.instructions ? `Instruction: ${section.instructions}\n` : ''}| ${section.columns.join(' | ')} |
| ${section.columns.map(() => '---').join(' | ')} |
| ${row.join(' | ')} |`;
  }

  if (section.type === 'paragraph') {
    return `## ${section.heading}
${section.instructions || 'Write concise paragraphs for this section.'}`;
  }

  if (section.type === 'mixed') {
    return `## ${section.heading}
${section.instructions || 'Use readable GitHub Flavored Markdown for this section.'}`;
  }

  return `## ${section.heading}
- ${section.instructions || 'Write concise bullets for this section.'}`;
}

function exampleCell(section, column, index) {
  const fallback = section.fallbackRow?.[index];
  if (fallback && fallback !== 'None identified') {
    return fallback;
  }

  return `${column} value`;
}

function sectionFallback(section) {
  if (section.type === 'table') {
    const fallbackRow = section.columns.map((_, index) => section.fallbackRow?.[index] || 'None identified');
    return `| ${section.columns.join(' | ')} |\n| ${section.columns.map(() => '---').join(' | ')} |\n| ${fallbackRow.join(' | ')} |`;
  }

  return section.fallback || '- None identified.';
}

function ensureTable(body, headers, fallback) {
  const lines = body.split('\n').map((line) => line.trim()).filter(Boolean);
  const hasTable = lines.some((line) => line.includes('|')) &&
    lines.some((line) => /^\|?\s*:?-{3,}:?\s*\|/.test(line));

  if (hasTable) {
    return body;
  }

  const rows = lines
    .filter((line) => !line.startsWith('##'))
    .map((line) => line.replace(/^[-*]\s+/, '').trim())
    .filter(Boolean)
    .map((line) => {
      const cells = headers.map((_, index) => (index === 0 ? escapeTableCell(line) : ''));
      return `| ${cells.join(' | ')} |`;
    });

  if (rows.length === 0) {
    return fallback;
  }

  return `| ${headers.join(' | ')} |\n| ${headers.map(() => '---').join(' | ')} |\n${rows.join('\n')}`;
}

function escapeTableCell(value) {
  return String(value).replace(/\|/g, '\\|');
}
