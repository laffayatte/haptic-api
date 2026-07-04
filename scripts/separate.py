#!/usr/bin/env python3
"""Separa um WAV em stems (drums/bass/other/vocals) com Demucs.
Carrega/salva via soundfile pra não depender do torchaudio/torchcodec.
Uso: python3 separate.py <input.wav> <out_dir>
"""
import os
import sys

import soundfile as sf
import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model


def main():
    inp = sys.argv[1]
    out_dir = sys.argv[2]
    os.makedirs(out_dir, exist_ok=True)

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"device={device}", flush=True)

    model = get_model("htdemucs")
    model.to(device).eval()

    # (amostras, canais) -> (canais, amostras), estéreo
    wav, sr = sf.read(inp, dtype="float32", always_2d=True)
    x = torch.tensor(wav.T, dtype=torch.float32)
    if x.shape[0] == 1:
        x = x.repeat(2, 1)
    elif x.shape[0] > 2:
        x = x[:2]

    # normalização que o Demucs espera
    ref = x.mean(0)
    mean = ref.mean()
    std = ref.std() + 1e-8
    x = (x - mean) / std

    with torch.no_grad():
        sources = apply_model(
            model,
            x[None].to(device),
            split=True,
            overlap=0.25,
            progress=True,
            device=device,
        )[0]
    sources = sources * std + mean

    for name, src in zip(model.sources, sources):
        out = src.cpu().numpy().T  # (amostras, canais)
        sf.write(os.path.join(out_dir, f"{name}.wav"), out, sr, subtype="PCM_16")

    print("OK " + " ".join(model.sources), flush=True)


if __name__ == "__main__":
    main()
