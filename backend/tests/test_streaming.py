import json
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from PIL import Image
from pydantic import ValidationError

from src import main, multimodal_engine
from src.schemas import GroundedBox


@pytest.mark.asyncio
async def test_analyze_streams_text_and_box(monkeypatch):
    async def fake_analysis(jpeg_bytes, query, api_key):
        assert jpeg_bytes.startswith(b"\xff\xd8")
        assert query == "Locate the rectangle."
        yield {"event": "text", "data": "Found it."}
        box = GroundedBox(
            label="Rectangle", box_2d=(100, 200, 500, 600), severity="LOW"
        )
        yield {"event": "box", "data": box.model_dump_json()}

    monkeypatch.setenv("OPENAI_API_KEY", "test-key")
    monkeypatch.setattr(main, "stream_analysis", fake_analysis)
    image = BytesIO()
    Image.new("RGB", (40, 30)).save(image, format="PNG")

    transport = httpx.ASGITransport(app=main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        async with client.stream(
            "POST",
            "/analyze",
            files={"image": ("sample.png", image.getvalue(), "image/png")},
            data={"query": "Locate the rectangle."},
        ) as response:
            assert response.status_code == 200
            assert response.headers["content-type"].startswith("text/event-stream")
            lines = [line async for line in response.aiter_lines()]

    assert lines[:4] == ["event: text", "data: Found it.", "", "event: box"]
    assert lines[4].startswith("data: ")
    assert json.loads(lines[4].removeprefix("data: ")) == {
        "label": "Rectangle",
        "box_2d": [100, 200, 500, 600],
        "severity": "LOW",
    }
    assert lines[5] == ""


def test_coordinate_bounds_and_order():
    valid = GroundedBox(label="Full frame", box_2d=(0, 0, 1000, 1000), severity="LOW")
    assert valid.box_2d == (0, 0, 1000, 1000)

    for coordinates in [(-1, 0, 1000, 1000), (0, 0, 1000, 1001), (10, 20, 10, 30)]:
        with pytest.raises(ValidationError):
            GroundedBox.model_validate(
                {"label": "Invalid", "box_2d": coordinates, "severity": "LOW"}
            )


@pytest.mark.asyncio
async def test_split_model_box_tag(monkeypatch):
    chunks = [
        "Found it. <bo",
        'x label="Rectangle" ymin="2',
        '50" xmin="250" ymax="750" xmax="750" severity="LOW" /',
        "> Done.",
    ]
    stream = MagicMock()
    stream.__aiter__.return_value = [
        SimpleNamespace(type="response.output_text.delta", delta=chunk)
        for chunk in chunks
    ]
    client_context = MagicMock()
    client_context.__aenter__.return_value.responses.create = AsyncMock(return_value=stream)
    monkeypatch.setattr(multimodal_engine, "AsyncOpenAI", lambda **kwargs: client_context)

    events = [
        event async for event in multimodal_engine.stream_analysis(b"test", "Locate it", "test")
    ]
    boxes = [json.loads(event["data"]) for event in events if event["event"] == "box"]
    assert len(boxes) == 1
    assert boxes[0]["box_2d"] == [250, 250, 750, 750]
    assert "".join(event["data"] for event in events if event["event"] == "text") == (
        "Found it.  Done."
    )
