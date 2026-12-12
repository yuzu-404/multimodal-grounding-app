from io import BytesIO
from openai import AsyncOpenAI

from PIL import Image, ImageOps

MAX_IMAGE_EDGE = 2048


def prepare_image(image_bytes: bytes) -> tuple[bytes, int, int]:
    with Image.open(BytesIO(image_bytes), formats=["PNG", "JPEG"]) as original:
        image = ImageOps.exif_transpose(original)
        image.thumbnail((MAX_IMAGE_EDGE, MAX_IMAGE_EDGE))
        image = image.convert("RGB")

        output = BytesIO()
        image.save(output, format="JPEG")
        return output.getvalue(), image.width, image.height
    
async def transcribe_audio(audio_bytes: bytes, extension: str, api_key: str) -> str:
    async with AsyncOpenAI(api_key=api_key) as client:
        transcript = await client.audio.transcriptions.create(
            model="whisper-1",
            file=(f"audio{extension}", audio_bytes),
        )
    return transcript.text.strip()