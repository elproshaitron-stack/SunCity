"""A4. Autocorrelación, IC robustos, Hamed-Rao, correcciones múltiples y dependencia entre sectores."""
import json
import sys
from pathlib import Path

import numpy as np
import pymannkendall as mk
from scipy import stats
from statsmodels.stats.multitest import multipletests

sys.path.insert(0, str(Path(__file__).parent))
import lib_audit as L  # noqa: E402

SAL = L.S / "resultados"
series = np.load(SAL / "series.npy", allow_pickle=True).item()
anios = np.arange(2001, 2020); i0, i1 = 0, 19
sect = ["HMO-C", "HMO-N", "HMO-NE", "HMO-SE", "HMO-S", "HMO-SO", "HMO-O", "HMO-NO"]
D = {s: series[f"{s}|MOD11"][i0:i1] - series["RA|MOD11"][i0:i1] for s in sect}
res = {"sector": {}, "multiples": {}, "dependencia": {}}
p_pub = []
for s in sect:
    y = D[s]
    r = L.sen_mk(y, anios)
    hr = mk.hamed_rao_modification_test(y)
    hr1 = mk.hamed_rao_modification_test(y, lag=1)
    yp = mk.yue_wang_modification_test(y)
    pre = mk.pre_whitening_modification_test(y)
    p_tf, r1d = L.tfpw_p(y)
    lo_b, hi_b = L.bootstrap_bloques_ic(y, b=3)
    lo_b5, hi_b5 = L.bootstrap_bloques_ic(y, b=5)
    # Regresión OLS con errores AR(1) (Prais-Winsten / GLSAR) como comprobación paramétrica
    import statsmodels.api as sm
    X = sm.add_constant(anios.astype(float))
    gl = sm.GLSAR(y, X, rho=1).iterative_fit(maxiter=20)
    ols = sm.OLS(y, X).fit()
    hac = sm.OLS(y, X).fit(cov_type="HAC", cov_kwds={"maxlags": 2})
    res["sector"][s] = dict(
        pend=round(r["pend"], 3), ic_sen=[round(r["lo"], 3), round(r["hi"], 3)], p_mk=round(r["p"], 4),
        r1_residuos=round(L.r1_residuos(y), 3), r1_serie=round(float(np.corrcoef(y[1:], y[:-1])[0, 1]), 3),
        p_hamed_rao_todos=round(hr.p, 4), p_hamed_rao_lag1=round(hr1.p, 4), p_yue_wang=round(yp.p, 4),
        p_preblanqueo=round(pre.p, 4), p_tfpw=round(p_tf, 4), r1_sin_tendencia=round(r1d, 3),
        ic_bloques_b3=[round(lo_b, 3), round(hi_b, 3)], ic_bloques_b5=[round(lo_b5, 3), round(hi_b5, 3)],
        ols=round(ols.params[1] * 10, 3), p_ols=round(ols.pvalues[1], 4), p_hac=round(hac.pvalues[1], 4),
        glsar=round(gl.params[1] * 10, 3), p_glsar=round(gl.pvalues[1], 4), rho_glsar=round(float(gl.model.rho[0]), 3),
        n_efectivo_ar1=round(19 * (1 - max(L.r1_residuos(y), 0)) / (1 + max(L.r1_residuos(y), 0)), 1))
    p_pub.append(max(r["p"], hr.p) if np.isfinite(hr.p) else r["p"])
p_pub = np.array(p_pub)
for met in ("fdr_bh", "fdr_by", "holm", "bonferroni"):
    q = multipletests(p_pub, method=met)[1]
    res["multiples"][met] = {s: round(float(v), 4) for s, v in zip(sect, q)}
# Con p robustos (máx de TFPW, preblanqueo, Yue-Wang y el publicado)
p_rob = np.array([max(p_pub[k], res["sector"][s]["p_tfpw"], res["sector"][s]["p_yue_wang"], res["sector"][s]["p_preblanqueo"])
                  for k, s in enumerate(sect)])
res["multiples"]["bh_con_p_robusto"] = {s: round(float(v), 4) for s, v in zip(sect, multipletests(p_rob, method="fdr_bh")[1])}
res["multiples"]["by_con_p_robusto"] = {s: round(float(v), 4) for s, v in zip(sect, multipletests(p_rob, method="fdr_by")[1])}
# Dependencia: la referencia común. Prueba de permutación conjunta (permuta años, conserva la correlación entre sectores)
M = np.array([D[s] for s in sect])
def tau_vec(M):
    return np.array([stats.kendalltau(anios, m).statistic for m in M])
obs = tau_vec(M)
rng = np.random.default_rng(11)
B = 5000
maxnull = np.empty(B); conteo = np.empty(B)
for b in range(B):
    perm = rng.permutation(19)
    t = tau_vec(M[:, perm])
    maxnull[b] = t.max(); conteo[b] = 0
res["dependencia"]["p_permutacion_max_tau_ajustado"] = {s: round(float((np.sum(maxnull >= o) + 1) / (B + 1)), 4) for s, o in zip(sect, obs)}
# Permutación por bloques circulares (conserva autocorrelación aprox.)
maxnull_b = np.empty(B)
for b in range(B):
    k = rng.integers(1, 19); idx = np.roll(np.arange(19), k)
    if rng.random() < .5: idx = idx[::-1]
    maxnull_b[b] = tau_vec(M[:, idx]).max()
res["dependencia"]["p_rotacion_max_tau"] = {s: round(float((np.sum(maxnull_b >= o) + 1) / (B + 1)), 4) for s, o in zip(sect, obs)}
# Media de la ciudad (un solo test) y descomposición sector vs referencia
ciudad = np.nanmean(M, 0)
res["dependencia"]["ciudad_media_delta"] = {k: round(v, 4) if isinstance(v, float) else v for k, v in L.sen_mk(ciudad, anios).items()}
res["dependencia"]["ciudad_tfpw_p"] = round(L.tfpw_p(ciudad)[0], 4)
# Contraste entre sectores: ¿difieren las pendientes entre sí? (sector − media de la ciudad, la referencia se cancela)
res["dependencia"]["contraste_sector_menos_ciudad"] = {
    s: {k: round(v, 4) if isinstance(v, float) else v for k, v in L.sen_mk(D[s] - ciudad, anios).items()} for s in sect}
(SAL / "a4_tendencias.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
for s, v in res["sector"].items():
    print(s, v)
for k, v in res["multiples"].items():
    print(k, v)
for k, v in res["dependencia"].items():
    print(k, v)
