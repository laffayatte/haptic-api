#!/usr/bin/env python3
"""Linha do tempo da ablação: envelope da voz/bateria (cima) e a vibração com/sem
IA (baixo), mostrando que com IA a vibração segue a voz e sem IA segue a bateria.
Uso: python3 plot_ablation_timeline.py [start_s] [end_s]"""
import json
import os
import sys

import numpy as np
import soundfile as sf
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
STEMS = os.path.join(HERE, "..", "separated", "t5_musica")
IMAGES = ("/mnt/c/Users/jhonm/Documents/.Documentos/Faculdade/TCC/"
          "João_Marques___TCC (1)/images")
START = float(sys.argv[1]) if len(sys.argv) > 1 else 4.0
END = float(sys.argv[2]) if len(sys.argv) > 2 else 16.0


def load_mono(p):
    x, sr = sf.read(p, dtype="float32")
    if x.ndim > 1:
        x = x.mean(axis=1)
    return x, sr


def env(x, sr, hop_ms=20, smooth=3):
    hop = max(1, round(sr * hop_ms / 1000))
    m = len(x) // hop
    e = np.array([np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2)) for i in range(m)])
    if smooth > 1:
        e = np.convolve(e, np.ones(smooth) / smooth, "same")
    t = np.arange(m) * hop / sr
    return t, e / (e.max() or 1)


def step(p):
    ends = np.cumsum(p["intervals"]) / 1000.0
    amps = np.array(p["amplitudes"], float)
    sx = np.concatenate([[0.0], np.repeat(ends, 2)[:-1]])
    sy = np.repeat(amps, 2)
    return sx, sy[:len(sx)]


voc, sr = load_mono(os.path.join(STEMS, "vocals.wav"))
dru, _ = load_mono(os.path.join(STEMS, "drums.wav"))
tv, ev = env(voc, sr)
td, ed = env(dru, sr)
abl = json.load(open(os.path.join(OUT, "ablation.json")))
cx, cy = step(abl["comIA"])
sx, sy = step(abl["semIA"])

fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(10, 5), sharex=True)

# Painel 1: COM IA sobre o envelope da VOZ (devem coincidir)
ax1.fill_between(tv, 0, ev, color="#9bbcd4", alpha=0.6, label="Envelope da voz")
ax1.plot(cx, cy / 255.0, color="#1f6f8b", lw=1.5, label="Vibração com IA")
ax1.set_ylabel("Norm.")
ax1.set_ylim(0, 1.08)
ax1.legend(loc="upper right", fontsize=8)
ax1.set_title("Com IA — a vibração acompanha a voz", fontsize=10, loc="left")

# Painel 2: SEM IA sobre o envelope da BATERIA (devem coincidir)
ax2.fill_between(td, 0, ed, color="#e0a59a", alpha=0.7, label="Envelope da bateria")
ax2.plot(sx, sy / 255.0, color="#c44536", lw=1.5, label="Vibração sem IA")
ax2.set_ylabel("Norm.")
ax2.set_xlabel("Tempo (s)")
ax2.set_ylim(0, 1.08)
ax2.legend(loc="upper right", fontsize=8)
ax2.set_title("Sem IA — a vibração acompanha a bateria", fontsize=10, loc="left")

ax1.set_xlim(START, END)
fig.suptitle("Experimento 3 — impacto da separação por IA (Taylor Swift)",
             fontsize=12)
fig.tight_layout()
p = os.path.join(IMAGES, "exp3_ablacao_timeline.png")
fig.savefig(p, dpi=150)
print("figura:", p, "| janela", START, "-", END, "s")
