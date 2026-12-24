"""Figura 2: pendiente de cada sector bajo cada variante metodológica de la auditoría (con IC 95 %)."""
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

sys.path.insert(0, str(Path(__file__).parent))
import lib_audit as L  # noqa: E402

R = L.S / "resultados"
a2 = json.loads((R / "a2_cubo.json").read_text(encoding="utf-8"))["tendencias"]
a3 = json.loads((R / "a3_ponderacion.json").read_text(encoding="utf-8"))["metodos"]
a6 = json.loads((R / "a6b_ensamble.json").read_text(encoding="utf-8"))["niveles"]
a7 = json.loads((R / "a7_original.json").read_text(encoding="utf-8"))["sectores"] if (R / "a7_original.json").exists() else {}
sect = ["HMO-C", "HMO-N", "HMO-NE", "HMO-SE", "HMO-S", "HMO-SO", "HMO-O", "HMO-NO"]
nombres = {"HMO-C": "Centro", "HMO-N": "Norte", "HMO-NE": "Noreste", "HMO-SE": "Sureste", "HMO-S": "Sur",
           "HMO-SO": "Suroeste", "HMO-O": "Oeste", "HMO-NO": "Noroeste"}
variantes = [
    ("Publicado (MOD11 Terra, GIBS, RA)", lambda s: (a2[f"{s}|MOD11|delta"]["pend"], a2[f"{s}|MOD11|delta"]["lo"], a2[f"{s}|MOD11|delta"]["hi"])),
    ("Original v061 sin QC", lambda s: tuple(a7[s]["original_sin_qc"][k] for k in ("pend", "lo", "hi")) if a7 else None),
    ("Original v061 con QC (D03)", lambda s: tuple(a7[s]["original_con_qc_D03"][k] for k in ("pend", "lo", "hi")) if a7 else None),
    ("MOD21 (TES), GIBS", lambda s: (a2[f"{s}|MOD21|delta"]["pend"], a2[f"{s}|MOD21|delta"]["lo"], a2[f"{s}|MOD21|delta"]["hi"])),
    ("Aqua 01:30, 2003-2019", lambda s: (a2[f"{s}|AQUA11|delta"]["pend"], a2[f"{s}|AQUA11|delta"]["lo"], a2[f"{s}|AQUA11|delta"]["hi"])),
    ("Relleno por anomalía", lambda s: (a3["anomalia"][s]["pend"], a3["anomalia"][s]["lo"], a3["anomalia"][s]["hi"])),
    ("Ensamble de referencias (medio)", lambda s: (a6["medio"]["sectores"][s]["ensamble"], *a6["medio"]["sectores"][s]["ensamble_ic"])),
    ("Ensamble de referencias (estricto)", lambda s: (a6["estricto"]["sectores"][s]["ensamble"], *a6["estricto"]["sectores"][s]["ensamble_ic"])),
]
colores = ["#111111", "#555555", "#999999", "#c0392b", "#2471a3", "#7d3c98", "#d35400", "#b9770e"]
fig, ax = plt.subplots(figsize=(13.5, 8))
y = 0
ticks, etiquetas = [], []
for s in sect:
    for k, ((nom, f), col) in enumerate(zip(variantes, colores)):
        v = f(s)
        if v is None:
            continue
        p, lo, hi = v
        yy = y + k * .11
        ax.plot([lo, hi], [yy, yy], c=col, lw=1.6)
        ax.plot(p, yy, "o", c=col, ms=4, label=nom if s == sect[0] else None)
    ticks.append(y + .38); etiquetas.append(nombres[s]); y += 1.15
ax.axvline(0, c="k", lw=.8)
ax.set_yticks(ticks); ax.set_yticklabels(etiquetas); ax.invert_yaxis()
ax.set_xlabel("Tendencia de (LST nocturna del sector − referencia), °C/década, junio-agosto 2001-2019 (IC 95 % de Sen)")
ax.legend(loc="upper left", bbox_to_anchor=(1.01, 1), fontsize=8, frameon=False)
ax.set_title("Auditoría: la misma pregunta con variantes razonables del producto, el método y la referencia")
fig.tight_layout(); fig.savefig(L.S / "figuras" / "f2_variantes_por_sector.png", dpi=130)
