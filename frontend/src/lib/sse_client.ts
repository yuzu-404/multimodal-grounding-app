type AnalysisEvent = { type: string; data: string };

export async function streamAnalysis(
  image: File,
  query: string,
  onEvent: (event: AnalysisEvent) => void,
  audio: File | null = null,
) {
  const form = new FormData();
  form.append("image", image);
  form.append("query", query);
  if (audio) form.append("audio", audio);

  const response = await fetch("http://localhost:8000/analyze", {
    method: "POST",
    body: form,
  });
  if (!response.ok || !response.body) {
    throw new Error(`Analysis request failed (${response.status}).`);
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let eventType = "message";
  let dataLines: string[] = [];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      let newline = buffer.indexOf("\n");

      while (newline !== -1) {
        const line = buffer.slice(0, newline).replace(/\r$/, "");
        buffer = buffer.slice(newline + 1);
        if (line === "") {
          if (dataLines.length > 0) {
            onEvent({ type: eventType, data: dataLines.join("\n") });
          }
          eventType = "message";
          dataLines = [];
        } else if (line.startsWith("event:")) {
          eventType = line.slice(6).replace(/^ /, "");
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).replace(/^ /, ""));
        }
        newline = buffer.indexOf("\n");
      }
    }
  } finally {
    try {
      await reader.cancel();
    } finally {
      reader.releaseLock();
    }
  }
}
