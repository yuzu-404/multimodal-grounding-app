# Multimodal Grounding App

An AD 331 application that accepts an image and a typed or spoken query.
FastAPI streams the analysis and bounding boxes to a Next.js interface.
The interface displays the transcript, Markdown analysis, timings, and an
interactive overlay.

## Architecture

```mermaid
sequenceDiagram
    actor User
    participant UI as Next.js and GroundingCanvas
    participant API as FastAPI
    participant ASR as Whisper
    participant VLM as GPT-4o
    User->>UI: Select image and type or record query
    UI->>API: POST multipart image, query, and optional audio
    Note over API: Resize and encode the image
    opt Audio provided
        API->>ASR: Transcribe recording
        ASR-->>API: Transcript
        API-->>UI: Transcript and transcription time
    end
    API->>VLM: Send prepared image and effective query
    loop Model output
        VLM-->>API: Text and box tag fragments
        API-->>UI: SSE text or validated box event
        Note over UI: Append text or draw box over image
    end
```

## Local setup

Use Python 3.11 through uv, Node.js 24 with npm, and Chrome for microphone
recording. From the repo root, copy the environment template and put your
OpenAI API key in the local file.

```bash
cp -n backend/.env.example backend/.env
```

In the backend terminal:

```bash
cd backend
uv sync --locked
uv run uvicorn src.main:app --reload --port 8000
```

In a second terminal, from the repo root:

```bash
cd frontend
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Upload a PNG or JPEG
and enter a query, or use **Record audio** and stop when ready. Click
**Analyze**. The transcript is used as the query when audio is provided.

| Setting | Location | Value or purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | `backend/.env` | Required for the GPT-4o and Whisper API calls. Git ignores this file. |
| `PORT` | Backend template | Documents port 8000. The Uvicorn command and Compose mapping set the actual port. |
| Allowed frontend origin | Backend CORS configuration | `http://localhost:3000` |
| Analysis API URL | Frontend SSE client | `http://localhost:8000/analyze` |

## Docker Compose demo

Set up `backend/.env` as described above. With Docker running and host
ports 3000 and 8000 available, run from the repo root:

```bash
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000). Use that hostname
because it matches the backend CORS configuration. A host-side check is
`curl -fsS http://localhost:8000/health`. The Compose configuration injects
the API key at runtime and the Docker build excludes local environment files.
To stop the demo, run `docker compose down` from the repo root.

## Bounding box coordinates and streaming

Boxes use integer coordinates in `[ymin, xmin, ymax, xmax]` order on a
0–1000 scale, with the origin at the top left. The backend buffers partial
tags until a closing delimiter arrives, validates the four coordinates,
and emits each valid box as JSON. Text and boxes travel as separate SSE
events. The browser buffers incomplete SSE lines and dispatches each
event after its blank-line separator.

The image sets the overlay dimensions. The SVG uses a 1000 × 1000
viewBox and scales in each direction to the displayed image. For a point
`(x, y)`, the displayed offsets are
`(x / 1000 × imageWidth, y / 1000 × imageHeight)`. The automated test
checks the same box at two viewport sizes. The model estimates box
coordinates, so boxes can be loose even when scaling is correct.

## Tests

From the repo root:

```bash
uv run --directory backend pytest -v
```

With the frontend running on port 3000:

```bash
cd frontend
npx playwright install chromium
npx playwright test tests/e2e_smoke.spec.ts
```

The automated tests mock model responses. The last local run passed
five backend tests and one browser smoke test. The backend suite covers
EXIF orientation, image resizing, WebM payload construction, SSE formatting,
coordinate validation, and split tags. The smoke test covers exact
box projection, resizing, hover details, and the visibility toggle.

## AI audit

The first draft used a sample SSE response to test the interface between
the backend and frontend. Later revisions added live visual grounding
and audio transcription. Audit findings and verification are in
[ai_prompt_log.md](ai_prompt_log.md), including missing prose in one
run, box parser diagnostics, and an adjustment to the browser test's
measurement of SVG coordinates.
