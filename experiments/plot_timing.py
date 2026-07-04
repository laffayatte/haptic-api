#!/usr/bin/env python3
"""Gráficos dos experimentos de temporização (Exp.1 latência e Exp.4 resposta),
com os valores medidos no S24 Ultra comparados ao limiar de 200 ms. Salva em
images/ do TCC. Uso: python3 plot_timing.py [images_dir]"""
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
THRESH = 200
AZUL, ESCURO, VERM, VERDE = "#1f6f8b", "#16425b", "#c44536", "#6a8d3f"


def br(v, dec=1):
    return (f"{v:.{dec}f}").replace(".", ",")


# ---- Experimento 1: latência (10 repetições) ----
lat = [37, 34, 31, 32, 28, 29, 29, 27, 28, 24]
mean = float(np.mean(lat))
fig, ax = plt.subplots(figsize=(9, 4.2))
x = np.arange(1, len(lat) + 1)
ax.bar(x, lat, color=AZUL, width=0.6, zorder=3)
for xi, v in zip(x, lat):
    ax.text(xi, v + 3, str(v), ha="center", va="bottom", fontsize=8, color=ESCURO)
ax.axhspan(THRESH, 215, color=VERM, alpha=0.10, zorder=0)
ax.axhline(THRESH, color=VERM, ls="--", lw=1.4,
           label=f"Limiar de dessincronia ({THRESH} ms)")
ax.axhline(mean, color=ESCURO, ls="--", lw=1.2, label=f"Média = {br(mean)} ms")
ax.set_ylim(0, 215)
ax.set_xticks(x)
ax.set_xlabel("Repetição")
ax.set_ylabel("Latência (ms)")
ax.set_title("Experimento 1 — Latência de sincronização (play → vibração)")
ax.legend(loc="upper center", fontsize=9, ncol=2)
fig.tight_layout()
fig.savefig(os.path.join(IMAGES, "exp1_latencia.png"), dpi=150)
plt.close(fig)

# ---- Experimento 4: resposta aos controles ----
labels = ["Pause\n(interrupção)", "Seek\n(reinício)"]
vals = [0.1, 24.0]
cols = [VERDE, AZUL]
fig, ax = plt.subplots(figsize=(7, 4.2))
ax.bar(labels, vals, color=cols, width=0.5, zorder=3)
for i, v in enumerate(vals):
    ax.text(i, v + 4, br(v) + " ms", ha="center", va="bottom",
            fontsize=10, color=ESCURO)
ax.axhspan(THRESH, 215, color=VERM, alpha=0.10, zorder=0)
ax.axhline(THRESH, color=VERM, ls="--", lw=1.4,
           label=f"Limiar de dessincronia ({THRESH} ms)")
ax.set_ylim(0, 215)
ax.set_ylabel("Tempo de resposta (ms)")
ax.set_title("Experimento 4 — Tempo de resposta aos controles de reprodução")
ax.legend(loc="upper right", fontsize=9)
fig.tight_layout()
fig.savefig(os.path.join(IMAGES, "exp4_resposta.png"), dpi=150)
plt.close(fig)

print("OK ->", IMAGES)
