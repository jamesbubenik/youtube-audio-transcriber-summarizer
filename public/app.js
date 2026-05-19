import { marked } from '/vendor/marked.esm.js';
import DOMPurify from '/vendor/purify.es.mjs';

const form = document.querySelector('#process-form');
const appShell = document.querySelector('.app-shell');
const navToggleButton = document.querySelector('#nav-toggle');
const urlInput = document.querySelector('#youtube-url');
const processButton = document.querySelector('#process-button');
const urlOverlay = document.querySelector('#url-overlay');
const urlOverlayForm = document.querySelector('#url-overlay-form');
const urlSubmitButton = document.querySelector('#url-submit-button');
const urlCancelButton = document.querySelector('#url-cancel-button');
const errorPanel = document.querySelector('#error-panel');
const errorMessage = document.querySelector('#error-message');
const summaryTitle = document.querySelector('#summary-title');
const summaryChannel = document.querySelector('#summary-channel');
const summaryOutput = document.querySelector('#summary-output');
const transcriptionOutput = document.querySelector('#transcription-output');
const statusOverlay = document.querySelector('#status-overlay');
const historyTree = document.querySelector('#history-tree');
const filterFavoritesButton = document.querySelector('#filter-favorites');
const searchHistoryButton = document.querySelector('#search-history');
const searchOverlay = document.querySelector('#search-overlay');
const searchForm = document.querySelector('#search-form');
const searchInput = document.querySelector('#history-search-input');
const searchSubmitButton = document.querySelector('#history-search-submit');
const searchClearButton = document.querySelector('#history-search-clear');
const searchCancelButton = document.querySelector('#history-search-cancel');
const searchStatus = document.querySelector('#search-status');
const showConfigButton = document.querySelector('#show-config');
const showProcessorButton = document.querySelector('#show-processor');
const copyGeneratedTextButton = document.querySelector('#copy-generated-text');
const refreshGeneratedTextButton = document.querySelector('#refresh-generated-text');
const saveTranscriptionButton = document.querySelector('#save-transcription');
const playYoutubeButton = document.querySelector('#play-youtube');
const playMp3Button = document.querySelector('#play-mp3');
const mediaOverlay = document.querySelector('#media-overlay');
const mediaTitle = document.querySelector('#media-title');
const mediaBody = document.querySelector('#media-body');
const mediaCloseButton = document.querySelector('#media-close');
const mediaTranscriptToggle = document.querySelector('#media-transcript-toggle');
const mediaTranscript = document.querySelector('#media-transcript');
const processorView = document.querySelector('#processor-view');
const configView = document.querySelector('#config-view');
const llmBaseUrlInput = document.querySelector('#llm-base-url');
const llmApiKeyInput = document.querySelector('#llm-api-key');
const llmModelSelect = document.querySelector('#llm-model');
const loadModelsButton = document.querySelector('#load-models');
const systemPromptInput = document.querySelector('#system-prompt');
const strictRulesInput = document.querySelector('#strict-rules');
const outputSectionsInput = document.querySelector('#output-sections');
const saveConfigButton = document.querySelector('#save-config');
const resetConfigButton = document.querySelector('#reset-config');
const configStatus = document.querySelector('#config-status');
const tabButtons = document.querySelectorAll('.tab-button');

const stages = ['metadata', 'download', 'transcribe', 'summarize', 'complete'];
const timedStages = new Set(['metadata', 'download', 'transcribe', 'summarize']);
marked.use({
  async: false,
  breaks: true,
  gfm: true
});

let historyEntries = [];
let selectedHistoryId = null;
let activeResult = null;
let showFavoritesOnly = false;
let activeSearchQuery = '';
let searchResultIds = null;
let activeGeneratedTab = 'summary';
let activeSummaryText = '';
let activeTranscriptionText = '';
let activeStage = 'waiting';
let activeStageStartedAt = null;
const stageElapsedSeconds = {};
let defaultSummaryConfig = null;

initializeStatusItems();
initializeNavigationState();

function initializeStatusItems() {
  document.querySelectorAll('#status-list li').forEach((item) => {
    const label = item.textContent.trim();
    item.textContent = '';

    const labelSpan = document.createElement('span');
    labelSpan.className = 'status-label';
    labelSpan.textContent = label;

    const elapsedSpan = document.createElement('span');
    elapsedSpan.className = 'status-elapsed';

    item.append(labelSpan, elapsedSpan);
  });
}

function initializeNavigationState() {
  const isCollapsed = localStorage.getItem('historyNavCollapsed') === 'true';
  setNavigationCollapsed(isCollapsed);
}

function setNavigationCollapsed(isCollapsed) {
  appShell.classList.toggle('nav-collapsed', isCollapsed);
  navToggleButton.setAttribute('aria-expanded', String(!isCollapsed));
  navToggleButton.setAttribute('aria-label', isCollapsed ? 'Show navigation' : 'Hide navigation');
  navToggleButton.title = isCollapsed ? 'Show navigation' : 'Hide navigation';
  localStorage.setItem('historyNavCollapsed', String(isCollapsed));
}

function setStage(nextStage, stageStartedAt) {
  if (nextStage !== activeStage && timedStages.has(activeStage) && activeStageStartedAt) {
    stageElapsedSeconds[activeStage] = elapsedSeconds(activeStageStartedAt);
  }

  if (nextStage !== activeStage) {
    activeStage = nextStage;
    activeStageStartedAt = timedStages.has(nextStage)
      ? new Date(stageStartedAt || Date.now())
      : null;
  } else if (timedStages.has(nextStage) && stageStartedAt) {
    activeStageStartedAt = new Date(stageStartedAt);
  }

  const activeIndex = stages.indexOf(nextStage);

  document.querySelectorAll('#status-list li').forEach((item) => {
    const itemIndex = stages.indexOf(item.dataset.stage);
    item.classList.toggle('active', item.dataset.stage === nextStage);
    item.classList.toggle('done', activeIndex > itemIndex);
    item.classList.toggle('in-progress', item.dataset.stage === nextStage && timedStages.has(nextStage));
  });

  updateStatusElapsed();
}

function updateStatusElapsed() {
  document.querySelectorAll('#status-list li').forEach((item) => {
    const elapsed = item.querySelector('.status-elapsed');
    if (!elapsed) {
      return;
    }

    const stage = item.dataset.stage;
    if (!timedStages.has(stage)) {
      elapsed.textContent = '';
      return;
    }

    if (stage === activeStage && activeStageStartedAt) {
      elapsed.textContent = `${elapsedSeconds(activeStageStartedAt)}s`;
      return;
    }

    elapsed.textContent = Number.isFinite(stageElapsedSeconds[stage])
      ? `${stageElapsedSeconds[stage]}s`
      : '';
  });
}

function elapsedSeconds(startedAt) {
  return Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000));
}

function resetResults() {
  Object.keys(stageElapsedSeconds).forEach((stage) => {
    delete stageElapsedSeconds[stage];
  });
  activeResult = null;
  activeSummaryText = '';
  activeTranscriptionText = '';
  summaryTitle.textContent = 'No video selected';
  summaryChannel.textContent = '';
  renderMarkdown(summaryOutput, 'No summary generated yet.');
  transcriptionOutput.value = 'No transcription loaded yet.';
  errorPanel.hidden = true;
  errorMessage.textContent = '';
  setActiveTab('summary');
}

function showError(message) {
  hideStatusOverlay();
  setStage('waiting');
  errorMessage.textContent = message;
  errorPanel.hidden = false;
}

function setLoading(isLoading) {
  processButton.disabled = isLoading;
  urlInput.disabled = isLoading;
  urlSubmitButton.disabled = isLoading;
  urlCancelButton.disabled = isLoading;
  searchSubmitButton.disabled = isLoading;
  refreshGeneratedTextButton.disabled = isLoading;
  saveTranscriptionButton.disabled = isLoading;
  playYoutubeButton.disabled = isLoading;
  playMp3Button.disabled = isLoading;
  processButton.textContent = isLoading ? 'Processing...' : 'Process Video';
  urlSubmitButton.textContent = isLoading ? 'Processing...' : 'Process Video';
}

function showStatusOverlay() {
  statusOverlay.hidden = false;
}

function hideStatusOverlay() {
  statusOverlay.hidden = true;
}

function showUrlOverlay(pastedUrl = '') {
  if (pastedUrl) {
    urlInput.value = pastedUrl.trim();
  }

  urlOverlay.hidden = false;
  window.setTimeout(() => {
    urlInput.focus();
    urlInput.select();
  }, 0);
}

function hideUrlOverlay() {
  urlOverlay.hidden = true;
}

function showSearchOverlay() {
  searchOverlay.hidden = false;
  searchInput.value = activeSearchQuery;
  searchStatus.textContent = activeSearchQuery
    ? `Current search: "${activeSearchQuery}"`
    : '';
  window.setTimeout(() => {
    searchInput.focus();
    searchInput.select();
  }, 0);
}

function hideSearchOverlay() {
  searchOverlay.hidden = true;
}

async function applyHistorySearch(query) {
  const normalizedQuery = query.trim().toLowerCase();
  activeSearchQuery = query.trim();

  if (!normalizedQuery) {
    searchResultIds = null;
    searchHistoryButton.classList.remove('active');
    searchHistoryButton.setAttribute('aria-pressed', 'false');
    searchStatus.textContent = '';
    renderHistoryTree();
    return;
  }

  searchSubmitButton.disabled = true;
  searchStatus.textContent = 'Searching history...';

  try {
    const matches = await Promise.all(historyEntries.map(async (entry) => {
      const searchableSummary = [
        entry.videoTitle,
        entry.channelName,
        entry.url
      ].join('\n').toLowerCase();

      if (searchableSummary.includes(normalizedQuery)) {
        return entry.id;
      }

      const fullEntry = await fetchHistoryEntryContent(entry.id);
      const searchableContent = [
        fullEntry.summary,
        fullEntry.transcription
      ].join('\n').toLowerCase();

      return searchableContent.includes(normalizedQuery) ? entry.id : null;
    }));

    searchResultIds = new Set(matches.filter(Boolean));
    searchHistoryButton.classList.add('active');
    searchHistoryButton.setAttribute('aria-pressed', 'true');
    searchStatus.textContent = `${searchResultIds.size} result${searchResultIds.size === 1 ? '' : 's'} found.`;
    renderHistoryTree();
  } finally {
    searchSubmitButton.disabled = false;
  }
}

function clearHistorySearch() {
  activeSearchQuery = '';
  searchResultIds = null;
  searchInput.value = '';
  searchStatus.textContent = '';
  searchHistoryButton.classList.remove('active');
  searchHistoryButton.setAttribute('aria-pressed', 'false');
  renderHistoryTree();
}

async function fetchHistoryEntryContent(id) {
  const response = await fetch(`/api/history/${encodeURIComponent(id)}`);
  const data = await response.json().catch(() => ({}));

  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Could not search history entry content.');
  }

  return data.entry;
}

function showMediaOverlay(kind) {
  if (!activeResult) {
    showError('Select a history item before opening media.');
    return;
  }

  mediaBody.textContent = '';
  mediaTranscript.hidden = true;
  mediaTranscript.textContent = activeTranscriptionText || 'No transcription loaded yet.';
  mediaTranscriptToggle.textContent = 'Show Transcription';
  mediaTranscriptToggle.setAttribute('aria-expanded', 'false');
  mediaTranscriptToggle.hidden = !activeTranscriptionText;

  if (kind === 'youtube') {
    const embedUrl = toYoutubeEmbedUrl(activeResult.url);
    if (!embedUrl) {
      showError('Could not create a playable YouTube embed for this URL.');
      return;
    }

    mediaTitle.textContent = 'YouTube Video';
    const iframe = document.createElement('iframe');
    iframe.src = embedUrl;
    iframe.title = activeResult.videoTitle || 'YouTube video';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    mediaBody.append(iframe);
  } else if (kind === 'mp3') {
    const mp3Url = activeResult.files?.mp3?.url;
    if (!mp3Url) {
      showError('No MP3 file is available for this history item.');
      return;
    }

    mediaTitle.textContent = 'MP3 Audio';
    const audio = document.createElement('audio');
    audio.src = mp3Url;
    audio.controls = true;
    audio.autoplay = true;
    mediaBody.append(audio);
  }

  mediaOverlay.hidden = false;
}

function hideMediaOverlay() {
  mediaOverlay.hidden = true;
  mediaBody.textContent = '';
  mediaTranscript.hidden = true;
  mediaTranscript.textContent = '';
  mediaTranscriptToggle.hidden = false;
  mediaTranscriptToggle.textContent = 'Show Transcription';
  mediaTranscriptToggle.setAttribute('aria-expanded', 'false');
}

function toggleMediaTranscript() {
  const isHidden = mediaTranscript.hidden;
  mediaTranscript.hidden = !isHidden;
  mediaTranscriptToggle.textContent = isHidden ? 'Hide Transcription' : 'Show Transcription';
  mediaTranscriptToggle.setAttribute('aria-expanded', String(isHidden));
}

function showProcessorView() {
  processorView.hidden = false;
  configView.hidden = true;
}

async function showConfigView() {
  processorView.hidden = true;
  configView.hidden = false;
  await loadSummaryConfig();
}

function displayResult(result) {
  activeResult = result;
  selectedHistoryId = result.id;
  activeSummaryText = result.summary || '';
  activeTranscriptionText = result.transcription || '';
  summaryTitle.textContent = result.videoTitle || 'Untitled video';
  summaryChannel.textContent = result.channelName || '';
  renderMarkdown(summaryOutput, activeSummaryText || 'No summary generated yet.');
  transcriptionOutput.value = activeTranscriptionText || 'No transcription loaded yet.';
  setStage('complete');
  renderHistoryTree();
}

function setActiveTab(tabName) {
  activeGeneratedTab = tabName;
  tabButtons.forEach((button) => {
    const isActive = button.dataset.tab === tabName;
    button.classList.toggle('active', isActive);
    button.setAttribute('aria-selected', String(isActive));
  });

  summaryOutput.hidden = tabName !== 'summary';
  transcriptionOutput.hidden = tabName !== 'transcription';
  saveTranscriptionButton.hidden = tabName !== 'transcription';
}

async function copyActiveGeneratedText() {
  const text = activeGeneratedTab === 'summary'
    ? activeSummaryText
    : activeTranscriptionText;

  if (!text || text.startsWith('No ')) {
    return;
  }

  await navigator.clipboard.writeText(buildCopyText(text));
  copyGeneratedTextButton.classList.add('copied');
  copyGeneratedTextButton.title = 'Copied';
  copyGeneratedTextButton.setAttribute('aria-label', 'Copied');
  window.setTimeout(() => {
    copyGeneratedTextButton.classList.remove('copied');
    copyGeneratedTextButton.title = 'Copy active text';
    copyGeneratedTextButton.setAttribute('aria-label', 'Copy active text');
  }, 1200);
}

async function refreshActiveGeneratedText() {
  if (!selectedHistoryId) {
    showError('Select a history item before refreshing generated text.');
    return;
  }

  const mode = activeGeneratedTab === 'summary' ? 'summary' : 'transcription';
  const confirmed = window.confirm(
    mode === 'summary'
      ? 'Regenerate the summary from the existing transcription?'
      : 'Redo the transcription from the existing MP3, then regenerate the summary?'
  );

  if (!confirmed) {
    return;
  }

  showStatusOverlay();
  setLoading(true);
  setStage(mode === 'summary' ? 'summarize' : 'transcribe');
  errorPanel.hidden = true;
  errorMessage.textContent = '';

  try {
    const endpoint = mode === 'summary'
      ? `/api/history/${encodeURIComponent(selectedHistoryId)}/refresh-summary`
      : `/api/history/${encodeURIComponent(selectedHistoryId)}/refresh-transcription`;
    const response = await fetch(endpoint, {
      method: 'POST'
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not start refresh.');
    }

    const result = await pollJob(data.jobId);
    displayResult(result);
    setActiveTab(mode === 'summary' ? 'summary' : 'transcription');
    hideStatusOverlay();
    await loadHistory();
  } catch (error) {
    showError(error.message);
  } finally {
    setLoading(false);
  }
}

function buildCopyText(text) {
  const title = summaryTitle.textContent.trim();
  const channel = summaryChannel.textContent.trim();
  const headers = [];

  if (title && title !== 'No video selected') {
    headers.push(`# VIDEO TITLE: ${title}`);
  }

  if (channel) {
    headers.push(`## CHANNEL NAME: ${channel}`);
  }

  return [...headers, text.trim()].filter(Boolean).join('\n\n');
}

async function saveTranscriptionEdits() {
  if (!selectedHistoryId) {
    showError('Select a history item before saving transcription changes.');
    return;
  }

  const transcription = transcriptionOutput.value;
  saveTranscriptionButton.disabled = true;
  saveTranscriptionButton.classList.add('saving');

  try {
    const response = await fetch(`/api/history/${encodeURIComponent(selectedHistoryId)}/transcription`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ transcription })
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not save transcription.');
    }

    displayResult(data.entry);
    setActiveTab('transcription');
    await loadHistory();
    saveTranscriptionButton.classList.add('saved');
    window.setTimeout(() => {
      saveTranscriptionButton.classList.remove('saved');
    }, 1200);
  } catch (error) {
    showError(error.message);
  } finally {
    saveTranscriptionButton.disabled = false;
    saveTranscriptionButton.classList.remove('saving');
  }
}

function renderMarkdown(container, markdown) {
  const html = marked.parse(String(markdown || ''));
  container.innerHTML = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true }
  });
}

function toYoutubeEmbedUrl(url) {
  try {
    const parsed = new URL(url);
    let videoId = '';

    if (parsed.hostname.includes('youtu.be')) {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (parsed.hostname.includes('youtube.com')) {
      videoId = parsed.searchParams.get('v') || '';
      if (!videoId && parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.split('/').filter(Boolean)[1] || '';
      }
      if (!videoId && parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/').filter(Boolean)[1] || '';
      }
    }

    return videoId ? `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1` : '';
  } catch {
    return '';
  }
}

async function submitProcess({ overwrite = false } = {}) {
  resetResults();
  hideUrlOverlay();
  showStatusOverlay();
  setLoading(true);
  setStage('metadata');

  try {
    const response = await fetch('/api/process', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ url: urlInput.value.trim(), overwrite })
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 409 && data.duplicate) {
      const confirmed = window.confirm(
        `"${data.existing?.videoTitle || 'This video'}" has already been processed. Overwrite the existing files and process it again?`
      );

      if (confirmed) {
        return submitProcess({ overwrite: true });
      }

      if (data.existing) {
        displayResult(data.existing);
      }
      hideStatusOverlay();
      return;
    }

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'The video could not be processed.');
    }

    if (!data.jobId) {
      throw new Error('The server did not return a processing job.');
    }

    const result = await pollJob(data.jobId);
    displayResult(result);
    hideStatusOverlay();
    await loadHistory();
  } catch (error) {
    showError(error.message);
  } finally {
    setLoading(false);
  }
}

async function pollJob(jobId) {
  while (true) {
    const response = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not read processing status.');
    }

    const { job } = data;
    setStage(job.stage, job.updatedAt);

    if (job.status === 'complete') {
      return job.result;
    }

    if (job.status === 'error') {
      throw new Error(job.error || 'The video could not be processed.');
    }

    await wait(1000);
  }
}

function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function loadHistory() {
  const response = await fetch('/api/history');
  const data = await response.json();
  historyEntries = data.entries || [];

  if (!selectedHistoryId && historyEntries.length > 0) {
    await loadHistoryEntry(historyEntries[0].id);
    return;
  }

  renderHistoryTree();
}

async function loadSummaryConfig() {
  setConfigStatus('Loading configuration...', false);
  const response = await fetch('/api/config');
  const data = await response.json().catch(() => ({}));

  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Could not load summarization configuration.');
  }

  defaultSummaryConfig = data.defaults;
  populateConfigForm(data.config);
  setConfigStatus('', false);
}

function populateConfigForm(config) {
  llmBaseUrlInput.value = config.llmBaseUrl || '';
  llmApiKeyInput.value = config.llmApiKey || '';
  setModelOptions(config.llmModel || '', [config.llmModel].filter(Boolean));
  systemPromptInput.value = config.systemPrompt || '';
  strictRulesInput.value = (config.strictRules || []).join('\n');
  outputSectionsInput.value = JSON.stringify(config.sections || [], null, 2);
}

function setModelOptions(selectedModel, models = []) {
  const uniqueModels = [...new Set([selectedModel, ...models].filter(Boolean))];
  llmModelSelect.textContent = '';

  if (uniqueModels.length === 0) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = 'Load models...';
    llmModelSelect.append(option);
    return;
  }

  uniqueModels.forEach((model) => {
    const option = document.createElement('option');
    option.value = model;
    option.textContent = model;
    option.selected = model === selectedModel;
    llmModelSelect.append(option);
  });
}

async function loadLlmModels() {
  try {
    setConfigStatus('Loading models...', false);
    loadModelsButton.disabled = true;
    const response = await fetch('/api/config/models', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        llmBaseUrl: llmBaseUrlInput.value,
        llmApiKey: llmApiKeyInput.value
      })
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not load models.');
    }

    const selectedModel = data.models.includes(llmModelSelect.value)
      ? llmModelSelect.value
      : data.models[0] || llmModelSelect.value;
    setModelOptions(selectedModel, data.models);
    setConfigStatus(`${data.models.length} model${data.models.length === 1 ? '' : 's'} loaded.`, false);
  } catch (error) {
    setConfigStatus(error.message, true);
  } finally {
    loadModelsButton.disabled = false;
  }
}

async function saveSummaryConfig() {
  try {
    setConfigStatus('Saving configuration...', false);
    const sections = JSON.parse(outputSectionsInput.value);
    const response = await fetch('/api/config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        documentTitle: '',
        llmBaseUrl: llmBaseUrlInput.value,
        llmApiKey: llmApiKeyInput.value,
        llmModel: llmModelSelect.value,
        systemPrompt: systemPromptInput.value,
        strictRules: strictRulesInput.value.split(/\r?\n/).map((rule) => rule.trim()).filter(Boolean),
        sections
      })
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not save summarization configuration.');
    }

    populateConfigForm(data.config);
    setConfigStatus(buildConfigSavedMessage(data.unload, data.load), hasConfigModelChangeError(data));
  } catch (error) {
    setConfigStatus(error.message, true);
  }
}

function buildConfigSavedMessage(unload, load) {
  const messages = ['Configuration saved.'];

  if (unload?.attempted) {
    messages.push(
      unload.success
        ? `Previous model unloaded: ${unload.model}.`
        : `Previous model could not be unloaded: ${unload.error || unload.model}.`
    );
  }

  if (load?.attempted) {
    messages.push(
      load.success
        ? `New model loaded: ${load.model}.`
        : `New model could not be loaded: ${load.error || load.model}.`
    );
  } else if (load?.skipped) {
    messages.push(load.error);
  }

  return messages.filter(Boolean).join(' ');
}

function hasConfigModelChangeError(data) {
  return Boolean(
    (data.unload?.attempted && !data.unload.success) ||
    (data.load?.attempted && !data.load.success) ||
    data.load?.skipped
  );
}

async function resetSummaryConfig() {
  const confirmed = window.confirm('Reset the summarization prompt and output structure to the default configuration?');

  if (!confirmed) {
    return;
  }

  try {
    setConfigStatus('Resetting configuration...', false);
    const response = await fetch('/api/config/reset', {
      method: 'POST'
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not reset summarization configuration.');
    }

    populateConfigForm(data.config || defaultSummaryConfig);
    setConfigStatus('Default configuration restored.', false);
  } catch (error) {
    setConfigStatus(error.message, true);
  }
}

function setConfigStatus(message, isError) {
  configStatus.textContent = message;
  configStatus.classList.toggle('error', Boolean(isError));
}

function renderHistoryTree() {
  historyTree.textContent = '';
  filterFavoritesButton.classList.toggle('active', showFavoritesOnly);
  filterFavoritesButton.setAttribute('aria-pressed', String(showFavoritesOnly));
  searchHistoryButton.classList.toggle('active', Boolean(activeSearchQuery));
  searchHistoryButton.setAttribute('aria-pressed', String(Boolean(activeSearchQuery)));

  let visibleEntries = showFavoritesOnly
    ? historyEntries.filter((entry) => entry.favorite)
    : historyEntries;

  if (searchResultIds) {
    visibleEntries = visibleEntries.filter((entry) => searchResultIds.has(entry.id));
  }

  if (visibleEntries.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = activeSearchQuery
      ? 'No matching history items.'
      : showFavoritesOnly
      ? 'No favorites yet.'
      : 'No processed videos yet.';
    historyTree.append(empty);
    return;
  }

  const grouped = groupByDate(visibleEntries);
  const root = document.createElement('ul');
  root.className = 'tree-root';

  Object.entries(grouped).forEach(([dateLabel, entries]) => {
    const dateItem = document.createElement('li');
    dateItem.className = 'tree-date';
    dateItem.textContent = dateLabel;

    const childList = document.createElement('ul');
    childList.className = 'tree-items';

    entries.forEach((entry) => {
      const item = document.createElement('li');
      const row = document.createElement('div');
      row.className = 'tree-result-row';

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tree-result';
      button.classList.toggle('active', entry.id === selectedHistoryId);

      const title = document.createElement('span');
      title.className = 'tree-result-title';
      title.textContent = entry.videoTitle || entry.url;
      button.append(title);

      if (entry.channelName) {
        const channel = document.createElement('span');
        channel.className = 'tree-result-channel';
        channel.textContent = entry.channelName;
        button.append(channel);
      }

      button.addEventListener('click', () => loadHistoryEntry(entry.id));

      const actions = document.createElement('div');
      actions.className = 'tree-row-actions';

      const favoriteButton = document.createElement('button');
      favoriteButton.type = 'button';
      favoriteButton.className = 'tree-favorite';
      favoriteButton.classList.toggle('active', Boolean(entry.favorite));
      favoriteButton.title = entry.favorite ? 'Remove favorite' : 'Add favorite';
      favoriteButton.setAttribute('aria-label', `${entry.favorite ? 'Remove favorite from' : 'Add favorite to'} ${entry.videoTitle || entry.url}`);
      favoriteButton.innerHTML = `
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8-5.3-2.8-5.3 2.8 1-5.8-4.2-4.1 5.9-.9L12 3.5z"></path>
        </svg>
      `;
      favoriteButton.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleFavorite(entry);
      });

      const deleteButton = document.createElement('button');
      deleteButton.type = 'button';
      deleteButton.className = 'tree-delete';
      deleteButton.title = 'Delete result and generated files';
      deleteButton.setAttribute('aria-label', `Delete ${entry.videoTitle || entry.url}`);
      deleteButton.innerHTML = `
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path d="M3 6h18"></path>
          <path d="M8 6V4h8v2"></path>
          <path d="M6 6l1 15h10l1-15"></path>
          <path d="M10 11v6"></path>
          <path d="M14 11v6"></path>
        </svg>
      `;
      deleteButton.addEventListener('click', (event) => {
        event.stopPropagation();
        deleteHistoryEntry(entry);
      });

      actions.append(favoriteButton, deleteButton);
      row.append(button, actions);
      item.append(row);
      childList.append(item);
    });

    dateItem.append(childList);
    root.append(dateItem);
  });

  historyTree.append(root);
}

async function toggleFavorite(entry) {
  try {
    const response = await fetch(`/api/history/${encodeURIComponent(entry.id)}/favorite`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        favorite: !entry.favorite
      })
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not update favorite.');
    }

    historyEntries = historyEntries.map((historyEntry) => (
      historyEntry.id === entry.id ? data.entry : historyEntry
    ));

    if (selectedHistoryId === entry.id) {
      selectedHistoryId = data.entry.id;
    }

    renderHistoryTree();
  } catch (error) {
    showError(error.message);
  }
}

function groupByDate(entries) {
  return entries.reduce((groups, entry) => {
    const date = new Date(entry.createdAt || entry.timestamp || entry.updatedAt);
    const label = Number.isNaN(date.getTime()) ? 'Unknown Date' : date.toLocaleDateString();
    groups[label] ||= [];
    groups[label].push(entry);
    return groups;
  }, {});
}

async function deleteHistoryEntry(entry) {
  const confirmed = window.confirm(
    `Delete "${entry.videoTitle || entry.url}" and its MP3, transcription, and summary files?`
  );

  if (!confirmed) {
    return;
  }

  try {
    const response = await fetch(`/api/history/${encodeURIComponent(entry.id)}`, {
      method: 'DELETE'
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not delete history entry.');
    }

    if (selectedHistoryId === entry.id) {
      selectedHistoryId = null;
      resetResults();
      setStage('waiting');
      hideStatusOverlay();
    }

    await loadHistory();
  } catch (error) {
    showError(error.message);
  }
}

async function loadHistoryEntry(id) {
  try {
    showProcessorView();
    const response = await fetch(`/api/history/${encodeURIComponent(id)}`);
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not load history entry.');
    }

    displayResult(data.entry);
    errorPanel.hidden = true;
  } catch (error) {
    showError(error.message);
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  showUrlOverlay();
});

navToggleButton.addEventListener('click', () => {
  setNavigationCollapsed(!appShell.classList.contains('nav-collapsed'));
});

urlOverlayForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitProcess();
});

urlCancelButton.addEventListener('click', hideUrlOverlay);
urlOverlay.addEventListener('click', (event) => {
  if (event.target === urlOverlay) {
    hideUrlOverlay();
  }
});

searchHistoryButton.addEventListener('click', showSearchOverlay);
searchForm.addEventListener('submit', (event) => {
  event.preventDefault();
  applyHistorySearch(searchInput.value)
    .then(hideSearchOverlay)
    .catch((error) => {
      searchStatus.textContent = error.message;
      showError(error.message);
    });
});
searchClearButton.addEventListener('click', () => {
  clearHistorySearch();
  hideSearchOverlay();
});
searchCancelButton.addEventListener('click', hideSearchOverlay);
searchOverlay.addEventListener('click', (event) => {
  if (event.target === searchOverlay) {
    hideSearchOverlay();
  }
});

mediaCloseButton.addEventListener('click', hideMediaOverlay);
mediaTranscriptToggle.addEventListener('click', toggleMediaTranscript);
mediaOverlay.addEventListener('click', (event) => {
  if (event.target === mediaOverlay) {
    hideMediaOverlay();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !urlOverlay.hidden) {
    hideUrlOverlay();
  }
  if (event.key === 'Escape' && !searchOverlay.hidden) {
    hideSearchOverlay();
  }
  if (event.key === 'Escape' && !mediaOverlay.hidden) {
    hideMediaOverlay();
  }
});

document.addEventListener('paste', (event) => {
  if (isEditableElement(event.target)) {
    return;
  }

  const pastedText = event.clipboardData?.getData('text')?.trim();
  if (!pastedText) {
    return;
  }

  event.preventDefault();
  showUrlOverlay(pastedText);
});

function isEditableElement(element) {
  return Boolean(
    element?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]')
  );
}

filterFavoritesButton.addEventListener('click', () => {
  showFavoritesOnly = !showFavoritesOnly;
  renderHistoryTree();
});
showConfigButton.addEventListener('click', () => {
  showConfigView().catch((error) => setConfigStatus(error.message, true));
});
showProcessorButton.addEventListener('click', showProcessorView);
saveConfigButton.addEventListener('click', saveSummaryConfig);
resetConfigButton.addEventListener('click', resetSummaryConfig);
loadModelsButton.addEventListener('click', loadLlmModels);
copyGeneratedTextButton.addEventListener('click', () => {
  copyActiveGeneratedText().catch((error) => showError(error.message));
});
refreshGeneratedTextButton.addEventListener('click', () => {
  refreshActiveGeneratedText().catch((error) => showError(error.message));
});
saveTranscriptionButton.addEventListener('click', () => {
  saveTranscriptionEdits().catch((error) => showError(error.message));
});
playYoutubeButton.addEventListener('click', () => showMediaOverlay('youtube'));
playMp3Button.addEventListener('click', () => showMediaOverlay('mp3'));
transcriptionOutput.addEventListener('input', () => {
  activeTranscriptionText = transcriptionOutput.value;
});

window.setInterval(updateStatusElapsed, 1000);

tabButtons.forEach((button) => {
  button.addEventListener('click', () => setActiveTab(button.dataset.tab));
});

loadHistory().catch((error) => showError(error.message));
