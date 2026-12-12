"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type Props = {
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onRecording: (file: File | null) => void;
  onError: (message: string) => void;
};

export default function MediaUploader({ disabled, onBusyChange, onRecording, onError }: Props) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mounted = useRef(false);
  const [recording, setRecording] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!recording) return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const recorder = recorderRef.current;
      if (!recorder) return;
      if (recorder.state !== "inactive") recorder.stop();
      recorder.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function startRecording() {
    const mimeType = "audio/webm";
    if (!navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported(mimeType)) {
      onError("WebM microphone recording is unavailable in this browser.");
      return;
    }

    setWaiting(true);
    onBusyChange(true);
    onError("");
    let microphone: MediaStream | undefined;
    try {
      microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        microphone.getTracks().forEach((track) => track.stop());
        return;
      }

      const recorder = new MediaRecorder(microphone, { mimeType });
      const chunks: Blob[] = [];
      let failed = false;
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        failed = true;
        if (mounted.current) onError("Recording failed.");
      };
      recorder.onstop = () => {
        recorder.stream.getTracks().forEach((track) => track.stop());
        recorderRef.current = null;
        if (!mounted.current) return;
        setRecording(false);
        setWaiting(false);
        onBusyChange(false);
        if (failed) return;
        if (chunks.length === 0) {
          onError("The recording was empty.");
          return;
        }
        onRecording(new File(chunks, "query.webm", { type: recorder.mimeType }));
      };

      recorder.start();
      recorderRef.current = recorder;
      onRecording(null);
      setSeconds(0);
      setRecording(true);
      setWaiting(false);
    } catch (error) {
      microphone?.getTracks().forEach((track) => track.stop());
      if (!mounted.current) return;
      setWaiting(false);
      onBusyChange(false);
      onError(error instanceof Error ? error.message : "Could not start the microphone.");
    }
  }

  function toggleRecording() {
    if (!recording) {
      void startRecording();
      return;
    }
    if (recorderRef.current?.state === "recording") {
      setWaiting(true);
      recorderRef.current.stop();
    }
  }

  return (
    <button
      type="button"
      className="inline-flex items-center gap-2 rounded border px-3 py-2 disabled:opacity-50"
      disabled={disabled || waiting}
      onClick={toggleRecording}
    >
      {recording ? <Square size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
      {waiting ? "Please wait…" : recording ? `Stop recording · ${seconds}s` : "Record audio"}
    </button>
  );
}
