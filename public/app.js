import { marked } from '/vendor/marked.esm.js';
import DOMPurify from '/vendor/purify.es.mjs';
import {
  moveInOrder,
  orderByPreferredKeys,
  pinKeysAfterFirst,
  pinMatchingFirst
} from '/libraryOrder.js';

const form = document.querySelector('#process-form');
const appShell = document.querySelector('.app-shell');
const navToggleButton = document.querySelector('#nav-toggle');
const urlInput = document.querySelector('#youtube-url');
const processButton = document.querySelector('#process-button');
const urlOverlay = document.querySelector('#url-overlay');
const urlOverlayForm = document.querySelector('#url-overlay-form');
const urlDialogLabel = document.querySelector('#url-dialog-label');
const urlSubmitButton = document.querySelector('#url-submit-button');
const urlCancelButton = document.querySelector('#url-cancel-button');
const transcriptionOnlyInput = document.querySelector('#transcription-only');
const transcriptionOnlyHelp = document.querySelector('#transcription-only-help');
const summaryOnlyInput = document.querySelector('#summary-only');
const summaryOnlyOption = document.querySelector('#summary-only-option');
const workflowOutputTemplateSelect = document.querySelector('#workflow-output-template');
const refreshOverlay = document.querySelector('#refresh-overlay');
const refreshForm = document.querySelector('#refresh-form');
const refreshDialogTitle = document.querySelector('#refresh-dialog-title');
const refreshDialogDescription = document.querySelector('#refresh-dialog-description');
const refreshOutputTemplateSelect = document.querySelector('#refresh-output-template');
const refreshSubmitButton = document.querySelector('#refresh-submit-button');
const refreshCancelButton = document.querySelector('#refresh-cancel-button');
const errorPanel = document.querySelector('#error-panel');
const errorMessage = document.querySelector('#error-message');
const errorCloseButton = document.querySelector('#error-close');
const summaryTitle = document.querySelector('#summary-title');
const summaryChannel = document.querySelector('#summary-channel');
const summaryOutput = document.querySelector('#summary-output');
const transcriptionOutput = document.querySelector('#transcription-output');
const statusOverlay = document.querySelector('#status-overlay');
const statusProgress = document.querySelector('#status-progress');
const stopWorkflowButton = document.querySelector('#stop-workflow');
const minimizeStatusButton = document.querySelector('#minimize-status');
const restoreStatusButton = document.querySelector('#restore-status');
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
const showHelpButton = document.querySelector('#show-help');
const helpOverlay = document.querySelector('#help-overlay');
const helpCloseButton = document.querySelector('#help-close');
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
const llmProviderInputs = document.querySelectorAll('input[name="llm-provider"]');
const providerPanels = document.querySelectorAll('[data-provider-panel]');
const llmBaseUrlInput = document.querySelector('#llm-base-url');
const llmApiKeyInput = document.querySelector('#llm-api-key');
const llmModelSelect = document.querySelector('#llm-model');
const loadModelsButton = document.querySelector('#load-models');
const openaiModelInput = document.querySelector('#openai-model');
const openaiReasoningEffortSelect = document.querySelector('#openai-reasoning-effort');
const oauthCard = document.querySelector('#oauth-card');
const oauthTitle = document.querySelector('#oauth-title');
const oauthStatus = document.querySelector('#oauth-status');
const oauthLoginCommand = document.querySelector('#oauth-login-command');
const checkOAuthStatusButton = document.querySelector('#check-oauth-status');
const loadAccountModelsButtons = document.querySelectorAll('[data-load-account-models]');
const systemPromptInput = document.querySelector('#system-prompt');
const strictRulesInput = document.querySelector('#strict-rules');
const outputSectionsInput = document.querySelector('#output-sections');
const configOutputTemplateSelect = document.querySelector('#config-output-template');
const outputTemplateNameInput = document.querySelector('#output-template-name');
const loadOutputTemplateButton = document.querySelector('#load-output-template');
const saveOutputTemplateButton = document.querySelector('#save-output-template');
const updateOutputTemplateButton = document.querySelector('#update-output-template');
const deleteOutputTemplateButton = document.querySelector('#delete-output-template');
const saveConfigButton = document.querySelector('#save-config');
const resetConfigButton = document.querySelector('#reset-config');
const configStatus = document.querySelector('#config-status');
const tabButtons = document.querySelectorAll('.tab-button');

const stages = ['metadata', 'download', 'transcribe', 'summarize', 'complete'];
const timedStages = new Set(['metadata', 'download', 'transcribe', 'summarize']);
const individualChannelKey = 'individual-videos';
const collectionOrderStorageKey = 'libraryCollectionOrder';
const itemOrderStorageKey = 'libraryItemOrders';
const pinnedCollectionStorageKey = 'libraryPinnedCollections';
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
let activeJobId = null;
let isWorkflowStatusActive = false;
let isStatusMinimized = false;
const stageElapsedSeconds = {};
let defaultSummaryConfig = null;
let outputTemplates = [];
let collapsedChannelKeys = loadCollapsedChannelKeys();
let libraryCollectionOrder = loadLibraryCollectionOrder();
let libraryItemOrders = loadLibraryItemOrders();
let libraryPinnedCollectionKeys = loadLibraryPinnedCollectionKeys();
let libraryDragState = null;
let suppressLibraryClickUntil = 0;
let pendingCollectionRefresh = null;
let pendingRefreshMode = null;
let oauthStatusRequestId = 0;
const accountModels = new Map();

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

function loadCollapsedChannelKeys() {
  try {
    const value = JSON.parse(localStorage.getItem('collapsedChannelKeys') || '[]');
    return new Set(Array.isArray(value) ? value : []);
  } catch {
    return new Set();
  }
}

function saveCollapsedChannelKeys() {
  localStorage.setItem('collapsedChannelKeys', JSON.stringify([...collapsedChannelKeys]));
}

function loadLibraryCollectionOrder() {
  try {
    const value = JSON.parse(localStorage.getItem(collectionOrderStorageKey) || '[]');
    return Array.isArray(value) ? value.filter((key) => key !== individualChannelKey) : [];
  } catch {
    return [];
  }
}

function loadLibraryItemOrders() {
  try {
    const value = JSON.parse(localStorage.getItem(itemOrderStorageKey) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function loadLibraryPinnedCollectionKeys() {
  try {
    const value = JSON.parse(localStorage.getItem(pinnedCollectionStorageKey) || '[]');
    return Array.isArray(value)
      ? [...new Set(value.filter((key) => typeof key === 'string' && key !== individualChannelKey))]
      : [];
  } catch {
    return [];
  }
}

function saveLibraryCollectionOrder() {
  libraryCollectionOrder = libraryCollectionOrder.filter((key) => key !== individualChannelKey);
  localStorage.setItem(collectionOrderStorageKey, JSON.stringify(libraryCollectionOrder));
}

function saveLibraryItemOrders() {
  localStorage.setItem(itemOrderStorageKey, JSON.stringify(libraryItemOrders));
}

function saveLibraryPinnedCollectionKeys() {
  libraryPinnedCollectionKeys = [...new Set(
    libraryPinnedCollectionKeys.filter((key) => key !== individualChannelKey)
  )];
  localStorage.setItem(pinnedCollectionStorageKey, JSON.stringify(libraryPinnedCollectionKeys));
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
  syncMinimizedStatusIndicator();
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
  hideError();
  setActiveTab('summary');
}

function showError(message) {
  hideStatusOverlay();
  setStage('waiting');
  errorMessage.textContent = message;
  errorPanel.hidden = false;
  window.setTimeout(() => errorCloseButton.focus(), 0);
}

function showWorkflowWarning(message) {
  errorMessage.textContent = message;
  errorPanel.hidden = false;
  window.setTimeout(() => errorCloseButton.focus(), 0);
}

function hideError() {
  errorPanel.hidden = true;
  errorMessage.textContent = '';
}

window.addEventListener('error', (event) => {
  showError(event.message || 'A browser error occurred.');
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  showError(reason instanceof Error ? reason.message : String(reason || 'A browser promise failed.'));
});

function setLoading(isLoading) {
  processButton.disabled = isLoading;
  urlInput.disabled = isLoading;
  transcriptionOnlyInput.disabled = isLoading;
  summaryOnlyInput.disabled = isLoading;
  urlSubmitButton.disabled = isLoading;
  urlCancelButton.disabled = isLoading;
  searchSubmitButton.disabled = isLoading;
  refreshGeneratedTextButton.disabled = isLoading;
  saveTranscriptionButton.disabled = isLoading;
  playYoutubeButton.disabled = isLoading;
  playMp3Button.disabled = isLoading;
  stopWorkflowButton.disabled = !isLoading || !activeJobId || stopWorkflowButton.dataset.requested === 'true';
  processButton.textContent = isLoading ? 'Processing...' : 'Process URL';
  urlSubmitButton.textContent = isLoading ? 'Processing...' : 'Process URL';
}

function showStatusOverlay({ canStop = false } = {}) {
  isWorkflowStatusActive = true;
  isStatusMinimized = false;
  statusOverlay.hidden = false;
  restoreStatusButton.hidden = true;
  activeJobId = null;
  stopWorkflowButton.hidden = !canStop;
  stopWorkflowButton.disabled = !canStop;
  stopWorkflowButton.dataset.requested = 'false';
  stopWorkflowButton.textContent = 'Stop After Current Video';
  syncMinimizedStatusIndicator();
}

function hideStatusOverlay() {
  isWorkflowStatusActive = false;
  isStatusMinimized = false;
  statusOverlay.hidden = true;
  restoreStatusButton.hidden = true;
  activeJobId = null;
  stopWorkflowButton.hidden = true;
  stopWorkflowButton.disabled = true;
  stopWorkflowButton.dataset.requested = 'false';
  stopWorkflowButton.textContent = 'Stop After Current Video';
  syncMinimizedStatusIndicator();
}

function minimizeStatusOverlay() {
  if (!isWorkflowStatusActive || statusOverlay.hidden) {
    return;
  }

  isStatusMinimized = true;
  statusOverlay.hidden = true;
  restoreStatusButton.hidden = false;
  syncMinimizedStatusIndicator();
  restoreStatusButton.focus();
}

function restoreStatusOverlay() {
  if (!isWorkflowStatusActive || !isStatusMinimized) {
    return;
  }

  isStatusMinimized = false;
  restoreStatusButton.hidden = true;
  statusOverlay.hidden = false;
  syncMinimizedStatusIndicator();
  minimizeStatusButton.focus();
}

function syncMinimizedStatusIndicator() {
  const isProcessing = isWorkflowStatusActive && timedStages.has(activeStage);
  const activeStatusItem = document.querySelector(`#status-list li[data-stage="${activeStage}"] .status-label`);
  const stageLabel = activeStatusItem?.textContent?.trim() || 'Processing';
  const label = isProcessing
    ? `Restore processing status — ${stageLabel}`
    : 'Restore processing status';

  restoreStatusButton.classList.toggle('in-progress', isProcessing);
  restoreStatusButton.setAttribute('aria-label', label);
  restoreStatusButton.title = label;
}

function showUrlOverlay(pastedUrl = '', { refreshCollection = null } = {}) {
  pendingCollectionRefresh = refreshCollection;
  transcriptionOnlyInput.checked = false;
  summaryOnlyInput.checked = false;
  summaryOnlyOption.hidden = !refreshCollection;
  urlInput.readOnly = Boolean(refreshCollection);
  urlDialogLabel.textContent = refreshCollection
    ? `Refresh ${refreshCollection.type === 'playlist' ? 'Playlist' : 'Channel'}`
    : 'YouTube URL';
  urlSubmitButton.textContent = refreshCollection ? 'Refresh Collection' : 'Process URL';
  transcriptionOnlyHelp.textContent = refreshCollection
    ? 'Skip summary generation for this refresh.'
    : 'Skip summary generation for this import.';
  urlOverlay.setAttribute(
    'aria-label',
    refreshCollection ? `Refresh ${refreshCollection.name}` : 'YouTube URL'
  );
  urlInput.value = pastedUrl.trim();

  urlOverlay.hidden = false;
  window.setTimeout(() => {
    urlInput.focus();
    urlInput.select();
  }, 0);
}

function hideUrlOverlay() {
  urlOverlay.hidden = true;
  transcriptionOnlyInput.checked = false;
  summaryOnlyInput.checked = false;
  summaryOnlyOption.hidden = true;
  urlInput.readOnly = false;
  urlDialogLabel.textContent = 'YouTube URL';
  urlSubmitButton.textContent = 'Process URL';
  transcriptionOnlyHelp.textContent = 'Skip summary generation for this import.';
  urlOverlay.setAttribute('aria-label', 'YouTube URL');
  pendingCollectionRefresh = null;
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

function showHelpOverlay() {
  helpOverlay.hidden = false;
  window.setTimeout(() => helpCloseButton.focus(), 0);
}

function hideHelpOverlay() {
  helpOverlay.hidden = true;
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
  summaryChannel.textContent = result.sourceChannelName || result.channelName || '';
  renderMarkdown(summaryOutput, activeSummaryText || 'No summary generated yet.');
  transcriptionOutput.value = activeTranscriptionText || 'No transcription loaded yet.';
  setActiveTab(activeSummaryText ? 'summary' : 'transcription');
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

function refreshActiveGeneratedText() {
  if (!selectedHistoryId) {
    showError('Select a history item before refreshing generated text.');
    return;
  }

  const mode = activeGeneratedTab === 'summary' ? 'summary' : 'transcription';
  pendingRefreshMode = mode;
  refreshDialogTitle.textContent = mode === 'summary'
    ? 'Regenerate Summary'
    : 'Regenerate Transcription and Summary';
  refreshDialogDescription.textContent = mode === 'summary'
    ? 'Regenerate the summary from the existing transcription and choose its output template.'
    : 'Redo the transcription from the existing MP3, then regenerate the summary with the selected output template.';
  refreshSubmitButton.textContent = mode === 'summary'
    ? 'Regenerate Summary'
    : 'Regenerate Both';
  refreshOverlay.hidden = false;
  window.setTimeout(() => refreshOutputTemplateSelect.focus(), 0);
}

function hideRefreshOverlay() {
  refreshOverlay.hidden = true;
  pendingRefreshMode = null;
}

async function submitGeneratedTextRefresh() {
  const mode = pendingRefreshMode;
  if (!mode || !selectedHistoryId) {
    hideRefreshOverlay();
    return;
  }

  const outputTemplateId = refreshOutputTemplateSelect.value || 'default';
  hideRefreshOverlay();

  showStatusOverlay();
  setLoading(true);
  setStage(mode === 'summary' ? 'summarize' : 'transcribe');
  hideError();

  try {
    const endpoint = mode === 'summary'
      ? `/api/history/${encodeURIComponent(selectedHistoryId)}/refresh-summary`
      : `/api/history/${encodeURIComponent(selectedHistoryId)}/refresh-transcription`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        outputTemplateId
      })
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

async function submitProcess() {
  resetResults();
  const transcriptionOnly = transcriptionOnlyInput.checked;
  hideUrlOverlay();
  const url = urlInput.value.trim();
  showStatusOverlay({ canStop: isCollectionUrl(url) });
  setLoading(true);
  setStage('metadata');

  try {
    const response = await fetch('/api/process', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        url,
        transcriptionOnly,
        outputTemplateId: workflowOutputTemplateSelect.value || 'default'
      })
    });

    const data = await response.json().catch(() => ({}));

    if (response.status === 409 && data.duplicate) {
      throw new Error(data.error || 'This URL could not be processed.');
    }

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'The URL could not be processed.');
    }

    if (!data.jobId) {
      throw new Error('The server did not return a processing job.');
    }

    activeJobId = data.jobId;
    stopWorkflowButton.disabled = stopWorkflowButton.hidden;
    const result = await pollJob(data.jobId);
    if (result) {
      displayResult(result);
    }
    hideStatusOverlay();
    await loadHistory();
  } catch (error) {
    showError(error.message);
  } finally {
    setLoading(false);
  }
}

function isCollectionUrl(value) {
  try {
    const url = new URL(value);
    if (url.searchParams.get('list')) {
      return true;
    }

    const firstPathPart = url.pathname.split('/').filter(Boolean)[0] || '';
    return firstPathPart.startsWith('@') || ['channel', 'c', 'user'].includes(firstPathPart);
  } catch {
    return false;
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
    updateWorkflowProgress(job.progress, job);

    if (job.status === 'complete') {
      if (job.warning) {
        showWorkflowWarning(job.warning);
      }
      return job.result;
    }

    if (job.status === 'stopped') {
      if (job.warning) {
        showWorkflowWarning(job.warning);
      }
      return job.result;
    }

    if (job.status === 'error') {
      throw new Error(job.error || 'The URL could not be processed.');
    }

    await wait(1000);
  }
}

async function reconnectActiveJob() {
  const response = await fetch('/api/jobs/active');
  const data = await response.json().catch(() => ({}));

  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Could not check for an active workflow.');
  }

  const job = data.job;
  if (!job) {
    return;
  }

  const canStop = ['channel', 'playlist'].includes(job.type);
  showStatusOverlay({ canStop });
  activeJobId = job.id;
  setLoading(true);
  setStage(job.stage, job.updatedAt);
  updateWorkflowProgress(job.progress, job);

  if (job.cancelRequested) {
    stopWorkflowButton.disabled = true;
    stopWorkflowButton.dataset.requested = 'true';
    stopWorkflowButton.textContent = 'Stopping...';
  } else {
    stopWorkflowButton.disabled = !canStop;
  }

  try {
    const result = await pollJob(job.id);
    if (result) {
      displayResult(result);
    }
    hideStatusOverlay();
    await loadHistory();
  } finally {
    setLoading(false);
  }
}

function updateWorkflowProgress(progress = {}, job = {}) {
  if (!statusProgress) {
    return;
  }

  const total = Number(progress.total || 0);
  if (!total) {
    statusProgress.textContent = '';
    return;
  }

  const pending = Number(progress.pending || 0);
  const inProgress = Number(progress.inProgress || 0);
  const complete = Number(progress.complete || 0);
  const failed = Number(progress.failed || 0);
  const skipped = Number(progress.skipped || 0);
  const currentItem = progress.currentItem || null;
  const itemLines = currentItem
    ? `\nCurrent: ${currentItem.title || 'Untitled video'}\nStatus: ${currentItem.detail || currentItem.status || 'In progress'}`
    : '';
  const stopMessage = job.cancelRequested
    ? '\nStop requested; finishing the current video before stopping.'
    : '';
  statusProgress.textContent = `Pending: ${pending} | In Progress: ${inProgress} | Complete: ${complete} | Skipped: ${skipped} | Failed: ${failed} | Total: ${total}${itemLines}${stopMessage}`;
}

async function stopActiveWorkflow() {
  if (!activeJobId) {
    return;
  }

  stopWorkflowButton.disabled = true;
  stopWorkflowButton.dataset.requested = 'true';
  stopWorkflowButton.textContent = 'Stopping...';

  try {
    const response = await fetch(`/api/jobs/${encodeURIComponent(activeJobId)}/stop`, {
      method: 'POST'
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not stop workflow.');
    }

    updateWorkflowProgress(data.job?.progress, data.job);
  } catch (error) {
    stopWorkflowButton.disabled = false;
    stopWorkflowButton.dataset.requested = 'false';
    stopWorkflowButton.textContent = 'Stop After Current Video';
    showError(error.message);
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
  await loadOutputTemplates(workflowOutputTemplateSelect.value || 'default', 'default');
  setConfigStatus('', false);
  await checkSelectedProviderConnection();
  if (selectedLlmProvider() === 'openai') {
    await loadAccountModels('openai');
  }
}

async function loadOutputTemplates(
  preferredWorkflowId = workflowOutputTemplateSelect.value || 'default',
  preferredConfigId = configOutputTemplateSelect.value || 'default'
) {
  const response = await fetch('/api/output-templates');
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Could not load output templates.');
  }

  outputTemplates = data.templates || [];
  populateTemplateSelect(workflowOutputTemplateSelect, preferredWorkflowId);
  populateTemplateSelect(configOutputTemplateSelect, preferredConfigId);
  populateTemplateSelect(refreshOutputTemplateSelect, refreshOutputTemplateSelect.value || 'default');
  updateTemplateManagerState();
}

function populateTemplateSelect(select, preferredId) {
  const selectedId = outputTemplates.some((template) => template.id === preferredId)
    ? preferredId
    : 'default';
  select.textContent = '';
  outputTemplates.forEach((template) => {
    const option = document.createElement('option');
    option.value = template.id;
    option.textContent = template.name;
    select.append(option);
  });
  select.value = selectedId;
}

function selectedConfigTemplate() {
  return outputTemplates.find((template) => template.id === configOutputTemplateSelect.value);
}

function updateTemplateManagerState() {
  const template = selectedConfigTemplate();
  const isSavedTemplate = Boolean(template && !template.isDefault);
  outputTemplateNameInput.value = isSavedTemplate ? template.name : '';
  updateOutputTemplateButton.disabled = !isSavedTemplate;
  deleteOutputTemplateButton.disabled = !isSavedTemplate;
}

function loadSelectedOutputTemplate() {
  const template = selectedConfigTemplate();
  if (!template) {
    setConfigStatus('Select an output template to load.', true);
    return;
  }

  populateOutputFields(template);
  const message = template.isDefault
    ? 'Loaded the built-in Default output template.'
    : `Loaded ${template.name}. Save Configuration to use these fields as the active configuration.`;
  setConfigStatus(message, false);
}

function populateOutputFields(template) {
  systemPromptInput.value = template.systemPrompt || '';
  strictRulesInput.value = (template.strictRules || []).join('\n');
  outputSectionsInput.value = JSON.stringify(template.sections || [], null, 2);
}

function outputFieldsFromForm() {
  return {
    systemPrompt: systemPromptInput.value,
    strictRules: strictRulesInput.value
      .split(/\r?\n/)
      .map((rule) => rule.trim())
      .filter(Boolean),
    sections: JSON.parse(outputSectionsInput.value)
  };
}

async function saveOutputTemplate() {
  try {
    setConfigStatus('Saving output template...', false);
    const response = await fetch('/api/output-templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: outputTemplateNameInput.value,
        ...outputFieldsFromForm()
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not save output template.');
    }
    await loadOutputTemplates(data.template.id, data.template.id);
    setConfigStatus(`Saved output template "${data.template.name}".`, false);
  } catch (error) {
    setConfigStatus(error.message, true);
  }
}

async function updateOutputTemplate() {
  const template = selectedConfigTemplate();
  if (!template || template.isDefault) {
    return;
  }

  try {
    setConfigStatus('Updating output template...', false);
    const response = await fetch(`/api/output-templates/${encodeURIComponent(template.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: outputTemplateNameInput.value,
        ...outputFieldsFromForm()
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not update output template.');
    }
    await loadOutputTemplates(data.template.id, data.template.id);
    setConfigStatus(`Updated output template "${data.template.name}".`, false);
  } catch (error) {
    setConfigStatus(error.message, true);
  }
}

async function deleteSelectedOutputTemplate() {
  const template = selectedConfigTemplate();
  if (!template || template.isDefault) {
    return;
  }
  if (!window.confirm(`Delete output template "${template.name}"?`)) {
    return;
  }

  try {
    const response = await fetch(`/api/output-templates/${encodeURIComponent(template.id)}`, {
      method: 'DELETE'
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not delete output template.');
    }
    await loadOutputTemplates('default', 'default');
    populateOutputFields(outputTemplates[0]);
    setConfigStatus(`Deleted output template "${template.name}".`, false);
  } catch (error) {
    setConfigStatus(error.message, true);
  }
}

function populateConfigForm(config) {
  const provider = config.llmProvider || 'compatible';
  llmProviderInputs.forEach((input) => {
    input.checked = input.value === provider;
  });
  llmBaseUrlInput.value = config.llmBaseUrl || '';
  llmApiKeyInput.value = config.llmApiKey || '';
  setModelOptions(config.llmModel || '', [config.llmModel].filter(Boolean));
  openaiModelInput.dataset.savedValue = config.openaiModel || '';
  openaiReasoningEffortSelect.dataset.savedValue = config.openaiReasoningEffort || '';
  populateOutputFields(config);
  updateProviderConfiguration();
}

function selectedLlmProvider() {
  return [...llmProviderInputs].find((input) => input.checked)?.value || 'compatible';
}

async function loadAccountModels(provider) {
  const modelSelect = openaiModelInput;
  const effortSelect = openaiReasoningEffortSelect;
  const button = document.querySelector(`[data-load-account-models="${provider}"]`);

  try {
    button.disabled = true;
    setConfigStatus('Loading available account models...', false);
    const response = await fetch(`/api/config/account-models/${encodeURIComponent(provider)}`);
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not load available account models.');
    }

    accountModels.set(provider, data.models || []);
    populateAccountModelOptions(provider, modelSelect.dataset.savedValue);
    setConfigStatus(`${data.models.length} available model${data.models.length === 1 ? '' : 's'} loaded.`, false);
  } catch (error) {
    clearSelect(modelSelect, 'No account models loaded');
    clearSelect(effortSelect, 'No reasoning levels loaded');
    setConfigStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
}

function populateAccountModelOptions(provider, preferredModel = '') {
  const modelSelect = openaiModelInput;
  const models = accountModels.get(provider) || [];
  const selectedModel = models.some((model) => model.id === preferredModel)
    ? preferredModel
    : models.find((model) => model.isDefault)?.id || models[0]?.id || '';

  modelSelect.textContent = '';
  models.forEach((model) => {
    const option = document.createElement('option');
    option.value = model.id;
    option.textContent = model.label;
    modelSelect.append(option);
  });
  modelSelect.disabled = !selectedModel;
  modelSelect.value = selectedModel;
  populateAccountEffortOptions(provider, effortSelectFor(provider).dataset.savedValue || '');
}

function populateAccountEffortOptions(provider, preferredEffort = '') {
  const modelSelect = openaiModelInput;
  const effortSelect = openaiReasoningEffortSelect;
  const model = (accountModels.get(provider) || []).find((item) => item.id === modelSelect.value);
  const efforts = model?.efforts || [];
  const selectedEffort = efforts.includes(preferredEffort)
    ? preferredEffort
    : model?.defaultEffort || efforts[0] || '';

  effortSelect.textContent = '';
  efforts.forEach((effort) => {
    const option = document.createElement('option');
    option.value = effort;
    option.textContent = effort.replace(/^./, (letter) => letter.toUpperCase());
    effortSelect.append(option);
  });
  effortSelect.disabled = !selectedEffort;
  effortSelect.value = selectedEffort;
}

function effortSelectFor() {
  return openaiReasoningEffortSelect;
}

function clearSelect(select, placeholder) {
  select.textContent = '';
  const option = document.createElement('option');
  option.textContent = placeholder;
  option.value = '';
  select.append(option);
  select.disabled = true;
}

function updateProviderConfiguration() {
  oauthStatusRequestId += 1;
  const provider = selectedLlmProvider();
  providerPanels.forEach((panel) => {
    panel.hidden = panel.dataset.providerPanel !== provider;
  });

  oauthCard.hidden = provider === 'compatible';
  oauthCard.classList.remove('connected', 'error');
  oauthStatus.textContent = 'Connection not checked.';

  if (provider === 'openai') {
    oauthTitle.textContent = 'OpenAI account connection';
    oauthLoginCommand.textContent = 'codex login';
  } else if (provider === 'anthropic') {
    oauthTitle.textContent = 'Anthropic account connection';
    oauthLoginCommand.textContent = 'claude auth login';
  }
}

async function checkSelectedProviderConnection() {
  const provider = selectedLlmProvider();
  const requestId = ++oauthStatusRequestId;

  if (provider === 'compatible') {
    return;
  }

  try {
    oauthCard.classList.remove('connected', 'error');
    oauthStatus.textContent = 'Checking OAuth connection...';
    checkOAuthStatusButton.disabled = true;
    const response = await fetch(`/api/config/auth-status/${encodeURIComponent(provider)}`);
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not check the OAuth connection.');
    }

    if (requestId !== oauthStatusRequestId) {
      return;
    }

    oauthStatus.textContent = data.status?.message || 'Connection status unavailable.';
    oauthCard.classList.toggle('connected', Boolean(data.status?.authenticated));
    oauthCard.classList.toggle('error', !data.status?.authenticated);
  } catch (error) {
    if (requestId !== oauthStatusRequestId) {
      return;
    }

    oauthStatus.textContent = error.message;
    oauthCard.classList.add('error');
  } finally {
    if (requestId === oauthStatusRequestId) {
      checkOAuthStatusButton.disabled = false;
    }
  }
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
    const accountProvider = selectedLlmProvider();
    if (accountProvider === 'openai' && openaiModelInput.disabled) {
      throw new Error('Load the available OpenAI account models before saving this provider.');
    }

    setConfigStatus('Saving configuration...', false);
    const sections = JSON.parse(outputSectionsInput.value);
    const response = await fetch('/api/config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        documentTitle: '',
        llmProvider: selectedLlmProvider(),
        llmBaseUrl: llmBaseUrlInput.value,
        llmApiKey: llmApiKeyInput.value,
        llmModel: llmModelSelect.value,
        openaiModel: openaiModelInput.value,
        openaiReasoningEffort: openaiReasoningEffortSelect.value,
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
    await loadOutputTemplates(workflowOutputTemplateSelect.value || 'default', 'default');
    await checkSelectedProviderConnection();
    setConfigStatus('Configuration saved.', false);
  } catch (error) {
    setConfigStatus(error.message, true);
  }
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
    await loadOutputTemplates(workflowOutputTemplateSelect.value || 'default', 'default');
    await checkSelectedProviderConnection();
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
  const canReorder = canReorderLibrary();
  historyTree.classList.toggle('library-reorder-disabled', !canReorder);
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

  const grouped = groupByChannel(visibleEntries);
  const root = document.createElement('ul');
  root.className = 'tree-root';

  Object.values(grouped).forEach((channel) => {
    const dateItem = document.createElement('li');
    dateItem.className = 'tree-date tree-channel';
    dateItem.classList.toggle('library-pinned', channel.isPinned);

    const channelHeader = document.createElement('div');
    channelHeader.className = 'tree-channel-header';

    const isCollapsed = collapsedChannelKeys.has(channel.key);

    const channelToggle = document.createElement('button');
    channelToggle.type = 'button';
    channelToggle.className = 'tree-channel-toggle';
    channelToggle.classList.toggle('collapsed', isCollapsed);
    channelToggle.setAttribute('aria-expanded', String(!isCollapsed));
    channelToggle.setAttribute('aria-controls', `channel-items-${channel.key}`);
    const collectionKind = channel.isIndividual
      ? 'individual videos folder'
      : `${channel.type === 'playlist' ? 'playlist' : 'channel'} folder`;
    const toggleAction = isCollapsed ? 'Expand' : 'Collapse';
    channelToggle.title = `${toggleAction} ${collectionKind}: ${channel.name}`;
    channelToggle.setAttribute('aria-label', `${toggleAction} ${collectionKind}: ${channel.name}`);

    const channelTitle = document.createElement('span');
    channelTitle.className = 'tree-channel-title';
    channelTitle.append(
      createCollectionFolderIcon(channel),
      createCollectionName(channel.name)
    );

    channelToggle.append(channelTitle);
    channelToggle.addEventListener('click', () => {
      if (Date.now() >= suppressLibraryClickUntil) {
        toggleChannelCollapsed(channel.key);
      }
    });

    const channelActions = document.createElement('div');
    channelActions.className = 'tree-row-actions tree-channel-actions';

    const pinChannelButton = document.createElement('button');
    pinChannelButton.type = 'button';
    pinChannelButton.className = 'tree-pin';
    pinChannelButton.classList.toggle('active', channel.isPinned);
    pinChannelButton.setAttribute('aria-pressed', String(channel.isPinned));
    pinChannelButton.title = channel.isPinned
      ? `Unpin ${channel.name}`
      : `Pin ${channel.name} below Individual Videos`;
    pinChannelButton.setAttribute('aria-label', pinChannelButton.title);
    pinChannelButton.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M9 3h6l-1 6 3 3v2H7v-2l3-3z"></path>
        <path d="M12 14v7"></path>
      </svg>
    `;
    pinChannelButton.addEventListener('click', () => toggleCollectionPinned(channel));

    const refreshChannelButton = document.createElement('button');
    refreshChannelButton.type = 'button';
    refreshChannelButton.className = 'tree-refresh';
    refreshChannelButton.title = `Refresh ${channel.name}`;
    refreshChannelButton.setAttribute('aria-label', `Refresh ${channel.name}`);
    refreshChannelButton.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M21 12a9 9 0 0 1-15.4 6.4"></path>
        <path d="M3 12A9 9 0 0 1 18.4 5.6"></path>
        <path d="M18 2v4h-4"></path>
        <path d="M6 22v-4h4"></path>
      </svg>
    `;
    refreshChannelButton.addEventListener('click', () => showCollectionRefreshDialog(channel));

    const deleteChannelButton = document.createElement('button');
    deleteChannelButton.type = 'button';
    deleteChannelButton.className = 'tree-delete';
    deleteChannelButton.title = `Delete ${channel.name} and all generated files`;
    deleteChannelButton.setAttribute('aria-label', `Delete ${channel.name} and all generated files`);
    deleteChannelButton.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M3 6h18"></path>
        <path d="M8 6V4h8v2"></path>
        <path d="M6 6l1 15h10l1-15"></path>
        <path d="M10 11v6"></path>
        <path d="M14 11v6"></path>
      </svg>
    `;
    deleteChannelButton.addEventListener('click', () => deleteCollection(channel));

    if (!channel.isIndividual) {
      channelActions.append(pinChannelButton, refreshChannelButton);
    }
    channelActions.append(deleteChannelButton);
    channelHeader.append(channelToggle, channelActions);
    dateItem.append(channelHeader);
    configureCollectionDrag({ dateItem, channelHeader, channel, canReorder });

    const childList = document.createElement('ul');
    childList.className = 'tree-items';
    childList.id = `channel-items-${channel.key}`;
    childList.hidden = isCollapsed;

    channel.entries.forEach((entry) => {
      const item = document.createElement('li');
      item.className = 'tree-result-item';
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

      if ((channel.isIndividual || channel.type === 'playlist') && entry.sourceChannelName) {
        const sourceChannel = document.createElement('span');
        sourceChannel.className = 'tree-result-channel';
        sourceChannel.textContent = entry.sourceChannelName;
        button.append(sourceChannel);
      }

      button.addEventListener('click', () => {
        if (Date.now() >= suppressLibraryClickUntil) {
          loadHistoryEntry(entry.id);
        }
      });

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

      row.append(favoriteButton);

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

      const workflowStatus = entry.workflowStatus || 'COMPLETE';
      if (workflowStatus !== 'COMPLETE') {
        const status = document.createElement('span');
        status.className = `tree-result-channel status-${String(workflowStatus).toLowerCase().replace(/\s+/g, '-')}`;
        status.textContent = workflowStatus;
        status.title = entry.workflowError || workflowStatus;
        button.append(status);
      }

      actions.append(deleteButton);
      row.append(button, actions);
      item.append(row);
      configureLibraryItemDrag({ item, row, channel, entry, canReorder });
      childList.append(item);
    });

    dateItem.append(childList);
    root.append(dateItem);
  });

  historyTree.append(root);
}

function canReorderLibrary() {
  return !showFavoritesOnly && !activeSearchQuery && !searchResultIds;
}

function configureCollectionDrag({ dateItem, channelHeader, channel, canReorder }) {
  const isDraggable = canReorder && !channel.isIndividual && !channel.isPinned;
  channelHeader.draggable = isDraggable;
  channelHeader.classList.toggle('library-draggable', isDraggable);

  channelHeader.addEventListener('dragstart', (event) => {
    if (!isDraggable || event.target?.closest?.('.tree-channel-actions')) {
      event.preventDefault();
      return;
    }

    beginLibraryDrag(event, {
      type: 'collection',
      key: channel.key,
      element: dateItem
    });
  });

  channelHeader.addEventListener('dragend', () => finishLibraryDrag());

  dateItem.addEventListener('dragover', (event) => {
    if (
      !canReorder ||
      libraryDragState?.type !== 'collection' ||
      libraryDragState.key === channel.key ||
      channel.isPinned ||
      (channel.isIndividual && libraryPinnedCollectionKeys.length > 0)
    ) {
      if (libraryDragState?.type === 'collection') {
        clearLibraryDropDestination();
      }
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const placeAfter = channel.isIndividual || isPointerAfterElement(event, channelHeader);
    setLibraryDropDestination(dateItem, placeAfter, {
      type: 'collection',
      targetKey: channel.key,
      targetIsIndividual: channel.isIndividual
    });
  });

  dateItem.addEventListener('drop', commitLibraryDrop);
}

function configureLibraryItemDrag({ item, row, channel, entry, canReorder }) {
  const isDraggable = canReorder && !entry.favorite;
  row.draggable = isDraggable;
  row.classList.toggle('library-draggable', isDraggable);

  row.addEventListener('dragstart', (event) => {
    if (
      !isDraggable ||
      event.target?.closest?.('.tree-favorite, .tree-delete, .tree-row-actions')
    ) {
      event.preventDefault();
      return;
    }

    beginLibraryDrag(event, {
      type: 'item',
      collectionKey: channel.key,
      key: entry.id,
      element: item
    });
  });

  row.addEventListener('dragend', () => finishLibraryDrag());

  item.addEventListener('dragover', (event) => {
    if (
      !canReorder ||
      libraryDragState?.type !== 'item' ||
      libraryDragState.collectionKey !== channel.key ||
      libraryDragState.key === entry.id ||
      entry.favorite
    ) {
      if (
        libraryDragState?.type === 'item' &&
        libraryDragState.collectionKey === channel.key
      ) {
        clearLibraryDropDestination();
      }
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setLibraryDropDestination(item, isPointerAfterElement(event, item), {
      type: 'item',
      collectionKey: channel.key,
      targetKey: entry.id
    });
  });

  item.addEventListener('drop', commitLibraryDrop);
}

function beginLibraryDrag(event, state) {
  libraryDragState = state;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', `${state.type}:${state.key}`);
  window.requestAnimationFrame(() => state.element.classList.add('library-dragging'));
}

function isPointerAfterElement(event, element) {
  const bounds = element.getBoundingClientRect();
  return event.clientY > bounds.top + bounds.height / 2;
}

function setLibraryDropDestination(element, placeAfter, destination) {
  clearLibraryDropIndicators();
  element.classList.add(placeAfter ? 'library-drop-after' : 'library-drop-before');

  if (libraryDragState) {
    libraryDragState.drop = {
      ...destination,
      placeAfter
    };
  }
}

function allowLibraryDrop(event) {
  if (!libraryDragState?.drop) {
    return;
  }

  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
}

function commitLibraryDrop(event) {
  const dragState = libraryDragState;
  const destination = dragState?.drop;

  if (!dragState || !destination || dragState.type !== destination.type) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();

  if (dragState.type === 'collection') {
    const orderedKeys = groupByChannel(historyEntries)
      .filter((group) => !group.isIndividual)
      .map((group) => group.key);

    if (destination.targetIsIndividual) {
      const firstMovableKey = orderedKeys.find((key) => key !== dragState.key);
      libraryCollectionOrder = firstMovableKey
        ? moveInOrder(orderedKeys, dragState.key, firstMovableKey)
        : orderedKeys;
    } else {
      libraryCollectionOrder = moveInOrder(
        orderedKeys,
        dragState.key,
        destination.targetKey,
        destination.placeAfter
      );
    }

    saveLibraryCollectionOrder();
  } else if (dragState.type === 'item') {
    if (destination.collectionKey !== dragState.collectionKey) {
      finishLibraryDrag();
      return;
    }

    const collection = groupByChannel(historyEntries)
      .find((group) => group.key === dragState.collectionKey);

    if (!collection) {
      finishLibraryDrag();
      return;
    }

    const orderedIds = collection.entries.map((entry) => entry.id);
    libraryItemOrders = {
      ...libraryItemOrders,
      [dragState.collectionKey]: moveInOrder(
        orderedIds,
        dragState.key,
        destination.targetKey,
        destination.placeAfter
      )
    };
    saveLibraryItemOrders();
  }

  finishLibraryDrag({ rerender: true });
}

function clearLibraryDropIndicators() {
  historyTree.querySelectorAll('.library-drop-before, .library-drop-after').forEach((element) => {
    element.classList.remove('library-drop-before', 'library-drop-after');
  });
}

function clearLibraryDropDestination() {
  clearLibraryDropIndicators();
  if (libraryDragState) {
    delete libraryDragState.drop;
  }
}

function finishLibraryDrag({ rerender = false } = {}) {
  clearLibraryDropIndicators();
  historyTree.querySelectorAll('.library-dragging').forEach((element) => {
    element.classList.remove('library-dragging');
  });
  libraryDragState = null;
  suppressLibraryClickUntil = Date.now() + 150;

  if (rerender) {
    renderHistoryTree();
  }
}

function createCollectionName(name) {
  const nameElement = document.createElement('span');
  nameElement.className = 'tree-channel-name';
  nameElement.textContent = name;
  return nameElement;
}

function createCollectionFolderIcon(channel) {
  const iconType = channel.isIndividual
    ? 'individual'
    : channel.type === 'playlist'
    ? 'playlist'
    : 'channel';
  const icon = document.createElement('span');
  icon.className = `tree-collection-icon tree-collection-icon-${iconType}`;
  icon.setAttribute('aria-hidden', 'true');

  const symbol = {
    individual: '<path d="m10 10 4 2.5-4 2.5z"></path>',
    playlist: '<path d="M8.5 10.5h6.5M8.5 13h6.5M8.5 15.5h4.5"></path><path d="M6.5 10.5h.01M6.5 13h.01M6.5 15.5h.01"></path>',
    channel: '<circle cx="11.5" cy="11.5" r="1.5"></circle><path d="M8.5 16c.6-1.5 1.6-2.2 3-2.2s2.4.7 3 2.2"></path>'
  }[iconType];

  icon.innerHTML = `
    <svg viewBox="0 0 24 20" focusable="false">
      <path d="M2.5 5.5h7l2 2h10v10h-19z"></path>
      ${symbol}
    </svg>
  `;
  return icon;
}

function toggleChannelCollapsed(channelKey) {
  if (collapsedChannelKeys.has(channelKey)) {
    collapsedChannelKeys.delete(channelKey);
  } else {
    collapsedChannelKeys.add(channelKey);
  }

  saveCollapsedChannelKeys();
  renderHistoryTree();
}

function toggleCollectionPinned(channel) {
  if (channel.isIndividual) {
    return;
  }

  if (libraryPinnedCollectionKeys.includes(channel.key)) {
    libraryPinnedCollectionKeys = libraryPinnedCollectionKeys
      .filter((key) => key !== channel.key);
  } else {
    libraryPinnedCollectionKeys = [...libraryPinnedCollectionKeys, channel.key];
  }

  saveLibraryPinnedCollectionKeys();
  finishLibraryDrag({ rerender: true });
}

function showCollectionRefreshDialog(channel) {
  const channelUrl = channel.entries.find((entry) => entry.channelUrl)?.channelUrl || '';

  if (!channelUrl) {
    showError('This collection does not have a saved source URL to refresh.');
    return;
  }

  showUrlOverlay(channelUrl, { refreshCollection: channel });
}

async function refreshCollection(channel, { transcriptionOnly = false, summaryOnly = false } = {}) {
  showStatusOverlay({ canStop: true });
  setLoading(true);
  setStage('metadata');
  hideError();

  try {
    const response = await fetch(`/api/collections/${encodeURIComponent(channel.key)}/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        transcriptionOnly,
        summaryOnly,
        outputTemplateId: workflowOutputTemplateSelect.value || 'default'
      })
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not refresh collection.');
    }

    activeJobId = data.jobId;
    stopWorkflowButton.disabled = stopWorkflowButton.hidden;
    const result = await pollJob(data.jobId);
    if (result) {
      displayResult(result);
    }
    hideStatusOverlay();
    await loadHistory();
  } catch (error) {
    showError(error.message);
  } finally {
    setLoading(false);
  }
}

async function deleteCollection(channel) {
  const confirmed = window.confirm(
    `Delete "${channel.name}" and all of its MP3, transcription, summary, and history items?`
  );

  if (!confirmed) {
    return;
  }

  try {
    const response = await fetch(`/api/collections/${encodeURIComponent(channel.key)}`, {
      method: 'DELETE'
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not delete collection.');
    }

    const selectedEntryWasDeleted = historyEntries.some((entry) => (
      entry.channelKey === channel.key && entry.id === selectedHistoryId
    ));
    collapsedChannelKeys.delete(channel.key);
    saveCollapsedChannelKeys();
    libraryCollectionOrder = libraryCollectionOrder.filter((key) => key !== channel.key);
    libraryPinnedCollectionKeys = libraryPinnedCollectionKeys.filter((key) => key !== channel.key);
    delete libraryItemOrders[channel.key];
    saveLibraryCollectionOrder();
    saveLibraryPinnedCollectionKeys();
    saveLibraryItemOrders();

    if (selectedEntryWasDeleted) {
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

function groupByChannel(entries) {
  const grouped = entries.reduce((groups, entry) => {
    const key = entry.channelKey || entry.channelName || 'unknown-channel';
    groups[key] ||= {
      key,
      name: entry.channelName || 'Unknown Channel',
      type: entry.collectionType || (key === individualChannelKey ? 'video' : 'channel'),
      isIndividual: key === individualChannelKey,
      entries: []
    };
    groups[key].entries.push(entry);
    return groups;
  }, {});

  const groups = Object.values(grouped).sort((left, right) => {
    if (left.isIndividual) {
      return -1;
    }

    if (right.isIndividual) {
      return 1;
    }

    return left.name.localeCompare(right.name);
  });

  groups.forEach((group) => {
    group.isPinned = libraryPinnedCollectionKeys.includes(group.key);
    group.entries = pinMatchingFirst(
      orderByPreferredKeys(
        group.entries,
        libraryItemOrders[group.key],
        (entry) => entry.id
      ),
      (entry) => Boolean(entry.favorite)
    );
  });

  const orderedGroups = orderByPreferredKeys(
    groups,
    libraryCollectionOrder,
    (group) => group.key
  );
  return pinKeysAfterFirst(
    orderedGroups,
    individualChannelKey,
    libraryPinnedCollectionKeys,
    (group) => group.key
  );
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
    if (data.entry.workflowStatus === 'ERROR' && data.entry.workflowError) {
      showWorkflowWarning(data.entry.workflowError);
    } else {
      hideError();
    }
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
  const refreshCollectionTarget = pendingCollectionRefresh;
  const transcriptionOnly = transcriptionOnlyInput.checked;
  const summaryOnly = summaryOnlyInput.checked;

  if (refreshCollectionTarget) {
    hideUrlOverlay();
    refreshCollection(refreshCollectionTarget, { transcriptionOnly, summaryOnly });
    return;
  }

  submitProcess();
});

urlCancelButton.addEventListener('click', hideUrlOverlay);
refreshForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitGeneratedTextRefresh().catch((error) => showError(error.message));
});
refreshCancelButton.addEventListener('click', hideRefreshOverlay);
refreshOverlay.addEventListener('click', (event) => {
  if (event.target === refreshOverlay) {
    hideRefreshOverlay();
  }
});
transcriptionOnlyInput.addEventListener('change', () => {
  if (transcriptionOnlyInput.checked) {
    summaryOnlyInput.checked = false;
  }
});
summaryOnlyInput.addEventListener('change', () => {
  if (summaryOnlyInput.checked) {
    transcriptionOnlyInput.checked = false;
  }
});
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
showHelpButton.addEventListener('click', showHelpOverlay);
helpCloseButton.addEventListener('click', hideHelpOverlay);
helpOverlay.addEventListener('click', (event) => {
  if (event.target === helpOverlay) {
    hideHelpOverlay();
  }
});
errorCloseButton.addEventListener('click', hideError);
errorPanel.addEventListener('click', (event) => {
  if (event.target === errorPanel) {
    hideError();
  }
});
mediaOverlay.addEventListener('click', (event) => {
  if (event.target === mediaOverlay) {
    hideMediaOverlay();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !urlOverlay.hidden) {
    hideUrlOverlay();
  }
  if (event.key === 'Escape' && !refreshOverlay.hidden) {
    hideRefreshOverlay();
  }
  if (event.key === 'Escape' && !searchOverlay.hidden) {
    hideSearchOverlay();
  }
  if (event.key === 'Escape' && !mediaOverlay.hidden) {
    hideMediaOverlay();
  }
  if (event.key === 'Escape' && !helpOverlay.hidden) {
    hideHelpOverlay();
  }
  if (event.key === 'Escape' && !errorPanel.hidden) {
    hideError();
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
historyTree.addEventListener('dragover', allowLibraryDrop);
historyTree.addEventListener('drop', commitLibraryDrop);
showConfigButton.addEventListener('click', () => {
  showConfigView().catch((error) => setConfigStatus(error.message, true));
});
showProcessorButton.addEventListener('click', showProcessorView);
saveConfigButton.addEventListener('click', saveSummaryConfig);
resetConfigButton.addEventListener('click', resetSummaryConfig);
configOutputTemplateSelect.addEventListener('change', updateTemplateManagerState);
loadOutputTemplateButton.addEventListener('click', loadSelectedOutputTemplate);
saveOutputTemplateButton.addEventListener('click', saveOutputTemplate);
updateOutputTemplateButton.addEventListener('click', updateOutputTemplate);
deleteOutputTemplateButton.addEventListener('click', deleteSelectedOutputTemplate);
loadModelsButton.addEventListener('click', loadLlmModels);
llmProviderInputs.forEach((input) => {
  input.addEventListener('change', () => {
    updateProviderConfiguration();
    checkSelectedProviderConnection()
      .then(() => input.value === 'openai' && loadAccountModels('openai'))
      .catch((error) => setConfigStatus(error.message, true));
  });
});
checkOAuthStatusButton.addEventListener('click', checkSelectedProviderConnection);
loadAccountModelsButtons.forEach((button) => {
  button.addEventListener('click', () => {
    loadAccountModels(button.dataset.loadAccountModels);
  });
});
openaiModelInput.addEventListener('change', () => populateAccountEffortOptions('openai'));
copyGeneratedTextButton.addEventListener('click', () => {
  copyActiveGeneratedText().catch((error) => showError(error.message));
});
refreshGeneratedTextButton.addEventListener('click', () => {
  refreshActiveGeneratedText();
});
saveTranscriptionButton.addEventListener('click', () => {
  saveTranscriptionEdits().catch((error) => showError(error.message));
});
stopWorkflowButton.addEventListener('click', () => {
  stopActiveWorkflow().catch((error) => showError(error.message));
});
minimizeStatusButton.addEventListener('click', minimizeStatusOverlay);
restoreStatusButton.addEventListener('click', restoreStatusOverlay);
playYoutubeButton.addEventListener('click', () => showMediaOverlay('youtube'));
playMp3Button.addEventListener('click', () => showMediaOverlay('mp3'));
transcriptionOutput.addEventListener('input', () => {
  activeTranscriptionText = transcriptionOutput.value;
});

window.setInterval(updateStatusElapsed, 1000);

tabButtons.forEach((button) => {
  button.addEventListener('click', () => setActiveTab(button.dataset.tab));
});

async function initializeApp() {
  await loadOutputTemplates('default', 'default');
  await loadHistory();
  await reconnectActiveJob();
}

initializeApp().catch((error) => showError(error.message));
