"""The site's voice: Kokoro-ru (male speaker dima), Russian text to 24 kHz audio.

Text -> RUAccent (stress, ё, homographs) -> kokoro-ru's G2P (respelling,
espeak-ng with the model's own stress-aware data, IPA in Kokoro's vocabulary)
-> the Kokoro ONNX model with the speaker's style vectors.

RUAccent runs light: no full stress dictionary, rule engine or stress-usage
model, which as kokoro-ru calls it take about 2 GB of RAM. Stresses come
out the same except on some one-syllable words (kept stressed or not), the
homograph model is the full one. Model files are baked into the image (see
infra/tts.Dockerfile); nothing is downloaded at run time.
"""

import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime

from tts.text import chunks

RATE = 24_000
PAUSE = np.zeros(int(0.18 * RATE), np.float32)
# The model reads at most 512 tokens, two of them padding.
MAX_IDS = 510
# RUAccent's homograph model, the one kokoro-ru was measured with.
HOMOGRAPH_MODEL = "turbo3.1"
# Speakers of kokoro-ru and their model files.
MODEL_FILES = {"dima": "model_dima.onnx", "sveta": "model.onnx", "masha": "model.onnx"}


def _options(threads: int) -> onnxruntime.SessionOptions:
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    return options


def _cap_ruaccent_threads(threads: int) -> None:
    """RUAccent opens its sessions with onnxruntime's default, a thread per host core.

    Under a CPU limit on a bigger host that is many times slower than two, so
    its modules get a session class with the same cap as the voice's own.
    """
    original = onnxruntime.InferenceSession

    class Capped(original):  # type: ignore[misc, valid-type]
        def __init__(self, path, sess_options=None, *args, **kwargs):
            super().__init__(path, sess_options or _options(threads), *args, **kwargs)

    for name, module in list(sys.modules.items()):
        if name.startswith("ruaccent.") and hasattr(module, "InferenceSession"):
            module.InferenceSession = Capped


class Voice:
    def __init__(self, model_dir: Path, accent_dir: Path, speaker: str, threads: int) -> None:
        # Telemetry would try to persist an id in a home folder the user lacks.
        onnxruntime.disable_telemetry_events()
        self.g2p = _load_g2p(model_dir, accent_dir, threads)
        self.vocab: dict[str, int] = json.loads((model_dir / "config.json").read_text(encoding="utf-8"))["vocab"]
        self.styles = np.fromfile(model_dir / "voices" / f"{speaker}.bin", dtype=np.float32).reshape(-1, 256)
        self.session = onnxruntime.InferenceSession(
            str(model_dir / "onnx" / MODEL_FILES[speaker]),
            sess_options=_options(threads),
            providers=["CPUExecutionProvider"],
        )

    def say(self, text: str) -> np.ndarray:
        """Mono float32 audio at RATE; sentences apart by a short pause."""
        pieces: list[np.ndarray] = []
        for chunk in chunks(text):
            phonemes, _ = self.g2p(chunk)
            ids = [self.vocab[p] for p in phonemes if p in self.vocab][:MAX_IDS]
            if not ids:
                continue
            audio = self.session.run(
                None,
                {
                    "input_ids": np.array([[0, *ids, 0]], np.int64),
                    "style": self.styles[min(len(ids), len(self.styles)) - 1][None],
                    "speed": np.ones(1, np.float32),
                },
            )[0]
            pieces += [np.asarray(audio, np.float32).reshape(-1), PAUSE]
        if not pieces:
            raise ValueError("nothing to say")
        return np.concatenate(pieces[:-1])


def _load_g2p(model_dir: Path, accent_dir: Path, threads: int):
    """kokoro-ru's RuG2P with RUAccent loaded light (it hard-codes the full setup)."""
    sys.path.insert(0, str(model_dir))
    from misaki import espeak as misaki_espeak  # sets espeak-ng's library path
    from phonemizer.backend.espeak.wrapper import EspeakWrapper
    from ru_g2p import RuG2P, _patch_token_type_ids  # ships with the model
    from ruaccent import RUAccent

    _cap_ruaccent_threads(threads)

    class LightG2P(RuG2P):
        def __init__(self) -> None:  # replaces RuG2P's own; the other methods use these fields
            EspeakWrapper.set_data_path(str(model_dir / "espeak-data"))
            self._espeak = misaki_espeak.EspeakG2P(language="ru")
            self._accent = RUAccent()
            self._accent.load(
                omograph_model_size=HOMOGRAPH_MODEL,
                use_dictionary=False,
                tiny_mode=True,
                workdir=str(accent_dir),
            )
            _patch_token_type_ids(self._accent)
            config = json.loads((model_dir / "kokoro-config.json").read_text(encoding="utf-8"))
            self.vocab = set(config["vocab"])
            self.reduction = True

    return LightG2P()
