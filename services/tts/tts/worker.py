"""Speech worker: jobs from Redis, synthesis with the site's voice, MP3 in the media bucket.

Contract (docs/GAME_PROTOCOL.md, "Speech"; schemas in
packages/protocol/src/tts.ts):

- callers LPUSH a job `{ id, text, expiresAt? }` to `tts:jobs`;
- the worker answers on the `tts:done` channel with
  `{ id, ok: true, key, durationMs }` or `{ id, ok: false, error }`;
- `tts:alive` exists while the worker runs.

Every text is synthesized once: the MP3 is stored under a key made of the
voice and the normalised text, with its duration in the object's metadata.
"""

import io
import json
import logging
import os
import signal
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

import lameenc
import numpy as np
import redis
from minio import Minio
from minio.error import S3Error

from tts.text import cache_key, normalise
from tts.voice import RATE, Voice

JOBS = "tts:jobs"
DONE = "tts:done"
ALIVE = "tts:alive"
ALIVE_TTL_SECONDS = 15
HEARTBEAT_SECONDS = 5
MP3_BITRATE_KBPS = 64
DURATION_HEADER = "duration-ms"

log = logging.getLogger("tts")


@dataclass(frozen=True)
class Config:
    redis_url: str
    s3_endpoint: str
    s3_access_key: str
    s3_secret_key: str
    s3_bucket: str
    model_dir: Path
    accent_dir: Path
    speaker: str
    threads: int

    @property
    def voice_name(self) -> str:
        """Part of every cache key: another voice gets its own recordings."""
        return f"kokoro-ru-{self.speaker}"

    @staticmethod
    def from_env() -> "Config":
        env = os.environ
        return Config(
            redis_url=env.get("REDIS_URL", "redis://localhost:6379"),
            s3_endpoint=env.get("S3_ENDPOINT", "http://localhost:8333"),
            s3_access_key=env.get("S3_ACCESS_KEY", "freepotato"),
            s3_secret_key=env.get("S3_SECRET_KEY", "freepotato-secret"),
            s3_bucket=env.get("S3_BUCKET", "media"),
            model_dir=Path(env.get("TTS_MODEL_DIR", "/models/kokoro-ru")),
            accent_dir=Path(env.get("TTS_ACCENT_DIR", "/models/ruaccent")),
            speaker=env.get("TTS_SPEAKER", "dima"),
            # onnxruntime defaults to one thread per host core; on a small
            # server that is about ten times slower than two.
            threads=int(env.get("TTS_THREADS", "2")),
        )


def load_voice(config: Config) -> Voice:
    return Voice(config.model_dir, config.accent_dir, config.speaker, config.threads)


def synthesize(voice: Voice, text: str) -> tuple[bytes, int]:
    """MP3 bytes (mono, 64 kbit/s) and the duration in milliseconds."""
    audio = voice.say(text)
    pcm = (np.clip(audio, -1, 1) * 32767).astype(np.int16)
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(MP3_BITRATE_KBPS)
    encoder.set_in_sample_rate(RATE)
    encoder.set_channels(1)
    encoder.set_quality(2)
    mp3 = bytes(encoder.encode(pcm.tobytes()) + encoder.flush())
    return mp3, max(1, round(len(pcm) * 1000 / RATE))


class Worker:
    def __init__(self, config: Config) -> None:
        self.config = config
        self.redis = redis.Redis.from_url(config.redis_url)
        endpoint = urlparse(config.s3_endpoint)
        self.s3 = Minio(
            endpoint.netloc,
            access_key=config.s3_access_key,
            secret_key=config.s3_secret_key,
            secure=endpoint.scheme == "https",
        )
        started = time.perf_counter()
        self.voice = load_voice(config)
        log.info("voice %s loaded in %.1f s", config.voice_name, time.perf_counter() - started)
        self.stopping = threading.Event()

    def cached_duration(self, key: str) -> int | None:
        try:
            stat = self.s3.stat_object(self.config.s3_bucket, key)
        except S3Error as error:
            if error.code in ("NoSuchKey", "NoSuchObject", "ResourceNotFound"):
                return None
            raise
        value = (stat.metadata or {}).get(f"x-amz-meta-{DURATION_HEADER}")
        return int(value) if value else None

    def speak(self, text: str) -> tuple[str, int]:
        """The key and duration of the speech, synthesizing it if needed."""
        text = normalise(text)
        if not text:
            raise ValueError("empty text")
        key = cache_key(self.config.voice_name, text)
        duration = self.cached_duration(key)
        if duration is not None:
            return key, duration
        started = time.perf_counter()
        mp3, duration = synthesize(self.voice, text)
        self.s3.put_object(
            self.config.s3_bucket,
            key,
            io.BytesIO(mp3),
            len(mp3),
            content_type="audio/mpeg",
            metadata={DURATION_HEADER: str(duration)},
        )
        log.info(
            "synthesized %d ms of speech in %.2f s: %s",
            duration,
            time.perf_counter() - started,
            text[:60],
        )
        return key, duration

    def handle(self, raw: bytes) -> None:
        try:
            job = json.loads(raw)
            job_id = str(job["id"])
            text = str(job["text"])
        except (ValueError, KeyError, TypeError):
            log.warning("ignoring malformed job %r", raw[:200])
            return
        expires_at = job.get("expiresAt")
        if isinstance(expires_at, (int, float)) and expires_at < time.time() * 1000:
            return
        try:
            key, duration = self.speak(text)
            result = {"id": job_id, "ok": True, "key": key, "durationMs": duration}
        except Exception as error:  # noqa: BLE001 - one bad job must not stop the worker
            log.exception("job %s failed", job_id)
            result = {"id": job_id, "ok": False, "error": type(error).__name__}
        self.redis.publish(DONE, json.dumps(result))

    def heartbeat(self) -> None:
        while not self.stopping.is_set():
            try:
                self.redis.set(ALIVE, self.config.voice_name, ex=ALIVE_TTL_SECONDS)
            except redis.RedisError as error:
                log.warning("heartbeat failed: %s", error)
            self.stopping.wait(HEARTBEAT_SECONDS)

    def run(self) -> None:
        threading.Thread(target=self.heartbeat, daemon=True).start()
        log.info("waiting for jobs on %s", JOBS)
        while not self.stopping.is_set():
            try:
                item = self.redis.brpop([JOBS], timeout=1)
            except redis.RedisError as error:
                log.warning("redis unavailable: %s", error)
                self.stopping.wait(2)
                continue
            if item:
                self.handle(item[1])
        self.redis.delete(ALIVE)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="[tts] %(message)s")
    worker = Worker(Config.from_env())
    for sig in (signal.SIGINT, signal.SIGTERM):
        signal.signal(sig, lambda *_: worker.stopping.set())
    worker.run()


if __name__ == "__main__":
    main()
