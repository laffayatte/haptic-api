#!/usr/bin/env python3
"""Compara o audio sintetizado (ground truth) com a saida REAL do pipeline nos
DOIS perfis de geracao haptica e gera as figuras + metricas do Experimento 2.

Cada figura tem 2 paineis: onda + envelope RMS do audio (cima) e a amplitude de
vibracao 0..255 dos dois perfis sobreposta (baixo), com os beats marcados.

Perfis:
  voice  -> caminho de musica (voz->vibracao): mapeamento LINEAR e fiel.
  movie  -> caminho de filme: mapeador de IMPACTO (knee/gamma/onset/cauda).

Uso: python3 plot.py [images_out_dir]
"""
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
IMAGES_DIR = sys.argv[1] if len(sys.argv) > 1 else (
    "/mnt/c/Users/jhonm/Documents/.Documentos/Faculdade/TCC/"
    "João_Marques___TCC (1)/images"
)
HOP_MS = 16
WIN_FRAC = 0.45  # janela de busca do pico de saida apos cada beat (fracao do beat)

MODES = [
    ("voice", "Música (voz→vibração, linear)", "#1f6f8b", "-"),
    ("movie", "Filme (impacto)", "#c44536", "--"),
]
PATTERNS = ["p1_regular", "p2_acento", "p3_rampa"]
TITLES = {
    "p1_regular": "Padrão 1 — Batida regular (tum-tum-tum-tum)",
    "p2_acento": "Padrão 2 — Acento métrico (tum-tum-tum-TUM)",
    "p3_rampa": "Padrão 3 — Rampa de intensidade (crescendo)",
}


def rms_envelope(x, sr, hop_ms=HOP_MS):
    hop = max(1, round(sr * hop_ms / 1000))
    m = len(x) // hop
    env = np.empty(m)
    t = np.empty(m)
    for f in range(m):
        seg = x[f * hop:(f + 1) * hop]
        env[f] = np.sqrt(np.mean(seg * seg))
        t[f] = f * hop / sr
    return t, env


def step_from_segments(intervals, amplitudes):
    ends = np.cumsum(intervals) / 1000.0
    starts = np.concatenate([[0.0], ends[:-1]])
    return starts, ends, np.asarray(amplitudes, float)


def grid_amp(grid, ends, amps):
    return amps[np.clip(np.searchsorted(ends, grid, side="right"), 0, len(amps) - 1)]


def spearman(a, b):
    return float(np.corrcoef(np.argsort(np.argsort(a)),
                             np.argsort(np.argsort(b)))[0, 1])


def beat_peaks(grid, og, onsets, beat):
    pk = np.zeros(len(onsets))
    onset_t = np.full(len(onsets), np.nan)
    for i, o in enumerate(onsets):
        mask = (grid >= o) & (grid < o + WIN_FRAC * beat)
        if mask.any():
            w, wt = og[mask], grid[mask]
            pk[i] = w.max()
            above = np.where(w >= 0.5 * w.max())[0]
            if len(above):
                onset_t[i] = wt[above[0]]
    return pk, onset_t


def mode_metrics(name, mode, x, sr, t_env, env_n, gt):
    pj = json.load(open(os.path.join(OUT, f"{name}.{mode}.json")))
    _, ends, amps = step_from_segments(pj["intervals"], pj["amplitudes"])
    grid = np.arange(0, len(x) / sr, 0.002)
    og = grid_amp(grid, ends, amps)

    onsets = np.array(gt["beat_onsets_s"])
    in_amp = np.array(gt["beat_amplitudes"])
    beat = gt["beat_period_s"]
    pk, onset_t = beat_peaks(grid, og, onsets, beat)

    env_on_grid = np.interp(grid, t_env, env_n)
    m = {"mode": mode,
         "fidelity_corr": round(float(np.corrcoef(env_on_grid, og)[0, 1]), 3),
         "pulses_detected": int((pk >= 0.3 * pk.max()).sum()),
         "out_peak": [int(round(p)) for p in pk]}

    valid = onset_t[~np.isnan(onset_t)]
    if len(valid) >= 2:
        iois = np.diff(valid)
        m["std_ioi_ms"] = round(float(iois.std() * 1000), 1)

    if np.allclose(in_amp, in_amp[0]):
        m["out_peak_cv_pct"] = round(float(pk.std() / (pk.mean() or 1) * 100), 1)
    if "accent_ratio_expected" in gt:
        lo, hi = np.isclose(in_amp, in_amp.min()), np.isclose(in_amp, in_amp.max())
        m["accent_ratio_out"] = round(float(pk[hi].mean() / (pk[lo].mean() or 1)), 2)
    if not np.allclose(in_amp, in_amp[0]) and "accent_ratio_expected" not in gt:
        m["pearson_in_out"] = round(float(np.corrcoef(in_amp, pk)[0, 1]), 3)
        m["spearman_in_out"] = round(spearman(in_amp, pk), 3)
    return m, (ends, amps)


def analyze(name):
    x, sr = sf.read(os.path.join(OUT, name + ".wav"), dtype="float32")
    if x.ndim > 1:
        x = x.mean(axis=1)
    gt = json.load(open(os.path.join(OUT, name + ".json"), encoding="utf-8"))
    t_env, env = rms_envelope(x, sr)
    env_n = env / (env.max() or 1.0)
    onsets = np.array(gt["beat_onsets_s"])

    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(10, 5), sharex=True)
    tx = np.arange(len(x)) / sr
    ax1.plot(tx, x, color="#9bbcd4", lw=0.5)
    ax1.plot(t_env, env_n * np.abs(x).max(), color="#16425b", lw=1.5,
             label="Envelope RMS do áudio")
    ax1.set_ylabel("Áudio")
    ax1.legend(loc="upper right", fontsize=8)
    ax1.set_title(TITLES[name])

    metrics = {"name": name, "desc": gt.get("desc", ""),
               "n_beats": int(len(onsets)),
               "in_amp": [round(float(a), 3) for a in gt["beat_amplitudes"]],
               "modes": []}
    for mode, label, color, ls in MODES:
        m, (ends, amps) = mode_metrics(name, mode, x, sr, t_env, env_n, gt)
        metrics["modes"].append(m)
        sx = np.concatenate([[0.0], np.repeat(ends, 2)[:-1]])
        sy = np.repeat(amps, 2)
        ax2.plot(sx, sy[:len(sx)], color=color, lw=1.4, ls=ls, label=label)
    ax2.set_ylim(0, 262)
    ax2.set_ylabel("Vibração (0–255)")
    ax2.set_xlabel("Tempo (s)")
    ax2.legend(loc="upper right", fontsize=8)
    for o in onsets:
        ax1.axvline(o, color="#aaa", ls=":", lw=0.7)
        ax2.axvline(o, color="#aaa", ls=":", lw=0.7)

    fig.tight_layout()
    os.makedirs(IMAGES_DIR, exist_ok=True)
    path = os.path.join(IMAGES_DIR, "exp2_" + name + ".png")
    fig.savefig(path, dpi=150)
    plt.close(fig)
    metrics["figure"] = path
    return metrics


def main():
    results = [analyze(n) for n in PATTERNS]
    with open(os.path.join(OUT, "metrics.json"), "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2, ensure_ascii=False)
    print("\n===== METRICAS DO EXPERIMENTO 2 =====")
    for r in results:
        print(f"\n--- {r['name']}: {r['desc']} ---")
        print(f"  n_beats={r['n_beats']}  in_amp={r['in_amp']}")
        for m in r["modes"]:
            print(f"  [{m['mode']:5}] " +
                  "  ".join(f"{k}={v}" for k, v in m.items() if k != "mode"))
        print(f"  figura: {r['figure']}")


if __name__ == "__main__":
    main()
