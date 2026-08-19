# VidSift

VidSift is a private, workstation-focused Node.js application that turns YouTube videos, channels, and playlists into downloaded MP3 audio, Whisper transcripts, and structured summaries from an OpenAI API-compatible LLM.

It runs as a local Express server, binds to `127.0.0.1` by default, and stores generated files inside the project. It is intended as a personal utility rather than a public web service.

![VidSift processing a YouTube channel](screenshots/channel_workflow.png)

## What It Supports

- Individual YouTube videos
- Full YouTube channels
- YouTube playlists, including watch URLs that contain both `v=` and `list=`
- MP3 extraction through `yt-dlp`
- Local transcription through the installed Whisper CLI
- Structured GitHub Flavored Markdown summaries through an OpenAI API-compatible chat-completions service
- Optional account-backed summaries through the installed Codex or Claude CLI and their saved OAuth sessions
- Persistent history, favorites, editable transcripts, search, media playback, collection refresh, and file cleanup

VidSift classifies any valid YouTube URL containing a non-empty `list=` parameter as a playlist. Channel and playlist jobs discover and process every video in the collection. Playlist videos show their source channel below the video title in the Library.

## Application Workflow

1. Click **Process URL** and submit a supported YouTube URL. Pasting a YouTube URL into the application also opens and fills the URL prompt.
2. VidSift reads video or collection metadata with `yt-dlp`.
3. For a channel or playlist, it creates a collection folder and identifies all videos in the collection.
4. It downloads each video's audio as MP3.
5. It transcribes the MP3 with Whisper.
6. Unless **Transcription only** was selected, it sends the transcript to the
   selected OpenAI-compatible, OpenAI account, or Anthropic account provider.
7. It saves the MP3, transcript, optional summary, metadata, and workflow state.

Collection jobs skip videos already marked `COMPLETE`. Videos marked `ERROR`, `PENDING`, or interrupted while `IN_PROGRESS` are eligible for retry when the collection is refreshed.

## Processing Status And Failure Handling

The workflow window reports metadata, download, transcription, summarization, and completion status, including elapsed time and per-collection progress.

- The workflow window can be minimized while processing continues.
- Reloading or reopening the browser reconnects to a workflow that is still
  running on the server and restores its status, progress, and stop controls.
- A restore control appears in the lower-left above the help button. It displays a spinner while work is active.
- Channel and playlist jobs can be stopped after the current video finishes.
- Only one channel or playlist job runs at a time, so each video's MP3 download
  and Whisper transcription finish before the next video begins.
- A failure for one collection video does not stop the rest of the collection.
- Members-only videos are detected from yt-dlp availability metadata, skipped,
  and excluded from later refresh retries. Public videos continue processing.
- Failed videos remain marked `ERROR`, retain a readable failure reason, and can be retried by refreshing the collection.
- Transient `yt-dlp` transport failures such as HTTP 403/429, timeouts, DNS failures, and selected server errors are retried automatically. The complete extraction is rerun so `yt-dlp` obtains a fresh media URL.

## Library

The left Library pane groups saved items into folders:

- **Individual Videos** is always locked at the top.
- Channels and playlists have distinct folder icons and their own backend output folders.
- Folders can be expanded or collapsed.
- Channel and playlist folders can be refreshed, pinned, or deleted.
- Videos can be favorited or deleted.

### Ordering And Pinning

- Drag channel and playlist folders to rearrange them.
- Drag videos to rearrange items within the same folder.
- **Individual Videos** cannot be moved.
- Pinned folders are locked directly below Individual Videos. Multiple pinned folders retain their pin order until unpinned.
- Starred videos are locked at the top of their folder until unstarred.
- Drag-and-drop ordering, pinned folders, and collapsed folders persist in browser storage.
- Reordering is disabled while a search or favorites-only filter is active so filtered views cannot produce ambiguous ordering.

Favorites themselves are stored in application history, not only in browser storage.

### Search And Favorites

- Search matches video title, collection/channel name, source URL, summary text, and transcript text.
- The star toolbar button filters the Library to favorites.
- Starred videos remain at the top of each folder in the normal Library view.

## Reviewing Results

Select a Library item to open its generated content.

- **Summary** renders sanitized GitHub Flavored Markdown.
- **Transcription** provides an editable text area.
- **Copy** copies the active tab's content.
- **Refresh** regenerates the summary or reruns transcription, depending on the active tab. Choose an output template in the regeneration dialog; refreshing a transcript also regenerates its summary with that template.
- **Save** appears only on the Transcription tab and saves transcript edits. It is located at the bottom-right of the main panel.
- The YouTube player opens the original video in an overlay.
- The MP3 player plays the downloaded audio and can show the transcript for read-along.

## Summary Configuration

The configuration screen supports:

- OpenAI API-compatible base URL
- Optional API key
- Model discovery and model selection
- Provider selection between OpenAI-compatible/local HTTP, OpenAI account OAuth through Codex, and Anthropic account OAuth through Claude
- OpenAI account model and reasoning controls, with Anthropic settings derived from Claude CLI
- System prompt editing
- Strict output rules
- JSON-defined output sections
- Named output templates that save the system prompt, strict rules, and output sections together
- Resetting the configuration to application defaults

Configuration is stored in `DATA/summary-config.json`. The API key is stored there when supplied, so protect that local file appropriately.
Saved output templates are stored separately in `DATA/output-templates.json`. Choose a template in the processing dialog before starting a new import or collection refresh. **Default** is a permanent, read-only built-in template that always matches the output prompt, rules, and sections restored by **Reset Defaults**. Saving the main summary configuration does not change this template. User-created templates can be created, updated, and deleted independently.

The configured service must expose:

```text
POST /chat/completions
```

Model discovery uses the provider's OpenAI-compatible models endpoint.

## Architecture

```text
Browser UI
  |
  | POST /api/process
  v
Express backend
  |
  +-- youtubeService       -> collection discovery and MP3 extraction with yt-dlp
  +-- whisperService       -> Whisper CLI transcription
  +-- summaryService       -> provider routing and summary formatting
  +-- oauthLlmService      -> Codex/Claude CLI OAuth summarization
  +-- historyService       -> persistent history and generated-file metadata
  +-- summaryConfigService -> LLM and summary-format configuration
  +-- fileService          -> output folders and cleanup
```

Processing starts as a background job. The browser polls `/api/jobs/:id` for status and can request a graceful stop for collection jobs.

## Repository Structure

```text
.
|-- public/                 # Dark-mode browser UI
|   |-- index.html
|   |-- styles.css
|   |-- app.js
|   `-- libraryOrder.js
|-- src/
|   |-- routes/             # Express API routes
|   |-- services/           # yt-dlp, Whisper, summaries, history, files
|   |-- utils/              # validation, filenames, timestamps, logging
|   |-- config.js
|   `-- server.js
|-- tests/                  # Node test runner tests
|-- screenshots/            # Current application screenshots
|-- CHANNELS/               # Generated collection folders
|-- DATA/                   # History and summary configuration
|-- .env.example
|-- package.json
|-- start-server.ps1
`-- stop-server.ps1
```

`CHANNELS/`, `DATA/`, and their required subfolders are created automatically at startup.

## Prerequisites

- Node.js 22 or newer
- Python available as `python` on Windows
- `yt-dlp` with its default dependencies/EJS challenge support
- FFmpeg available to `yt-dlp` for MP3 extraction
- Whisper CLI and its dependencies
- At least one summarization provider: an OpenAI API-compatible LLM service, a ChatGPT-authenticated Codex CLI, or a Claude-authenticated Claude CLI

Whisper, FFmpeg, Python, and their related dependencies are workstation prerequisites. They are not installed by this Node project.

Verify the required commands:

```powershell
node --version
python -m yt_dlp --version
whisper --help
ffmpeg -version
```

## Windows Setup

1. Install Node.js 22 or newer from <https://nodejs.org/>.
2. Install Python if it is not already available.
3. Install or update `yt-dlp` with its default dependencies:

   ```powershell
   python -m pip install -U "yt-dlp[default]"
   ```

   VidSift deliberately runs `python -m yt_dlp` on Windows to avoid intermittent permission and command-shim problems.

4. Install FFmpeg and ensure `ffmpeg` is available on `PATH`.
5. Install Whisper CLI and verify it with `whisper --help`.
6. Install Node dependencies:

   ```powershell
   npm install
   ```

7. Copy the optional environment template:

   ```powershell
   Copy-Item .env.example .env
   ```

8. Configure at least one summarization provider:

   - Start an OpenAI API-compatible LLM service and make a chat model available; or
   - Sign in to Codex with `codex login`; or
   - Sign in to Claude with `claude auth login`.

9. Start VidSift:

   ```powershell
   npm start
   ```

10. Open <http://127.0.0.1:3000>.

PowerShell helpers are also included:

```powershell
.\start-server.ps1
.\stop-server.ps1
```

## macOS And Linux

Install Node.js 22 or newer, Python, FFmpeg, and Whisper using the appropriate package manager. Install `yt-dlp` with:

```bash
python3 -m pip install -U "yt-dlp[default]"
```

On non-Windows systems VidSift first tries the `yt-dlp` executable and falls back to the Python module when the executable is unavailable.

Then run:

```bash
npm install
npm start
```

## Environment Configuration

The defaults in `.env.example` are:

```text
PORT=3000
HOST=127.0.0.1
LLM_BASE_URL=http://127.0.0.1:1234/v1
LLM_API_KEY=
LLM_MODEL=model-name
LLM_TIMEOUT_MS=0
WHISPER_MODEL=turbo
LOG_LEVEL=DEBUG
```

- `HOST` defaults to the loopback interface. Do not expose the app publicly without adding appropriate security controls.
- `LLM_BASE_URL` is the provider's OpenAI-compatible `/v1` base URL.
- `LLM_API_KEY` can be empty for local providers that do not require authentication.
- `LLM_MODEL` must match an available chat model.
- `LLM_TIMEOUT_MS` controls the response-header and response-body inactivity timeout for chat-completion requests. It defaults to `0`, which disables those timeouts so long-running local inference can finish. Set a positive number of milliseconds to enforce a limit.
- `WHISPER_MODEL` defaults to `turbo`.
- `LOG_LEVEL` accepts `DEBUG`, `INFO`, `WARN`, or `ERROR`.

The configuration screen can override the LLM provider, URL, API key, OpenAI-account model and reasoning settings, prompt, rules, and output sections stored in the environment defaults. Anthropic model and effort remain controlled by the Claude CLI.

## Account-Backed OAuth Providers

The configuration page offers three provider radio buttons:

- **OpenAI-compatible / Local** uses the existing HTTP chat-completions request. Configure its URL, optional API key, and model in VidSift.
- **OpenAI Account** invokes the installed Codex CLI. Run `codex login`, complete the ChatGPT browser OAuth flow, and use `codex login status` to verify the authentication method. VidSift passes the configured model and reasoning effort to an ephemeral, read-only `codex exec` run.
- **Anthropic Account** invokes the installed Claude CLI. Run `claude auth login`, complete the Claude browser OAuth flow, and use `claude auth status` to verify the session. VidSift runs Claude with tools disabled and session persistence off; the model and effort come from the Claude CLI's own active configuration and are not overridden by VidSift.

VidSift never reads or stores OAuth tokens. The official CLIs own browser login, credential storage, refresh, and request authentication. API-key environment variables are removed from account-provider child processes so selecting an OAuth provider cannot silently fall back to API-key billing. The configuration page's **Check Connection** button reports whether the selected CLI currently has the required account OAuth session.

Account-backed modes are intended only for this private workstation utility and the signed-in user's own account. Do not expose them as a public service or use them to accept requests on behalf of other users. OpenAI model availability and reasoning levels depend on the account, plan, model, and installed CLI version; Anthropic model and effort are determined by the Claude CLI configuration.

Logs are written to `log.txt`. At 5 MB, the current log rotates to `log.1.txt`.

## Output And Data Storage

Generated content is stored by Library folder:

```text
CHANNELS/
|-- Individual Videos/
|   |-- MP3/
|   |-- TRANSCRIPTION/
|   `-- SUMMARY/
|-- channel-name/
|   |-- MP3/
|   |-- TRANSCRIPTION/
|   `-- SUMMARY/
`-- playlist-playlist-name-id/
    |-- MP3/
    |-- TRANSCRIPTION/
    `-- SUMMARY/
```

Playlist folder identifiers include playlist information so a playlist remains separate from a channel with the same display name.

Generated filenames use a 24-hour workflow timestamp and a sanitized, lowercase, kebab-case title:

```text
YYYYMMDDHHMMSS-sanitized-video-title.ext
```

Example:

```text
CHANNELS/Individual Videos/MP3/20260518143122-how-to-build-a-nodejs-app.mp3
CHANNELS/Individual Videos/TRANSCRIPTION/20260518143122-how-to-build-a-nodejs-app.txt
CHANNELS/Individual Videos/SUMMARY/20260518143122-how-to-build-a-nodejs-app-summary.txt
```

The same workflow timestamp is reused for an MP3, its transcript, and its summary. A collection run also reuses its job timestamp while processing that collection.

Persistent application data is stored in:

- `DATA/history.json` for history, favorites, workflow states, collection metadata, and generated-file references
- `DATA/summary-config.json` for LLM and summary configuration
- `DATA/output-templates.json` for reusable output prompt, rule, and section templates

Deleting a Library video removes its generated files and history record. Deleting a channel or playlist folder removes all generated files and history records belonging to that collection. A deleted collection video can be discovered and processed again during a later refresh.

## API Overview

Start an individual, channel, or playlist job:

```http
POST /api/process
Content-Type: application/json

{
  "url": "https://www.youtube.com/playlist?list=PLresearch"
}
```

The import dialog also offers an unchecked **Transcription only** option. When
selected, the request includes `"transcriptionOnly": true`; VidSift downloads
and transcribes each video but does not call the LLM or create a summary file.
Refreshing a channel or playlist opens the same confirmation dialog with its
saved URL. The refresh starts only after submitting the dialog with Enter or
the **Refresh Collection** button. Collection refreshes support both
**Transcription only** and **Summary only** options. Summary-only refresh reads
each saved transcription in the collection and regenerates its summary without
downloading media or running Whisper; videos without a saved transcription are
skipped. The two options are mutually exclusive.

Available endpoints:

```text
GET    /api/health
POST   /api/process
GET    /api/jobs/active
GET    /api/jobs/:id
POST   /api/jobs/:id/stop
GET    /api/history
GET    /api/history/:id
DELETE /api/history/:id
PATCH  /api/history/:id/favorite
PATCH  /api/history/:id/transcription
POST   /api/history/:id/refresh-summary
POST   /api/history/:id/refresh-transcription
POST   /api/collections/:channelKey/refresh
DELETE /api/collections/:channelKey
GET    /api/files/:kind/:filePath
GET    /api/config
PUT    /api/config
POST   /api/config/reset
POST   /api/config/models
GET    /api/config/auth-status/:provider
GET    /api/config/account-models/:provider
GET    /api/output-templates
POST   /api/output-templates
PUT    /api/output-templates/:id
DELETE /api/output-templates/:id
```

The older `/api/channels/:channelKey` refresh and delete routes remain as compatibility aliases.

## Tests

Automated tests do not perform live YouTube downloads, Whisper runs, or LLM calls. External processes and network integrations are tested through command construction, injected runners, focused service behavior, and mocked requests.

Run the full suite:

```powershell
npm test
```

Coverage includes:

- Timestamp and filename generation
- YouTube video, channel, and playlist URL classification
- Collection identity and playlist metadata
- `yt-dlp` and Whisper command construction
- Transient `yt-dlp` retry classification and behavior
- Workflow error messages
- History identity across collections
- Folder pinning and Library item ordering
- Summary prompt construction, formatting, and Markdown repair
- Summary configuration validation
- Output-template creation, validation, updates, and deletion
- OAuth CLI argument construction, authentication parsing, and provider behavior
- Atomic history writes and collection history behavior
- Logging levels

The GitHub Actions workflow in `.github/workflows/node-ci.yml` installs dependencies and runs the same test suite without live external processing.

## Troubleshooting

### `yt-dlp` fails after several successful videos

This usually indicates a transient YouTube media URL, HTTP, rate-limit, DNS, or connection failure rather than a missing installation.

1. Check the detailed message in the application and `log.txt`.
2. Update `yt-dlp` and its default/EJS dependencies:

   ```powershell
   python -m pip install -U "yt-dlp[default]"
   ```

3. Confirm Node.js 22 or newer with `node --version`; VidSift supplies Node as the `yt-dlp` JavaScript runtime.
4. Refresh the collection to retry videos left in `ERROR` state.

VidSift automatically retries transient downloads up to three total attempts with delays between attempts. A failed collection item does not prevent later videos from processing.

### `HTTP Error 403: Forbidden`

YouTube denied a media request; this does not mean `yt-dlp` is missing. VidSift reruns the full extraction during retries to obtain a fresh media URL. If all attempts fail, update `yt-dlp`, wait if YouTube is rate-limiting requests, and refresh the collection later.

### `yt-dlp` cannot be launched

- On Windows, verify `python -m yt_dlp --version` from the same PowerShell environment used to start VidSift.
- Confirm Python is available as `python`.
- Start the server from a normal PowerShell window if a restricted process or `.cmd` shim causes `EPERM`.

### Whisper fails

- Run `whisper --help` from the same terminal.
- Confirm FFmpeg is available.
- Confirm the configured model is installed or can be loaded.
- Try a smaller model such as `base` or `tiny` through `WHISPER_MODEL` if resources are limited.

### LLM summarization fails

- For OpenAI-compatible/local mode, confirm the provider is running, reachable at the configured base URL, and exposes the selected chat-completions model.
- For OpenAI account mode, run `codex login status`. If needed, run `codex login` and complete ChatGPT OAuth again.
- For Anthropic account mode, run `claude auth status`. If needed, run `claude auth login` and complete Claude OAuth again.
- For OpenAI account mode, confirm the account has access to the selected model and reasoning level. For Anthropic account mode, confirm the model and effort configured in Claude CLI are available to the account.
- Use **Check Connection** on the configuration page after changing CLI authentication.
- Leave `LLM_TIMEOUT_MS=0` for models that can take longer than five minutes to return a non-streaming response.

### Library ordering does not change

- Clear active search and favorites-only filters before dragging.
- Individual Videos, pinned folders, and starred videos are intentionally locked.
- Folder and item order is saved in browser local storage, so a different browser profile has independent layout preferences.

### More diagnostics

- Review `log.txt` for captured command errors and workflow context.
- Set `LOG_LEVEL=DEBUG` for detailed diagnostics.

## Security And Scope

- VidSift validates submitted URLs as YouTube URLs.
- External commands use argument arrays rather than raw user-built shell strings.
- Generated-file routes validate paths and restrict access to project output locations.
- The server binds to `127.0.0.1` by default.
- There are no user accounts, authorization controls, quotas, or distributed workers.
- Do not expose this application publicly without adding authentication, authorization, request limits, and deployment hardening.
