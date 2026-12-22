"""Text normalisation and cache keys; pure, so it is unit tested on its own."""

import hashlib
import re

# Mirrors TTS_TEXT_MAX_LENGTH in packages/protocol/src/tts.ts.
MAX_LENGTH = 400

_SPACES = re.compile(r"\s+")
_SENTENCE_END = re.compile(r"(?<=[.!?…])\s+")
# The voice model takes about 500 phonemes at a time; this many characters stay well under.
CHUNK_LENGTH = 200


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


def chunks(text: str) -> list[str]:
    """Sentences, long ones cut at a comma (else at a space), each at most CHUNK_LENGTH."""
    result = []
    for sentence in _SENTENCE_END.split(text.strip()):
        while len(sentence) > CHUNK_LENGTH:
            cut = sentence.rfind(",", 0, CHUNK_LENGTH)
            if cut < CHUNK_LENGTH // 2:
                cut = sentence.rfind(" ", 0, CHUNK_LENGTH)
            if cut <= 0:
                cut = CHUNK_LENGTH - 1
            result.append(sentence[: cut + 1].strip())
            sentence = sentence[cut + 1 :].strip()
        if sentence:
            result.append(sentence)
    return result
