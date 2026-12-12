# AI Prompt Log

## Initial draft prompt

Build the AD 331 multimodal app in small, runnable chunks. Use FastAPI
and Next.js App Router with TypeScript and Tailwind.

Accept a PNG or JPEG and either a typed query or optional browser audio.
Use Pillow to resize images to a maximum of 2048 pixels on the longest
edge while preserving aspect ratio, convert them to RGB, and encode them
for the vision model. Transcribe audio with OpenAI Whisper. Stream text
as SSE `text` events and convert completed `<box ... />` tags into `box`
events with a label, severity, and normalized [ymin, xmin, ymax, xmax]
coordinates on a 0–1000 scale.

On the frontend, support drag-and-drop images and microphone recording.
Show the text as it streams and draw labeled, color-coded boxes over the
displayed image. Keep the request and event flow easy to trace through
the files already in the scaffold.

Start with the FastAPI app, local CORS, and a health route. Then build
the upload, model streaming, and frontend in separate runnable chunks.

## What the draft built

The first version verified multipart image processing and emitted sample
SSE events. The next version replaced those events with live GPT-4o text
and validated box events. The browser initially showed an image, text,
and a simple SVG overlay. Later work added Chrome WebM recording,
Whisper transcription, box inspection and visibility controls, Markdown
analysis, and timing metrics.

## Audit checks

| Check | Evidence and result |
| --- | --- |
| Responsive overlay | No issues found. The box stayed in the same relative position during a manual resize. The automated browser test later verified exact geometry at 500 × 500 and checked it again after narrowing the viewport. |
| Split model tags | No issues found. A tag split across four model deltas produced one valid box event and preserved the text before and after it. |
| Browser WebM upload | No issues found. A live Chrome microphone recording produced a transcript, text, and box with the typed query empty. A mocked test verified the SDK received the bytes under the filename `audio.webm`. A WAV upload also worked in a separate live check. |
| Image size before base64 | No issues found in the single-image check. A 4000 × 3000 PNG became a 2048 × 1536 RGB JPEG and encoded to 66,372 base64 bytes for the synthetic fixture. The QA suite also verified EXIF rotation. Concurrent memory use was not measured. |

## Findings and changes

### Model output accuracy

A blank black test image was described as a dog in one run. A later
high-contrast rectangle was described correctly. In a known rectangle
fixture the reference box was `[250,250,750,750]`, while one model response
returned `[300,200,700,800]`. This discrepancy was present in the SSE
payload. Model output can vary across requests and the coordinates are
estimates. The frontend uses the coordinates it receives.

### Missing description in a browser run

One run returned a visible box and no visible description. The model
instruction was updated to explicitly request prose before box tags.
The next browser runs displayed both prose and a box. This was verified
on those runs.

```diff
 Analyze the image using the user's query. Describe only visible evidence.
+Always write at least one plain-text sentence about what you see before emitting any box tags.
 For each visible region relevant to the query, include a tag like this:
```

### Box parser type diagnostics

Pylance flagged the generated tuple as variable-length and the severity
as a generic string. The parser now converts the four coordinates
explicitly and uses `GroundedBox.model_validate` at the input boundary.
The split-tag test and live box results verified that accepted tags still
produce valid box events.

```diff
- coordinates = tuple(int(attributes[name]) for name in ("ymin", "xmin", "ymax", "xmax"))
- return GroundedBox(label=attributes["label"], box_2d=coordinates, severity=attributes["severity"])
+ return GroundedBox.model_validate({
+     "label": attributes["label"],
+     "box_2d": (int(attributes["ymin"]), int(attributes["xmin"]),
+                int(attributes["ymax"]), int(attributes["xmax"])),
+     "severity": attributes["severity"],
+ })
```

### Browser QA measurement

The first browser test measured the outside of the three-pixel SVG
stroke and reported `[48.5,98.5,251.5,301.5]`. The test was updated to use
SVG geometry and its screen transform. It then measured the expected
`[50,100,250,300]` and passed the responsive, hover, and toggle checks.

## Verified QA results

- Backend pytest: **5 passed**. These cover image and EXIF handling,
  WebM payload preparation, SSE formatting, coordinate validation,
  and split tags.
- Frontend Playwright: **1 passed** after correcting how the test measures
  the SVG rectangle.
