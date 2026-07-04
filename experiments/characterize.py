#!/usr/bin/env python3
"""Experimento 5: calcula as metricas objetivas da vibracao de cada trecho de
video real e gera a figura comparativa.

Metricas (a partir da saida do canal center):
  amplitude media (ponderada no tempo), silencio preservado (% do tempo em 0),
  picos abruptos (subidas rapidas a niveis altos) e padrao ritmico (autocorrelacao
  do envelope, faixa de tempos 60-240 BPM).

Uso: python3 characterize.py [images_out_dir]
"""
import json
import os
import sys

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
IMAGES_DIR = sys.argv[1] if len(sys.argv) > 1 else (
    "/mnt/c/Users/jhonm/Documents/.Documentos/Faculdade/TCC/"
    "João_Marques___TCC (1)/images"
)
GRID_HZ = 100  # 10 ms

TRECHOS = [
    ("t5_acao",     "A — Ação (cena de explosão)",  "#c44536"),
    ("t5_musica",   "B — Música (pop/rock)",        "#1f6f8b"),
    ("t5_fala",     "C — Fala (narração)",          "#6a8d3f"),
    ("t5_ambiente", "D — Ambiente (sons suaves)",   "#8a6d3b"),
]

STRONG = 180   # amplitude considerada "forte"
PAUSE = 40     # amplitude abaixo disso = pausa/silêncio
EVENT_THR = 100  # limiar de cruzamento para contar um evento/pulso


def load(key):
    p = os.path.join(OUT, key + ".json")
    if not os.path.exists(p):
        return None
    d = json.load(open(p))
    iv = np.array(d["intervals"], float)
    amps = np.array(d["amplitudes"], float)
    ends = np.cumsum(iv) / 1000.0
    total = ends[-1]
    grid = np.arange(0, total, 1 / GRID_HZ)
    og = amps[np.clip(np.searchsorted(ends, grid, side="right"), 0, len(amps) - 1)]
    return {"iv": iv, "amps": amps, "total": total, "grid": grid, "og": og}


def metrics(key):
    x = load(key)
    if x is None:
        return None
    iv, amps, og = x["iv"], x["amps"], x["og"]
    totms = iv.sum()
    amean = float((amps * iv).sum() / totms)
    pct_strong = float(iv[amps >= STRONG].sum() / totms * 100)  # tempo forte
    pct_pause = float(iv[amps < PAUSE].sum() / totms * 100)     # tempo em pausa

    # densidade de eventos: cruzamentos de subida do limiar, com refratario 120ms
    refr = int(0.12 * GRID_HZ)
    ev, last = 0, -10**9
    for i in range(1, len(og)):
        if og[i - 1] < EVENT_THR <= og[i] and (i - last) > refr:
            ev += 1
            last = i
    events_s = ev / x["total"]

    return {
        "key": key, "amean": round(amean, 1),
        "pct_strong": round(pct_strong, 1), "pct_pause": round(pct_pause, 1),
        "events_s": round(events_s, 2),
    }


def main():
    present = [(k, lbl, c) for k, lbl, c in TRECHOS if load(k) is not None]
    res = []
    fig, axes = plt.subplots(len(present), 1, figsize=(10, 2.0 * len(present)),
                             sharex=True)
    if len(present) == 1:
        axes = [axes]
    for ax, (key, label, color) in zip(axes, present):
        x = load(key)
        m = metrics(key)
        res.append(m)
        ax.fill_between(x["grid"], 0, x["og"], color=color, alpha=0.85, lw=0)
        ax.set_ylim(0, 260)
        ax.set_ylabel("Vibração\n(0–255)")
        ax.set_title(
            f"{label}    |    média {m['amean']:.0f}   "
            f"forte≥{STRONG} {m['pct_strong']:.0f}%   "
            f"pausa<{PAUSE} {m['pct_pause']:.0f}%   eventos {m['events_s']:.1f}/s",
            fontsize=9, loc="left")
    axes[-1].set_xlabel("Tempo (s)")
    fig.tight_layout()
    os.makedirs(IMAGES_DIR, exist_ok=True)
    path = os.path.join(IMAGES_DIR, "exp5_conteudo.png")
    fig.savefig(path, dpi=150)
    plt.close(fig)

    with open(os.path.join(OUT, "metrics_exp5.json"), "w", encoding="utf-8") as f:
        json.dump(res, f, indent=2, ensure_ascii=False)
    print("\n===== METRICAS DO EXPERIMENTO 5 =====")
    for m in res:
        print(f"\n--- {m['key']} ---")
        for k, v in m.items():
            if k != "key":
                print(f"  {k}: {v}")
    print(f"\nfigura: {path}")


if __name__ == "__main__":
    main()
