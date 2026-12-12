"use client";

import { ScanLine, Upload } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import GroundingCanvas, { type Box } from "@/components/GroundingCanvas";
import MediaUploader from "@/components/MediaUploader";
import StreamingConsole from "@/components/StreamingConsole";
import { streamAnalysis } from "@/lib/sse_client";

export default function Home() {
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [query, setQuery] = useState("Locate the red rectangle.");
  const [audio, setAudio] = useState<File | null>(null);
  const [micBusy, setMicBusy] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [text, setText] = useState("");
  const [transcriptionMs, setTranscriptionMs] = useState<number | null>(null);
  const [firstTokenMs, setFirstTokenMs] = useState<number | null>(null);
  const [totalMs, setTotalMs] = useState<number | null>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function clearResults() {
    setTranscript("");
    setText("");
    setTranscriptionMs(null);
    setFirstTokenMs(null);
    setTotalMs(null);
    setBoxes([]);
    setError("");
  }

  function chooseImage(file: File | null) {
    if (running) return;
    if (file && !["image/png", "image/jpeg"].includes(file.type)) {
      setError("Choose a PNG or JPEG image.");
      return;
    }
    setImage(file);
    setPreview(file ? URL.createObjectURL(file) : "");
    clearResults();
  }

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!image || running || micBusy) return;

    clearResults();
    setRunning(true);
    const startedAt = performance.now();
    let receivedText = false;
    try {
      await streamAnalysis(image, query, (event) => {
        if (event.type === "transcript") {
          setTranscript(event.data);
        } else if (event.type === "transcription_ms") {
          setTranscriptionMs(Number(event.data));
        } else if (event.type === "text") {
          if (!receivedText && event.data.trim()) {
            setFirstTokenMs(Math.round(performance.now() - startedAt));
            receivedText = true;
          }
          setText((current) => current + event.data);
        } else if (event.type === "box") {
          const box: Box = JSON.parse(event.data);
          setBoxes((current) => [...current, box]);
        } else if (event.type === "error") {
          setError(event.data);
        }
      }, audio);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Analysis failed.");
    } finally {
      setTotalMs(Math.round(performance.now() - startedAt));
      setRunning(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <h1 className="text-2xl font-semibold">Multimodal Grounding</h1>
      <form onSubmit={analyze} className="space-y-3">
        <label
          className="block cursor-pointer rounded border border-dashed p-4 focus-within:ring-2"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files[0];
            if (file) chooseImage(file);
          }}
        >
          <span className="flex items-center gap-2">
            <Upload size={16} aria-hidden="true" />
            {image ? image.name : "Drop a PNG or JPEG here, or choose a file."}
          </span>
          <input
            className="sr-only"
            type="file"
            accept="image/png,image/jpeg"
            disabled={running}
            onChange={(event) => {
              chooseImage(event.target.files?.[0] ?? null);
              event.target.value = "";
            }}
          />
        </label>
        <label className="block">
          Query
          <input
            className="block w-full rounded border p-2"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <MediaUploader
            disabled={running}
            onBusyChange={setMicBusy}
            onRecording={setAudio}
            onError={setError}
          />
          {audio && (
            <>
              <span>Recording ready</span>
              <button type="button" disabled={running || micBusy} onClick={() => setAudio(null)}>
                Remove
              </button>
            </>
          )}
        </div>
        <button
          className="inline-flex items-center gap-2 rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50"
          disabled={!image || running || micBusy}
        >
          <ScanLine size={16} aria-hidden="true" />
          {running ? "Analyzing…" : "Analyze"}
        </button>
      </form>
      {preview && <GroundingCanvas preview={preview} boxes={boxes} />}
      {error && <p role="alert">{error}</p>}
      <StreamingConsole
        text={text}
        transcript={transcript}
        transcriptionMs={transcriptionMs}
        firstTokenMs={firstTokenMs}
        totalMs={totalMs}
        running={running}
      />
    </main>
  );
}
