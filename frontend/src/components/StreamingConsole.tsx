"use client";

import { useEffect, useRef } from "react";
import Markdown from "react-markdown";

type Props = {
  text: string;
  transcript: string;
  transcriptionMs: number | null;
  firstTokenMs: number | null;
  totalMs: number | null;
  running: boolean;
};

export default function StreamingConsole({
  text, transcript, transcriptionMs, firstTokenMs, totalMs, running,
}: Props) {
  const output = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = output.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [text]);

  const metrics = [
    ["Transcription", transcriptionMs],
    ["Time to first text", firstTokenMs],
    ["Total duration", totalMs],
  ] as const;

  return (
    <section className="space-y-3 rounded border p-4" aria-label="Live analysis">
      <h2 className="text-lg font-semibold">Live analysis</h2>
      {transcript && <p><strong>Transcript</strong> · {transcript}</p>}
      <div
        ref={output}
        className="max-h-72 min-h-16 space-y-2 overflow-y-auto break-words [&_ol]:list-decimal [&_ul]:list-disc [&_ol]:pl-5 [&_ul]:pl-5"
        aria-live="polite"
      >
        {text ? <Markdown skipHtml>{text}</Markdown> : running ? "Waiting for analysis…" : null}
      </div>
      <dl className="grid gap-2 border-t pt-3 text-sm sm:grid-cols-3">
        {metrics.map(([label, duration]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{duration === null ? "—" : `${duration.toLocaleString()} ms`}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
