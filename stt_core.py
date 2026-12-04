#!/usr/bin/env python3
"""Shared local speech-to-text (faster-whisper)."""
import os
import wave

import numpy as np
from faster_whisper import WhisperModel

# small.en: much better than base.en on CPU; override with LOCAL_AI_STT_MODEL=medium.en if you have RAM
MODEL_NAME = os.environ.get("LOCAL_AI_STT_MODEL", "small.en")
_model = None


def get_model():
    global _model
    if _model is None:
        _model = WhisperModel(MODEL_NAME, device="cpu", compute_type="int8")
    return _model


def _load_wav_mono16(path):
    with wave.open(path, "rb") as wf:
        ch = wf.getnchannels()
        rate = wf.getframerate()
        frames = wf.getnframes()
        if frames < int(rate * 0.2):
            return None, rate
        pcm = wf.readframes(frames)
    audio = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
    if ch > 1:
        audio = audio.reshape(-1, ch).mean(axis=1)
    if rate != 16000 and rate > 0:
        target_len = int(len(audio) * 16000 / rate)
        if target_len > 0:
            x_old = np.linspace(0, 1, num=len(audio), endpoint=False)
            x_new = np.linspace(0, 1, num=target_len, endpoint=False)
            audio = np.interp(x_new, x_old, audio).astype(np.float32)
    return audio, 16000


def transcribe_file(path):
    audio, _rate = _load_wav_mono16(path)
    if audio is None or len(audio) < 3200:
        return ""
    model = get_model()
    segments, _info = model.transcribe(
        audio,
        language="en",
        task="transcribe",
        beam_size=5,
        best_of=5,
        temperature=0.0,
        vad_filter=True,
        vad_parameters={
            "min_silence_duration_ms": 300,
            "speech_pad_ms": 250,
            "threshold": 0.32,
        },
        condition_on_previous_text=False,
        initial_prompt="Conversation with a coding assistant about software, files, bugs, and tasks.",
    )
    return " ".join(s.text.strip() for s in segments if s.text and s.text.strip()).strip()