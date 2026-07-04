#!/usr/bin/env python3
"""Figura combinada da ablação da IA (2 músicas). Dados vindos de ablation.py.
Uso: python3 plot_ablation.py [images_dir]"""
import os
import sys

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

IMAGES = sys.argv[1] if len(sys.argv) > 1 else (
    "/mnt/c/Users/jhonm/Documents/.Documentos/Faculdade/TCC/"
    "João_Marques___TCC (1)/images"
)
VERM, AZUL = "#c44536", "#1f6f8b"
clips = ["Taylor Swift", "BABYMONSTER"]
# correlações medidas por ablation.py — [voz, bateria]
sem = {"Taylor Swift": [0.10, 0.43], "BABYMONSTER": [0.62, 0.42]}
com = {"Taylor Swift": [0.84, -0.20], "BABYMONSTER": [0.89, 0.12]}

fig, axes = plt.subplots(1, 2, figsize=(10, 4.4), sharey=True)
titles = ["Correlação com a VOZ (isolada)", "Correlação com a BATERIA"]
for j, (ax, title) in enumerate(zip(axes, titles)):
    x = np.arange(len(clips))
    w = 0.36
    semv = [sem[c][j] for c in clips]
    comv = [com[c][j] for c in clips]
    b1 = ax.bar(x - w / 2, semv, w, label="Sem IA", color=VERM)
    b2 = ax.bar(x + w / 2, comv, w, label="Com IA", color=AZUL)
    for bars, vals in [(b1, semv), (b2, comv)]:
        for bar, v in zip(bars, vals):
            ax.text(bar.get_x() + bar.get_width() / 2,
                    v + (0.03 if v >= 0 else -0.03),
                    f"{v:.2f}".replace(".", ","), ha="center",
                    va="bottom" if v >= 0 else "top", fontsize=9)
    ax.axhline(0, color="#888", lw=0.8)
    ax.set_xticks(x)
    ax.set_xticklabels(clips)
    ax.set_title(title, fontsize=10)
    ax.set_ylim(-0.35, 1.0)
axes[0].set_ylabel("Correlação com a vibração")
axes[0].legend(loc="upper left")
fig.suptitle("Impacto da separação por IA: a quem a vibração segue (2 músicas)",
             fontsize=12)
fig.tight_layout()
os.makedirs(IMAGES, exist_ok=True)
p = os.path.join(IMAGES, "exp3_ablacao_ia.png")
fig.savefig(p, dpi=150)
print("figura:", p)
