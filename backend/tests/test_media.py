from io import BytesIO
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from PIL import Image, ImageDraw

from src import media_processor


def test_resize_preserves_exif_orientation_and_rgb():
    image = Image.new("RGB", (4000, 3000), "white")
    ImageDraw.Draw(image).rectangle((0, 0, 999, 999), fill="red")
    exif = image.getexif()
    exif[274] = 6  # Rotate 90 degrees clockwise for display.
    source = BytesIO()
    image.save(source, format="JPEG", exif=exif)

    jpeg, width, height = media_processor.prepare_image(source.getvalue())
    assert (width, height) == (1536, 2048)

    with Image.open(BytesIO(jpeg)) as processed:
        assert processed.size == (1536, 2048)
        assert processed.mode == "RGB"
        assert processed.getexif().get(274, 1) == 1
        red, green, blue = processed.getpixel((1450, 100))
        assert red > 220 and green < 40 and blue < 40


@pytest.mark.asyncio
async def test_webm_payload_keeps_filename_and_bytes(monkeypatch):
    audio = b"\x1a\x45\xdf\xa3simulated-webm"
    client_context = MagicMock()
    create = AsyncMock(return_value=SimpleNamespace(text=" Locate the rectangle. "))
    client_context.__aenter__.return_value.audio.transcriptions.create = create
    monkeypatch.setattr(media_processor, "AsyncOpenAI", lambda **kwargs: client_context)

    result = await media_processor.transcribe_audio(audio, ".webm", "test-key")

    assert result == "Locate the rectangle."
    create.assert_awaited_once_with(model="whisper-1", file=("audio.webm", audio))
