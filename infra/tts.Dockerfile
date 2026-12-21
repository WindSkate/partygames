# The speech service (services/tts): Python, Piper and the Russian voice
# ru_RU-ruslan-medium baked into the image. Talks only Redis and S3.
FROM python:3.12-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

COPY services/tts/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# The voice (CC BY-NC-SA 4.0, see docs/POTATO_NEWS.md "Voice"), pinned to a
# revision of rhasspy/piper-voices so a rebuild gets the same model.
ARG VOICE=ru_RU-ruslan-medium
ARG VOICE_PATH=ru/ru_RU/ruslan/medium
ARG VOICES_REVISION=v1.0.0
ADD --chmod=644 https://huggingface.co/rhasspy/piper-voices/resolve/${VOICES_REVISION}/${VOICE_PATH}/${VOICE}.onnx /voices/
ADD --chmod=644 https://huggingface.co/rhasspy/piper-voices/resolve/${VOICES_REVISION}/${VOICE_PATH}/${VOICE}.onnx.json /voices/
# ADD --chmod also applies to the folder it creates, which then cannot be entered.
RUN chmod 755 /voices
ENV TTS_VOICE=/voices/${VOICE}.onnx

COPY services/tts/tts tts
RUN python -m unittest tts.test_text

USER nobody
CMD ["python", "-m", "tts.worker"]
