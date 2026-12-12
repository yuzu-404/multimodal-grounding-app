from base64 import b64encode
from collections.abc import AsyncIterator
from xml.etree.ElementTree import ParseError, fromstring

from openai import APIError, AsyncOpenAI
from pydantic import ValidationError

from .schemas import GroundedBox

BOX_PREFIX = "<box "
MAX_BOX_TAG_LENGTH = 1024

INSTRUCTIONS = """
Analyze the image using the user's query. Describe only visible evidence.
Always write at least one plain-text sentence about what you see before emitting any box tags.
For each visible region relevant to the query, include a tag like this:
<box label="Object name" ymin="250" xmin="250" ymax="750" xmax="750" severity="LOW" />
Use integer coordinates from 0 to 1000 relative to the full image.
The origin is the upper-left corner. Use LOW, MED, or HIGH for severity.
Use short labels and XML-escape any special characters in them.
If no relevant region is visible, explain that and omit the tag.
"""


def parse_box(tag: str) -> GroundedBox:
    attributes = fromstring(tag).attrib
    return GroundedBox.model_validate(
        {
            "label": attributes["label"],
            "box_2d": (
                int(attributes["ymin"]),
                int(attributes["xmin"]),
                int(attributes["ymax"]),
                int(attributes["xmax"]),
            ),
            "severity": attributes["severity"],
        }
    )

async def stream_analysis(
    image_bytes: bytes, query: str, api_key: str
) -> AsyncIterator[dict[str, str]]:
    image_base64 = b64encode(image_bytes).decode("ascii")
    buffer = ""

    try:
        async with AsyncOpenAI(api_key=api_key) as client:
            stream = await client.responses.create(
                model="gpt-4o",
                instructions=INSTRUCTIONS,
                input=[
                    {
                        "role": "user",
                        "content": [
                            {"type": "input_text", "text": query},
                            {
                                "type": "input_image",
                                "image_url": f"data:image/jpeg;base64,{image_base64}",
                                "detail": "high",
                            },
                        ],
                    }
                ],
                store=False,
                stream=True,
            )

            async with stream:
                async for event in stream:
                    if event.type in {"error", "response.failed", "response.incomplete"}:
                        yield {"event": "error", "data": "The model stream ended early."}
                        return
                    if event.type != "response.output_text.delta":
                        continue

                    buffer += event.delta

                    while buffer:
                        tag_start = buffer.find(BOX_PREFIX)
                        if tag_start == -1:
                            # Keep a trailing fragment such as "<bo" for the next delta.
                            last_angle = buffer.rfind("<")
                            if last_angle >= 0 and BOX_PREFIX.startswith(buffer[last_angle:]):
                                text, buffer = buffer[:last_angle], buffer[last_angle:]
                            else:
                                text, buffer = buffer, ""
                            if text:
                                yield {"event": "text", "data": text}
                            break

                        if tag_start:
                            yield {"event": "text", "data": buffer[:tag_start]}
                            buffer = buffer[tag_start:]

                        tag_end = buffer.find("/>")
                        if tag_end == -1:
                            if len(buffer) > MAX_BOX_TAG_LENGTH:
                                yield {"event": "error", "data": "The model returned an oversized box tag."}
                                return
                            break

                        tag, buffer = buffer[:tag_end + 2], buffer[tag_end + 2:]
                        try:
                            box = parse_box(tag)
                        except (ParseError, KeyError, ValueError, ValidationError):
                            continue
                        yield {"event": "box", "data": box.model_dump_json()}

                if buffer and BOX_PREFIX.startswith(buffer):
                    yield {"event": "text", "data": buffer}

    except APIError as error:
        yield {"event": "error", "data": f"OpenAI request failed ({type(error).__name__})."}
