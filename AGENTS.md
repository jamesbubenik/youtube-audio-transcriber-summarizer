# AGENTS.md

Guidance for Codex and other coding agents working on this project.

## Project Overview

This project is a local Node.js web application for processing YouTube URLs. The app should let a user paste a YouTube URL into a dark-mode browser UI, click a button, and run a local workflow that:

1. Downloads the YouTube video's audio as an MP3 using `yt-dlp`.
2. Transcribes the MP3 using the locally installed Whisper CLI.
3. Summarizes the transcription using LM Studio's local OpenAI-compatible API.
4. Stores generated files in project-local output folders.

This is intended as a local personal utility. Do not design it as a public web service unless the user explicitly asks for that.

## Expected Stack

- Runtime: Node.js
- Backend: Express
- Frontend: browser-based dark-mode UI
- YouTube download tool: `yt-dlp`
- Transcription tool: OpenAI Whisper CLI
- Summarization: LM Studio local server using OpenAI-compatible chat completions

Whisper CLI and related dependencies are assumed to already be installed on the system. The README should document this assumption clearly.

## Project Structure

Prefer this structure unless the repository already establishes a different one:

```text
/
  README.md
  AGENTS.md
  package.json
  .env.example
  .gitignore
  src/
    server.js
    config.js
    services/
      youtubeService.js
      whisperService.js
      summaryService.js
      fileService.js
    routes/
      processRoutes.js
    utils/
      sanitizeFilename.js
      timestamp.js
      validateYoutubeUrl.js
  public/
    index.html
    styles.css
    app.js
  MP3/
  TRANSCRIPTION/
  SUMMARY/
  tests/
```

Create the output folders automatically at startup if they do not exist:

- `MP3/`
- `TRANSCRIPTION/`
- `SUMMARY/`

## File Naming Rules

All generated files must use one timestamp per workflow run. Reuse that same timestamp for the MP3, transcription, and summary.

Format:

```text
YYYYMMDDHH24MISS-sanitized-video-title.ext
```

Examples:

```text
20260518143122-how-to-build-a-nodejs-app.mp3
20260518143122-how-to-build-a-nodejs-app.txt
20260518143122-how-to-build-a-nodejs-app-summary.txt
```

Filename requirements:

- Use a 24-hour timestamp.
- Sanitize titles for Windows, macOS, and Linux.
- Avoid invalid characters such as `< > : " / \ | ? *`.
- Avoid shell-sensitive characters where practical.
- Prefer lowercase kebab-case titles.
- Keep filenames reasonably short to reduce path-length issues.

## Command Execution Rules

Use safe subprocess APIs. Prefer `spawn` or `execFile` over raw shell command strings.

Do not pass unsanitized user input to a shell.

Recommended command patterns:

```text
yt-dlp --print title <url>
yt-dlp -x --audio-format mp3 -o MP3/<timestamp-title>.%(ext)s <url>
whisper <mp3-path> --model <model> --output_format txt --output_dir TRANSCRIPTION
```

If Whisper creates its own output filename, rename or move the generated transcript so it follows the required project filename format.

## LM Studio Integration

Use LM Studio's local OpenAI-compatible API.

Default base URL:

```text
http://localhost:1234/v1
```

Expected endpoint:

```text
POST /chat/completions
```

Read these values from environment variables:

```text
LM_STUDIO_BASE_URL=http://localhost:1234/v1
LM_STUDIO_MODEL=local-model
WHISPER_MODEL=base
PORT=3000
```

The summary prompt should produce a useful structured summary with:

- Short overview
- Key points
- Important details
- Action items or takeaways, when present

## Frontend Expectations

The UI should be a practical dark-mode utility dashboard.

Include:

- YouTube URL input
- Primary process button
- Disabled/loading states while processing
- Workflow status display
- Result filenames
- Summary display
- Error display

Avoid marketing-page patterns, decorative hero sections, and unnecessary visual clutter. Prioritize readability, clear states, and operational usefulness.

## Backend API

Provide a processing endpoint similar to:

```text
POST /api/process
```

Request:

```json
{
  "url": "https://www.youtube.com/watch?v=..."
}
```

Success response:

```json
{
  "success": true,
  "videoTitle": "Original YouTube Title",
  "timestamp": "20260518143122",
  "files": {
    "mp3": "MP3/20260518143122-title.mp3",
    "transcription": "TRANSCRIPTION/20260518143122-title.txt",
    "summary": "SUMMARY/20260518143122-title-summary.txt"
  },
  "summary": "..."
}
```

Error response:

```json
{
  "success": false,
  "error": "Readable error message"
}
```

## Validation And Safety

- Validate that submitted URLs are YouTube URLs before processing.
- Bind the server to localhost by default.
- Store all generated files inside the project directory.
- Use `path.join` for cross-platform paths.
- Do not hardcode absolute paths.
- Log useful backend errors without leaking unnecessary internals to the frontend.
- Handle missing `yt-dlp`, missing Whisper CLI, and unavailable LM Studio with clear error messages.

## README Requirements

Keep `README.md` accurate and practical. It should include:

- Project overview
- Prerequisites
- Windows-first setup instructions
- macOS/Linux notes where helpful
- Node dependency installation
- `yt-dlp` installation or availability expectations
- Whisper CLI assumption
- How to verify Whisper:

```text
whisper --help
```

- How to verify `yt-dlp`:

```text
yt-dlp --version
```

- How to start LM Studio's local server
- Environment variable configuration
- How to run the app
- Output folder explanation
- Filename format explanation
- Troubleshooting

## Testing Expectations

Do not rely on real YouTube downloads in automated tests.

Add focused tests for:

- Timestamp generation
- Filename sanitization
- YouTube URL validation
- Command argument construction where practical

Structure services so external command execution can be mocked.

## Development Notes

- Keep implementation straightforward and maintainable.
- Follow existing project conventions when present.
- Use async/await consistently.
- Keep changes scoped to the requested behavior.
- Do not introduce unrelated refactors.
- Prefer small utility modules for reusable behavior.
- When editing frontend code, verify the UI in a browser when possible.
- When editing backend workflow code, run the relevant tests or at least syntax/startup checks.

