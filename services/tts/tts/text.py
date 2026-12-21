"""Text normalisation and cache keys; pure, so it is unit tested on its own."""

import hashlib
import re

# Mirrors TTS_TEXT_MAX_LENGTH in packages/protocol/src/tts.ts.
MAX_LENGTH = 400

_SPACES = re.compile(r"\s+")


def normalise(text: str) -> str:
    """Collapses spaces, cuts long texts at a word and starts with a capital.

    Identical speech gets identical text, so it is synthesized once.
    """
    text = _SPACES.sub(" ", text).strip()
    if len(text) > MAX_LENGTH:
        cut = text[:MAX_LENGTH]
        space = cut.rfind(" ")
        text = (cut[:space] if space > MAX_LENGTH // 2 else cut).rstrip()
    return text[:1].upper() + text[1:]


def cache_key(voice: str, text: str) -> str:
    """The object key of the speech: `tts/<sha-256 of voice and text>.mp3`."""
    digest = hashlib.sha256(f"{voice}\n{text}".encode("utf-8")).hexdigest()
    return f"tts/{digest}.mp3"
