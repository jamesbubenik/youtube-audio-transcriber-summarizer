import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { config } from '../config.js';
import { cloneDefaultConfig, normalizeSummaryConfig } from './summaryConfigService.js';

export const DEFAULT_OUTPUT_TEMPLATE_ID = 'default';
export const DEFAULT_OUTPUT_TEMPLATE_NAME = 'Default';

export async function listOutputTemplates() {
  const saved = await readSavedTemplates();
  return [createDefaultOutputTemplate(), ...saved];
}

export async function resolveOutputTemplate(templateId = DEFAULT_OUTPUT_TEMPLATE_ID) {
  const id = normalizeTemplateId(templateId);
  if (id === DEFAULT_OUTPUT_TEMPLATE_ID) {
    return outputFields(cloneDefaultConfig());
  }

  const template = (await readSavedTemplates()).find((item) => item.id === id);
  if (!template) {
    throw new Error('The selected output template no longer exists.');
  }

  return outputFields(template);
}

export async function createOutputTemplate(rawTemplate) {
  const templates = await readSavedTemplates();
  const name = normalizeTemplateName(rawTemplate?.name);
  assertUniqueName(templates, name);
  const now = new Date().toISOString();
  const template = {
    id: crypto.randomUUID(),
    name,
    ...normalizeOutputFields(rawTemplate),
    createdAt: now,
    updatedAt: now
  };
  await writeSavedTemplates([...templates, template]);
  return template;
}

export async function updateOutputTemplate(templateId, rawTemplate) {
  const id = normalizeTemplateId(templateId);
  if (id === DEFAULT_OUTPUT_TEMPLATE_ID) {
    throw new Error('The Default output template cannot be changed.');
  }

  const templates = await readSavedTemplates();
  const index = templates.findIndex((item) => item.id === id);
  if (index < 0) {
    throw new Error('Output template not found.');
  }

  const name = normalizeTemplateName(rawTemplate?.name);
  assertUniqueName(templates, name, id);
  const updated = {
    ...templates[index],
    name,
    ...normalizeOutputFields(rawTemplate),
    updatedAt: new Date().toISOString()
  };
  templates[index] = updated;
  await writeSavedTemplates(templates);
  return updated;
}

export async function deleteOutputTemplate(templateId) {
  const id = normalizeTemplateId(templateId);
  if (id === DEFAULT_OUTPUT_TEMPLATE_ID) {
    throw new Error('The Default output template cannot be deleted.');
  }

  const templates = await readSavedTemplates();
  const template = templates.find((item) => item.id === id);
  if (!template) {
    return null;
  }
  await writeSavedTemplates(templates.filter((item) => item.id !== id));
  return template;
}

export function normalizeOutputFields(rawTemplate = {}) {
  return outputFields(normalizeSummaryConfig(rawTemplate));
}

function outputFields(value) {
  return {
    systemPrompt: value.systemPrompt,
    strictRules: structuredClone(value.strictRules),
    sections: structuredClone(value.sections)
  };
}

export function createDefaultOutputTemplate() {
  return {
    id: DEFAULT_OUTPUT_TEMPLATE_ID,
    name: DEFAULT_OUTPUT_TEMPLATE_NAME,
    isDefault: true,
    ...outputFields(cloneDefaultConfig())
  };
}

async function readSavedTemplates() {
  try {
    const raw = JSON.parse(await fs.readFile(config.outputTemplatesFilePath, 'utf8'));
    if (!Array.isArray(raw)) {
      throw new Error('Saved output templates must be a JSON array.');
    }
    return raw
      .map(normalizeStoredTemplate)
      .filter((template) => template.id !== DEFAULT_OUTPUT_TEMPLATE_ID);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

function normalizeStoredTemplate(template) {
  return {
    id: normalizeTemplateId(template?.id),
    name: normalizeTemplateName(template?.name, true),
    ...normalizeOutputFields(template),
    createdAt: String(template?.createdAt || ''),
    updatedAt: String(template?.updatedAt || '')
  };
}

async function writeSavedTemplates(templates) {
  await fs.writeFile(
    config.outputTemplatesFilePath,
    `${JSON.stringify(templates, null, 2)}\n`,
    'utf8'
  );
}

function normalizeTemplateId(value) {
  return String(value || DEFAULT_OUTPUT_TEMPLATE_ID).trim();
}

function normalizeTemplateName(value, allowReserved = false) {
  const name = String(value || '').trim();
  if (!name) {
    throw new Error('Template name is required.');
  }
  if (name.length > 80) {
    throw new Error('Template name must be 80 characters or fewer.');
  }
  if (!allowReserved && name.toLocaleLowerCase() === DEFAULT_OUTPUT_TEMPLATE_NAME.toLocaleLowerCase()) {
    throw new Error(`The name "${DEFAULT_OUTPUT_TEMPLATE_NAME}" is reserved for the built-in template.`);
  }
  return name;
}

function assertUniqueName(templates, name, ignoredId = '') {
  const duplicate = templates.some((template) => (
    template.id !== ignoredId && template.name.toLocaleLowerCase() === name.toLocaleLowerCase()
  ));
  if (duplicate) {
    throw new Error(`An output template named "${name}" already exists.`);
  }
}
