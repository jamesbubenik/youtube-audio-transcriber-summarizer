# YouTube Audio Transcriber Summarizer

A local-first Node.js dashboard that turns a YouTube URL into an MP3, a Whisper transcript, and a structured LM Studio summary.

This project demonstrates a practical automation workflow rather than a hosted SaaS product. It is designed to run on a developer workstation, bind to `127.0.0.1` by default, and keep generated files inside the project directory.

## Why This Exists

Long technical videos are useful, but reviewing them later is slow. This app automates the repeatable work:

1. Download audio from a YouTube URL.
2. Transcribe the audio locally with Whisper.
3. Summarize the transcript with a locally running LLM through LM Studio.
4. Preserve the MP3, transcript, summary, source URL, channel name, favorites, and searchable history.

The business problem is knowledge capture: converting unstructured video content into searchable, reusable notes without sending transcripts to a hosted AI API.

## Skills Demonstrated

- Node.js and Express API design
- Safe subprocess execution with argument arrays instead of raw shell strings
- Local CLI integration with `yt-dlp` and Whisper
- OpenAI-compatible API integration with LM Studio
- Local file lifecycle management and filename sanitization
- Browser UI state management with plain JavaScript
- GitHub Flavored Markdown rendering with sanitization
- Search, favorites, editable transcripts, and local history
- Configuration persistence for prompts, output structure, LLM URL, API key, and model
- Focused automated tests for utilities, command construction, prompt formatting, and workflow errors

## Demo Screenshots

### Summary Page

The main view shows history on the left and the generated markdown summary on the right.

![Summary page](screenshots/main_page_1.png)

### Transcription Page

The transcription tab provides an editable transcript with save support.

![Transcription page](screenshots/main_page_2.png)

### Favorites

History items can be favorited and filtered from the history toolbar.

![Favorites functionality](screenshots/favorites.png)

### Search

Search opens as a focused overlay and matches against title, channel, summary, and transcription content.

![Search dialog](screenshots/search.png)

Search results are shown directly in the history panel.

![Search results](screenshots/search_results.png)

### Video Processing Workflow

Processing begins from a centered URL prompt.

![Process video input](screenshots/process_video_1.png)

The workflow overlay tracks metadata, MP3 download, transcription, and summarization progress.

![Process video workflow](screenshots/process_video_2.png)

### Built-In Media Playback

The app can play the original YouTube video in an overlay.

![YouTube playback](screenshots/video_play.png)

The downloaded MP3 can also be played in the same interface, with optional transcript read-along.

![MP3 playback](screenshots/mp3_play.png)

### Configuration

The configuration screen supports LLM URL/API key/model selection, prompt editing, strict rules, and JSON output sections.

![Configuration screen](screenshots/config.png)

## Architecture

```text
Browser UI
  |
  | POST /api/process
  v
Express backend
  |
  +-- youtubeService     -> yt-dlp metadata and MP3 download
  +-- whisperService     -> local Whisper CLI transcription
  +-- summaryService     -> LM Studio chat completions
  +-- historyService     -> DATA/history.json and file links
  +-- summaryConfig      -> DATA/summary-config.json
  +-- fileService        -> output folders and cleanup
```

The backend starts a processing job and the frontend polls `/api/jobs/:id` for status. Generated files are written to project-local folders and are served back through guarded file routes.

## Repository Structure

```text
.
├── public/                 # Dark-mode browser UI
├── src/
│   ├── routes/             # Express API routes
│   ├── services/           # yt-dlp, Whisper, LM Studio, history, files
│   ├── utils/              # timestamp, filename, logging, URL validation
│   ├── config.js
│   └── server.js
├── tests/                  # Node test runner tests
├── screenshots/            # README screenshots
├── MP3/                    # Generated audio files, ignored except .gitkeep
├── TRANSCRIPTION/          # Generated transcripts, ignored except .gitkeep
├── SUMMARY/                # Generated summaries, ignored except .gitkeep
├── DATA/                   # Local history/config JSON, ignored
├── .env.example
├── .gitignore
├── AGENTS.md
├── start-server.ps1
└── stop-server.ps1
```

## Prerequisites

- Node.js 18 or newer
- `yt-dlp` installed and available from the command line
- Whisper CLI installed and available from the command line
- LM Studio installed with its local server running

Whisper and its Python/runtime dependencies are intentionally treated as workstation prerequisites. They are not installed by this Node project.

Verify external tools:

```powershell
yt-dlp --version
whisper --help
```

## Windows Setup

Install Node.js from <https://nodejs.org/>.

Install `yt-dlp`:

```powershell
winget install yt-dlp.yt-dlp
```

Or install with Python:

```powershell
pip install -U yt-dlp
```

Install Node dependencies:

```powershell
npm install
```

Create a local environment file if you want to override defaults:

```powershell
Copy-Item .env.example .env
```

Start LM Studio's local server, then run the app:

```powershell
npm start
```

Open:

```text
http://127.0.0.1:3000
```

PowerShell helpers are also included:

```powershell
.\start-server.ps1
.\stop-server.ps1
```

## macOS/Linux Notes

Install Node.js using your package manager or <https://nodejs.org/>.

Install `yt-dlp` using your package manager, Homebrew, or Python:

```bash
python3 -m pip install -U yt-dlp
```

Then run:

```bash
npm install
npm start
```

## Environment Configuration

`.env.example`:

```text
PORT=3000
HOST=127.0.0.1
LM_STUDIO_BASE_URL=http://localhost:1234/v1
LM_STUDIO_API_KEY=
LM_STUDIO_MODEL=local-model
WHISPER_MODEL=turbo
LOG_LEVEL=ERROR
```

Notes:

- `HOST` defaults to `127.0.0.1` because this is a local utility.
- `LM_STUDIO_BASE_URL` points to LM Studio's OpenAI-compatible API.
- `LM_STUDIO_API_KEY` is optional for local LM Studio setups.
- `LM_STUDIO_MODEL` should match a model exposed by LM Studio.
- `WHISPER_MODEL` defaults to `turbo`.
- `LOG_LEVEL` supports `DEBUG`, `INFO`, `WARN`, and `ERROR`. The default is `ERROR` to keep local logs quiet unless failures occur.

Logs are written to `log.txt`. When the file reaches 5 MB, it rotates to `log.1.txt`.

## LM Studio Workflow

In LM Studio:

1. Download a chat model.
2. Start the local server.
3. Confirm the API URL, normally `http://localhost:1234/v1`.
4. Use the app's configuration page to load available models and save the selected model.

When a new model is saved, the app attempts to unload the previous LM Studio model and then load the newly selected one.

The summary request uses:

```text
POST /chat/completions
```

## Output Files

These folders are created automatically at startup:

- `MP3/`
- `TRANSCRIPTION/`
- `SUMMARY/`
- `DATA/`

One timestamp is generated per workflow run and reused across related files:

```text
YYYYMMDDHHMMSS-sanitized-video-title.ext
```

Example:

```text
20260518143122-how-to-build-a-nodejs-app.mp3
20260518143122-how-to-build-a-nodejs-app.txt
20260518143122-how-to-build-a-nodejs-app-summary.txt
```

Titles are converted to lowercase kebab-case, filesystem-unsafe characters are removed, and names are shortened to reduce path-length issues.

## Example Summary Output

Summaries are saved as `.txt` files but formatted as GitHub Flavored Markdown:

```markdown
## Summary

The video explains how to structure a local Node.js automation workflow for processing YouTube content. It focuses on separating command execution, transcription, summarization, and file storage into maintainable service modules.

## Key Takeaways

- The workflow keeps generated files in project-local folders for easy review.
- External CLI calls are built as argument arrays to reduce shell injection risk.
- The summarization prompt is configurable so output structure can evolve without code changes.

## Overall Usefulness

- Usefulness: High for local research and documentation workflows.
- Technical Depth: Moderate.
- Actionability: Directly applicable to local video note-taking.
- Recommended For: Developers who want private, workstation-based summarization.
```

## API Overview

Start processing:

```http
POST /api/process
Content-Type: application/json
```

```json
{
  "url": "https://www.youtube.com/watch?v=..."
}
```

Useful local endpoints:

```text
GET    /api/health
GET    /api/jobs/:id
GET    /api/history
GET    /api/history/:id
PATCH  /api/history/:id/favorite
PATCH  /api/history/:id/transcription
POST   /api/history/:id/refresh-summary
POST   /api/history/:id/refresh-transcription
DELETE /api/history/:id
GET    /api/files/:kind/:filename
GET    /api/config
PUT    /api/config
POST   /api/config/models
POST   /api/config/reset
```

## Tests

Automated tests avoid real YouTube downloads, Whisper execution, and LM Studio calls. External integrations are covered through argument construction and mocked fetch/runner behavior.

Run:

```powershell
npm test
```

Coverage includes:

- Timestamp formatting
- Filename sanitization
- YouTube URL validation
- yt-dlp and Whisper command argument construction
- Workflow error mapping
- Summary prompt formatting and markdown repair
- Summary configuration validation
- LM Studio model load/unload request construction
- Logging level behavior

## CI

The repository includes a GitHub Actions workflow at `.github/workflows/node-ci.yml` that installs dependencies and runs `npm test` on pull requests and pushes to `main`.

The CI intentionally does not run live YouTube downloads, Whisper transcription, or LM Studio summarization because those require local workstation tools and models.

## Troubleshooting

`yt-dlp failed`

- Run `yt-dlp --version`.
- Update `yt-dlp`.
- Confirm the URL is reachable and is not playlist-only.

`Whisper CLI failed`

- Run `whisper --help`.
- Confirm the selected model is available.
- Try a smaller model by setting `WHISPER_MODEL=base` or `WHISPER_MODEL=tiny`.

`LM Studio summarization failed`

- Start LM Studio's local server.
- Confirm `LM_STUDIO_BASE_URL`.
- Confirm the configured model is available.
- Use the config screen to reload models and save the active model.

`spawn EPERM` on Windows

- Restart the app from a normal PowerShell terminal.
- Confirm antivirus or policy controls are not blocking local CLI execution.

Need more detail:

- Check `log.txt`.
- Temporarily set `LOG_LEVEL=DEBUG` while diagnosing local setup issues.

## Scope And Limitations

This is a local portfolio/demo project, not a production web service.

- It is not designed for public hosting.
- It does not implement user accounts, authorization, quotas, or distributed workers.
- It depends on locally installed tools and models.
- It does not run live external downloads in automated tests.
- It prioritizes clear local workflow automation over cloud deployment.

Those constraints are intentional and keep the project focused on practical local AI tooling.
