import fs from 'node:fs/promises';
import { config } from '../config.js';

export const DEFAULT_SUMMARY_CONFIG = Object.freeze({
  documentTitle: '',
  llmProvider: 'compatible',
  llmBaseUrl: config.llmBaseUrl,
  llmApiKey: process.env.LLM_API_KEY || '',
  llmModel: config.llmModel,
  openaiModel: 'gpt-5.6-luna',
  openaiReasoningEffort: 'medium',
  systemPrompt: 'You are a Technical Analyst and Research Assistant specializing in video content summarization. Transform raw YouTube transcript text into professional, structured GitHub Flavored Markdown summaries that serve as standalone reference documents for technical analysis, documentation, and research. Be analytical, direct, technically literate, neutral, and useful for future reference.',
  strictRules: [
    'Output valid GitHub Flavored Markdown only.',
    'Do not output HTML tags.',
    'Do not wrap the response in a code block.',
    'Use exactly the required headings shown below, in exactly this order.',
    'Do not add prose before the first required heading or after the final required section.',
    'Every required section must be present.',
    'If a section does not apply, write a clear placeholder such as "None identified in the transcript.", "Not discussed.", "No explicit action items were provided.", or "No technical details were mentioned."',
    'Base the summary only on transcript content and available metadata. Never invent facts, tools, timestamps, names, commands, URLs, or conclusions.',
    'Clearly label uncertain, unclear, unsupported, incomplete, repetitive, or poor-quality transcript content.',
    'Distinguish facts, claims, opinions, evidence, unsupported points, risks, and recommendations.',
    'Infer timestamps only from transcript flow when explicit timestamps are unavailable; if they cannot be reliably inferred, say so.',
    'Preserve the speaker intent without exaggeration and do not treat promotional claims as proven facts.',
    'Use short paragraphs of one to three sentences, substantive bullets, readable tables only when helpful, and fenced bash code blocks for commands when commands are present.',
    'For ordered lists, use consecutive full decimal markers (for example, 9., 10., 11.); never roll over to a single digit after 9.',
    'Target length by video size: short videos under 10 minutes should be 500-900 words, medium videos 10-30 minutes should be 900-1,500 words, and long technical videos over 30 minutes should be 1,500-2,500 words. Do not pad content to meet word count.',
    'The application saves the generated Markdown content in a .txt file; do not mention or use a .md filename in the summary content.',
    'Deviations from this format are unacceptable.'
  ],
  sections: [
    {
      heading: 'Summary',
      type: 'paragraph',
      instructions: 'Write three to six sentences capturing the video purpose, main argument or conclusion, and most significant points.',
      fallback: 'None identified in the transcript.'
    },
    {
      heading: 'Key Takeaways',
      type: 'bullets',
      instructions: 'Write five to ten substantive bullets. Each bullet must include a specific detail from the transcript.',
      fallback: '- None identified in the transcript.'
    },
    {
      heading: 'Detailed Topic Breakdown',
      type: 'mixed',
      instructions: 'Use three to eight ### topic subheadings. Under each, provide a comprehensive one to three paragraph summary with specific details, examples, context, terminology, and technical specifics.',
      fallback: 'None identified in the transcript.'
    },
    {
      heading: 'Tools, Technologies, and References Mentioned',
      type: 'bullets',
      instructions: 'List tools, technologies, frameworks, products, commands, code snippets, and external references mentioned by name or type.',
      fallback: '- None identified in the transcript.'
    },
    {
      heading: 'Risks, Limitations, and Caveats',
      type: 'bullets',
      instructions: 'List two to eight warnings, limitations, caveats, or risks when applicable.',
      fallback: '- None identified in the transcript.'
    },
    {
      heading: 'Suggested Follow-Up',
      type: 'bullets',
      instructions: 'List two to six recommended next steps, related resources, proposed actions, or investigations when applicable. Mark these as suggestions, not transcript facts.',
      fallback: '- None identified in the transcript.'
    },
    {
      heading: 'Overall Usefulness',
      type: 'bullets',
      instructions: 'Include Usefulness with justification, Technical Depth, Actionability, and Recommended For.',
      fallback: '- Usefulness: Not discussed.\n- Technical Depth: Not discussed.\n- Actionability: Not discussed.\n- Recommended For: Not discussed.'
    }
  ]
});

export async function getSummaryConfig() {
  try {
    const raw = await fs.readFile(config.summaryConfigFilePath, 'utf8');
    return normalizeSummaryConfig(JSON.parse(raw));
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return cloneDefaultConfig();
    }

    throw error;
  }
}

export async function saveSummaryConfig(rawConfig) {
  const normalized = normalizeSummaryConfig(rawConfig);
  await fs.writeFile(config.summaryConfigFilePath, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
  return normalized;
}

export async function resetSummaryConfig() {
  const defaults = cloneDefaultConfig();
  await saveSummaryConfig(defaults);
  return defaults;
}

export function cloneDefaultConfig() {
  return JSON.parse(JSON.stringify(DEFAULT_SUMMARY_CONFIG));
}

export function normalizeSummaryConfig(rawConfig = {}) {
  const systemPrompt = String(rawConfig.systemPrompt || DEFAULT_SUMMARY_CONFIG.systemPrompt).trim();
  const documentTitle = Object.hasOwn(rawConfig, 'documentTitle')
    ? String(rawConfig.documentTitle || '').trim()
    : DEFAULT_SUMMARY_CONFIG.documentTitle;
  const llmProvider = normalizeProvider(rawConfig.llmProvider);
  const llmBaseUrl = normalizeBaseUrl(rawConfig.llmBaseUrl || DEFAULT_SUMMARY_CONFIG.llmBaseUrl);
  const llmApiKey = String(rawConfig.llmApiKey || '').trim();
  const llmModel = String(rawConfig.llmModel || DEFAULT_SUMMARY_CONFIG.llmModel).trim();
  const openaiModel = String(rawConfig.openaiModel || DEFAULT_SUMMARY_CONFIG.openaiModel).trim();
  const openaiReasoningEffort = normalizeEffort(
    rawConfig.openaiReasoningEffort,
    DEFAULT_SUMMARY_CONFIG.openaiReasoningEffort,
    'OpenAI reasoning effort'
  );
  const strictRules = normalizeStrictRules(rawConfig.strictRules);
  const sections = normalizeSections(rawConfig.sections);

  if (!systemPrompt) {
    throw new Error('System prompt cannot be empty.');
  }

  if (!llmModel) {
    throw new Error('OpenAI-compatible model cannot be empty.');
  }

  if (!openaiModel) {
    throw new Error('OpenAI model cannot be empty.');
  }

  if (sections.length === 0) {
    throw new Error('At least one output section is required.');
  }

  return {
    documentTitle,
    llmProvider,
    llmBaseUrl,
    llmApiKey,
    llmModel,
    openaiModel,
    openaiReasoningEffort,
    systemPrompt,
    strictRules,
    sections
  };
}

function normalizeProvider(value) {
  const provider = String(value || DEFAULT_SUMMARY_CONFIG.llmProvider).trim().toLowerCase();

  if (!['compatible', 'openai', 'anthropic'].includes(provider)) {
    throw new Error('LLM provider must be OpenAI-compatible, OpenAI account, or Anthropic account.');
  }

  return provider;
}

function normalizeEffort(value, fallback, label) {
  const effort = String(value || fallback).trim().toLowerCase();

  if (!['low', 'medium', 'high', 'xhigh', 'max'].includes(effort)) {
    throw new Error(`${label} must be low, medium, high, xhigh, or max.`);
  }

  return effort;
}

function normalizeBaseUrl(rawBaseUrl) {
  const baseUrl = String(rawBaseUrl || '').trim().replace(/\/+$/, '');

  if (!baseUrl) {
    throw new Error('LLM base URL cannot be empty.');
  }

  try {
    const parsed = new URL(baseUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('LLM base URL must use http or https.');
    }
  } catch {
    throw new Error('LLM base URL must be a valid URL.');
  }

  return baseUrl;
}

function normalizeStrictRules(rawRules) {
  const rules = Array.isArray(rawRules)
    ? rawRules
    : String(rawRules || '').split(/\r?\n/);

  const normalized = rules.map((rule) => String(rule).trim()).filter(Boolean);
  return normalized.length > 0 ? normalized : [...DEFAULT_SUMMARY_CONFIG.strictRules];
}

function normalizeSections(rawSections) {
  if (!Array.isArray(rawSections)) {
    return cloneDefaultConfig().sections;
  }

  return rawSections.map((section, index) => normalizeSection(section, index));
}

function normalizeSection(section, index) {
  const heading = String(section?.heading || '').trim();
  const type = String(section?.type || 'bullets').trim().toLowerCase();
  const instructions = String(section?.instructions || '').trim();

  if (!heading) {
    throw new Error(`Output section ${index + 1} is missing a heading.`);
  }

  if (!['bullets', 'paragraph', 'mixed', 'table'].includes(type)) {
    throw new Error(`Output section "${heading}" must use type "bullets", "paragraph", "mixed", or "table".`);
  }

  if (type === 'table') {
    const columns = Array.isArray(section.columns)
      ? section.columns.map((column) => String(column).trim()).filter(Boolean)
      : [];

    if (columns.length < 2) {
      throw new Error(`Table section "${heading}" must define at least two columns.`);
    }

    return {
      heading,
      type,
      columns,
      instructions,
      fallbackRow: normalizeFallbackRow(section.fallbackRow, columns)
    };
  }

  return {
    heading,
    type,
    instructions,
    fallback: String(section?.fallback || '- None identified.').trim() || '- None identified.'
  };
}

function normalizeFallbackRow(rawRow, columns) {
  const row = Array.isArray(rawRow)
    ? rawRow.map((cell) => String(cell).trim())
    : [];

  return columns.map((_, index) => row[index] || 'None identified');
}
