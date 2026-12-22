# The speech service (services/tts): Python, the Kokoro-ru voice and the
# RUAccent stress models baked into the image. Talks only Redis and S3.
FROM python:3.12-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HUB_DISABLE_TELEMETRY=1

COPY services/tts/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Models (licences in docs/POTATO_NEWS.md "Voice"), pinned to Hugging Face
# revisions so a rebuild gets the same files:
# - kokoro-ru: the speaker's model and style vectors, plus the G2P that ships
#   with them (its Python module, vocabulary and stress-aware espeak-ng data);
# - RUAccent: only what its light mode loads (see services/tts/tts/voice.py).
ARG KOKORO_REVISION=d649c57b239b18c4c384378127cbf01dba039bc1
ARG ACCENT_REVISION=b78ae5ea1e62beaf138bed1865cd8c3b0b5ca855
ARG SPEAKER=dima
ARG SPEAKER_MODEL=model_dima.onnx
RUN python - <<EOF
from huggingface_hub import snapshot_download
snapshot_download(
    "zaakirio/kokoro-ru",
    revision="${KOKORO_REVISION}",
    local_dir="/models/kokoro-ru",
    allow_patterns=[
        "onnx/${SPEAKER_MODEL}", "voices/${SPEAKER}.bin", "config.json",
        "kokoro-config.json", "ru_g2p.py", "README.md", "espeak-data/*",
    ],
)
snapshot_download(
    "ruaccent/accentuator",
    revision="${ACCENT_REVISION}",
    local_dir="/models/ruaccent",
    allow_patterns=[
        "dictionary/accents_nn.json.gz", "dictionary/omographs.json.gz",
        "dictionary/yo_words.json.gz", "dictionary/yo_homographs.json.gz",
        "nn/nn_accent/*", "nn/nn_omograph/turbo3.1/*", "nn/nn_yo_homograph_resolver/*",
        "README.md",
    ],
    ignore_patterns=["nn/nn_accent/big.onnx"],
)
EOF
# RUAccent downloads Koziev's tagger into its package folder whenever that
# folder is missing, though only its full mode uses it; the light mode does not.
RUN rm -rf /models/*/.cache \
 && mkdir "$(python -c 'import ruaccent, os; print(os.path.dirname(ruaccent.__file__))')/koziev" \
 && chmod -R a+rX /models
ENV HF_HUB_OFFLINE=1 TRANSFORMERS_VERBOSITY=error TTS_SPEAKER=${SPEAKER}

COPY services/tts/tts tts
USER nobody
# Unit tests, then the voice itself as the service will run it: offline, read-only.
RUN python -m unittest tts.test_text \
 && python -c "from pathlib import Path; from tts.voice import Voice; \
assert Voice(Path('/models/kokoro-ru'), Path('/models/ruaccent'), '${SPEAKER}', 2).say('Проверка голоса.').size"
CMD ["python", "-m", "tts.worker"]
