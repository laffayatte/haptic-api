#!/usr/bin/env python3
"""Mede com qual fonte (voz x bateria) a vibração se correlaciona, COM e SEM IA.
Uso: python3 ablation.py <patterns.json> <stemsDir> <mix.wav> [images_dir]"""
import json
import os
import sys

import numpy as np
import soundfile as sf
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

pj = json.load(open(sys.argv[1]))
STEMS = sys.argv[2]
MIX = sys.argv[3]
IMAGES = sys.argv[4] if len(sys.argv) > 4 else (
    "/mnt/c/Users/jhonm/Documents/.Documentos/Faculdade/TCC/"
    "João_Marques___TCC (1)/images"
)
HOP_MS = 16


def load_mono(p):
    x, sr = sf.read(p, dtype="float32")
    if x.ndim > 1:
        x = x.mean(axis=1)
    return x, sr


def rms_env(x, sr):
    hop = max(1, round(sr * HOP_MS / 1000))
    m = len(x) // hop
    e = np.array([np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2)) for i in range(m)])
    t = np.arange(m) * hop / sr
    return t, e


def on_grid_pattern(p, grid):
    ends = np.cumsum(p["intervals"]) / 1000.0
    amps = np.array(p["amplitudes"], float)
    return amps[np.clip(np.searchsorted(ends, grid, side="right"), 0, len(amps) - 1)]


voc, sr = load_mono(os.path.join(STEMS, "vocals.wav"))
dru, _ = load_mono(os.path.join(STEMS, "drums.wav"))
mix, _ = load_mono(MIX)
tV, eV = rms_env(voc, sr)
tD, eD = rms_env(dru, sr)

dur = len(mix) / sr
grid = np.arange(0, dur, HOP_MS / 1000.0)
gV = np.interp(grid, tV, eV)
gD = np.interp(grid, tD, eD)
pC = on_grid_pattern(pj["comIA"], grid)
pS = on_grid_pattern(pj["semIA"], grid)


def corr(a, b):
    return float(np.corrcoef(a, b)[0, 1])


res = {
    "comIA": {"voz": round(corr(pC, gV), 2), "bateria": round(corr(pC, gD), 2)},
    "semIA": {"voz": round(corr(pS, gV), 2), "bateria": round(corr(pS, gD), 2)},
}
print("\n===== ABLAÇÃO DA IA (correlação da vibração com cada fonte) =====")
print(f"  SEM IA:  corr voz = {res['semIA']['voz']:.2f} | corr bateria = {res['semIA']['bateria']:.2f}")
print(f"  COM IA:  corr voz = {res['comIA']['voz']:.2f} | corr bateria = {res['comIA']['bateria']:.2f}")
json.dump(res, open(os.path.join(os.path.dirname(sys.argv[1]), "ablation_metrics.json"), "w"), indent=2)

# ---- figura: barras agrupadas ----
fig, ax = plt.subplots(figsize=(7, 4.4))
labels = ["Voz\n(isolada)", "Bateria"]
x = np.arange(len(labels))
w = 0.36
sem = [res["semIA"]["voz"], res["semIA"]["bateria"]]
com = [res["comIA"]["voz"], res["comIA"]["bateria"]]
b1 = ax.bar(x - w / 2, sem, w, label="Sem IA (mixagem)", color="#c44536")
b2 = ax.bar(x + w / 2, com, w, label="Com IA (voz isolada)", color="#1f6f8b")


def label(bars, vals):
    for bar, v in zip(bars, vals):
        ax.text(bar.get_x() + bar.get_width() / 2,
                v + (0.03 if v >= 0 else -0.03),
                f"{v:.2f}".replace(".", ","), ha="center",
                va="bottom" if v >= 0 else "top", fontsize=9)


label(b1, sem)
label(b2, com)
ax.axhline(0, color="#888", lw=0.8)
ax.set_xticks(x)
ax.set_xticklabels(labels)
ax.set_ylabel("Correlação com a vibração")
ax.set_ylim(-0.35, 1.0)
ax.set_title("Impacto da separação por IA: a quem a vibração segue")
ax.legend(loc="upper right")
fig.tight_layout()
os.makedirs(IMAGES, exist_ok=True)
path = os.path.join(IMAGES, "exp3_ablacao_ia.png")
fig.savefig(path, dpi=150)
print("figura:", path)
