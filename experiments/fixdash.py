#!/usr/bin/env python3
"""Remove travessões (—) do TCC, trocando por parênteses/vírgula conforme o
contexto. Mostra cada alteração para revisão."""
import os
import re

BASE = ("/mnt/c/Users/jhonm/Documents/.Documentos/Faculdade/TCC/"
        "João_Marques___TCC (1)")
FILES = [
    "1_introducao/cap1.tex",
    "3_trabalhosRelacionados/cap3.tex",
    "4_metodologia/cap4.tex",
    "5_resultados/cap5.tex",
    "6_conclusao/cap6.tex",
]


def fix(line):
    s = line
    # 1) células LaTeX --- da tabela do Exp.4
    s = s.replace("Pause --- interrupção", "Pause (interrupção)")
    s = s.replace("Seek --- reinício na posição", "Seek (reinício na posição)")
    # 2) rótulos "\textbf{Experimento N — Nome:}" / "Trecho X — Nome:" -> parênteses
    s = re.sub(r'(\\textbf\{(?:Experimento \d+|Trecho [A-Z])) — ([^}:]+):\}',
               r'\1 (\2):}', s)
    # 3) rótulos de célula multirow "{N — Nome}" -> "{N (Nome)}"
    s = re.sub(r'\{([0-9A-D]) — ([A-Za-zÀ-ÿ]+)\}', r'{\1 (\2)}', s)
    # 4) rótulo de célula no início da linha "A — Ação   &" -> "A (Ação)   &"
    s = re.sub(r'^([A-D]) — ([A-Za-zÀ-ÿ]+)(\s+&)', r'\1 (\2)\3', s)
    # 5) pares parentéticos " — X — " -> " (X) "
    while re.search(r' — [^—\n]+? — ', s):
        s = re.sub(r' — ([^—\n]+?) — ', r' (\1) ', s, count=1)
    # 6) travessões simples restantes -> vírgula
    s = re.sub(r'[ ]*—[ ]*', ', ', s)
    return s


for f in FILES:
    p = os.path.join(BASE, f)
    lines = open(p, encoding="utf-8").read().split("\n")
    n = 0
    for i, ln in enumerate(lines):
        if "—" in ln or "Pause ---" in ln or "Seek ---" in ln:
            nw = fix(ln)
            if nw != ln:
                print(f"[{f}:{i+1}]")
                print(f"  ANTES : {ln.strip()[:170]}")
                print(f"  DEPOIS: {nw.strip()[:170]}\n")
                lines[i] = nw
                n += 1
    open(p, "w", encoding="utf-8").write("\n".join(lines))
    print(f"### {f}: {n} linha(s) alterada(s)\n")
