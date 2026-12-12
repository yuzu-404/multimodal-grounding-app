import os
from pathlib import Path
from time import perf_counter

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from sse_starlette import EventSourceResponse
from openai import APIError, BadRequestError
from starlette.concurrency import run_in_threadpool

from .media_processor import prepare_image, transcribe_audio
from .multimodal_engine import stream_analysis

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
app = FastAPI(title="Multimodal Grounding API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["GET", "POST"],
)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/analyze")
async def analyze(
    image: UploadFile = File(...),
    query: str = Form("Describe the visible contents of this image."),
    audio: UploadFile | None = File(None),
):
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key or api_key == "your_openai_key_here":
        raise HTTPException(status_code=503, detail="Set OPENAI_API_KEY in backend/.env.")

    image_bytes = await image.read(MAX_UPLOAD_BYTES + 1)
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 10 MB or smaller.")

    try:
        jpeg_bytes, _, _ = await run_in_threadpool(prepare_image, image_bytes)
    except (OSError, Image.DecompressionBombError) as error:
        raise HTTPException(status_code=422, detail="Upload a valid PNG or JPEG.") from error

    transcript = ""
    transcription_ms = 0
    if audio is not None:
        extension = Path(audio.filename or "").suffix.lower()
        if extension not in {".webm", ".wav", ".mp3"}:
            raise HTTPException(status_code=415, detail="Upload WebM, WAV, or MP3 audio.")

        audio_bytes = await audio.read(MAX_UPLOAD_BYTES + 1)
        if len(audio_bytes) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Audio must be 10 MB or smaller.")
        if not audio_bytes:
            raise HTTPException(status_code=422, detail="Audio file is empty.")

        try:
            started_at = perf_counter()
            transcript = await transcribe_audio(audio_bytes, extension, api_key)
            transcription_ms = round((perf_counter() - started_at) * 1000)
        except BadRequestError as error:
            raise HTTPException(status_code=422, detail="Could not read the audio file.") from error
        except APIError as error:
            raise HTTPException(status_code=502, detail="Audio transcription failed.") from error

        if not transcript:
            raise HTTPException(status_code=422, detail="No speech was detected.")

    async def stream_events():
        if transcript:
            yield {"event": "transcript", "data": transcript}
            yield {"event": "transcription_ms", "data": str(transcription_ms)}
        async for event in stream_analysis(jpeg_bytes, transcript or query, api_key):
            yield event

    return EventSourceResponse(stream_events())
