#!/usr/bin/env python3
"""Gera 3 audios sintetizados com padroes ritmicos/dinamicos CONHECIDOS para o
Experimento 2 do TCC. Cada "tum" e um burst senoidal grave (130 Hz) com
decaimento exponencial (~timbre de batida). Salva WAV 16-bit PCM 44.1 kHz e um
JSON de ground truth (instantes e amplitudes pretendidas de cada beat).

Uso: python3 gen_patterns.py
"""
import json
import os

import numpy as np
import soundfile as sf

SR = 44100          # taxa de amostragem
F0 = 130.0          # Hz, frequencia do "tum" (grave)
DECAY_TAU = 0.150   # s, constante de decaimento do burst (ressoa como tambor)
BPM = 120
BEAT = 60.0 / BPM   # 0.5 s por beat

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)


def tum(amp: float, period: float) -> np.ndarray:
    """Um beat de duracao `period`: senoide de F0 com decaimento exponencial."""
    n = int(round(period * SR))
    t = np.arange(n) / SR
    env = np.exp(-t / DECAY_TAU)
    atk = int(0.003 * SR)  # ataque de 3 ms p/ evitar clique
    if atk > 0:
        env[:atk] *= np.linspace(0.0, 1.0, atk)
    return (amp * env * np.sin(2 * np.pi * F0 * t)).astype(np.float32)


def build(beats, tail=0.5) -> np.ndarray:
    sig = np.concatenate([tum(a, BEAT) for a in beats])
    return np.concatenate([sig, np.zeros(int(tail * SR), np.float32)])


def save(name: str, beats, meta: dict) -> None:
    sig = build(beats)
    path = os.path.join(OUT, name + ".wav")
    sf.write(path, sig, SR, subtype="PCM_16")
    gt = {
        "name": name,
        "bpm": BPM,
        "beat_period_s": BEAT,
        "sr": SR,
        "f0_hz": F0,
        "duration_s": round(len(sig) / SR, 3),
        "beat_onsets_s": [round(i * BEAT, 3) for i in range(len(beats))],
        "beat_amplitudes": [round(float(a), 3) for a in beats],
        **meta,
    }
    with open(os.path.join(OUT, name + ".json"), "w") as f:
        json.dump(gt, f, indent=2, ensure_ascii=False)
    print(f"{name}: {len(beats)} beats, {len(sig)/SR:.2f}s -> {path}")


# Padrao 1 - batida regular isocrona (8 beats, amplitude constante)
save("p1_regular", [0.7] * 8,
     {"desc": "Pulso regular isocrono, amplitude constante"})

# Padrao 2 - tum-tum-tum-TUM (3 compassos 4/4, acento no 4o tempo).
# Beats fracos abaixo do joelho do perfil (knee=0.45) p/ o acento sobreviver.
bar = [0.2, 0.2, 0.2, 1.0]
save("p2_acento", bar * 3,
     {"desc": "Acento metrico no 4o tempo (tum-tum-tum-TUM)",
      "accent_ratio_expected": round(1.0 / 0.2, 2)})

# Padrao 3 - rampa de intensidade (10 beats, crescendo linear)
ramp = [round(float(x), 3) for x in np.linspace(0.15, 1.0, 10)]
save("p3_rampa", ramp,
     {"desc": "Crescendo: rampa linear de intensidade do fraco ao forte"})

print("OK")
