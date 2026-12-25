"""Finding the moment a tool turns back. Camera-frame against workpiece-frame tracks, on simulated hand motion."""
from common import *
from scipy.signal import savgol_filter
FPS = 60
def clip(g, common, noise, tremor=.15):
    """Millimetres. One stroke out and one back. Both hands drift together by `common`. Real reversals sit at a known frame, with a dwell."""
    T = 4 * FPS; r = int(g.integers(int(1.3 * FPS), int(2.7 * FPS))); t = np.arange(T); amp = g.uniform(6, 12); dw = int(g.uniform(.03, .12) * FPS); up, dn = min(r, int(.7 * FPS)), int(.7 * FPS); s = np.zeros(T); f = lambda u: 10 * u**3 - 15 * u**4 + 6 * u**5
    s = amp * f(np.clip((t - r + up) / up, 0, 1)) - amp * f(np.clip((t - r - dw) / dn, 0, 1)); k = g.uniform(.3, .9, 3); ph = g.uniform(0, 6.3, 3); w = sum(np.sin(2 * np.pi * a * t / FPS + b) for a, b in zip(k, ph)) / 3 * common
    sm = np.convolve(g.normal(0, 1, T + 12), np.ones(13) / 13, "valid") * 13**.5 * tremor; return s + w + sm + g.normal(0, noise, T), w + g.normal(0, noise, T), r + dw / 2
def detect(x, win=15, band=.8):
    """Smooth, then report turning points separated by at least `band` mm of travel in each direction."""
    y = savgol_filter(x, win, 2); piv = [0]; d = 0; ext = 0; out = []
    for i in range(1, len(y)):
        if d >= 0 and y[i] > y[ext]: ext = i; d = d or (1 if y[ext] - y[piv[-1]] > band else 0)
        elif d <= 0 and y[i] < y[ext]: ext = i; d = d or (-1 if y[piv[-1]] - y[ext] > band else 0)
        if d > 0 and y[ext] - y[i] > band: out.append((ext, y[ext])); d = -1; ext = i
        elif d < 0 and y[i] - y[ext] > band: out.append((ext, y[ext])); d = 1; ext = i
    return [i for i, _ in out]
def trial(common, noise, frame, n=600, band=1.5):
    hit, fp, err = [], [], []
    for i in range(n):
        tool, hand, r = clip(np.random.default_rng(i), common, noise); p = detect(tool - hand if frame == "workpiece" else tool, band=band); e = [abs(q - r) / FPS * 1e3 for q in p]; ok = bool(e) and min(e) < 150; hit.append(ok); fp.append(len(p) - ok); err += [min(e)] if ok else []
    return dict(found=np.mean(hit), extra=np.mean(fp), exact=np.mean((np.array(hit)) & (np.array(fp) == 0)), error_ms_median=np.median(err) if err else None, error_ms_p90=np.quantile(err, .9) if err else None)
C = [0, 2, 4, 8, 12, 20]; rows = [dict(common_mm=c, frame=f, noise=.3, **trial(c, .3, f)) for c in C for f in ["camera", "workpiece"]]; nz = [dict(noise=n, frame=f, **trial(8, n, f)) for n in [.1, .3, .6, 1., 1.5] for f in ["camera", "workpiece"]]
bands = [dict(band=b, **trial(8, .3, "workpiece", band=b)) for b in [.5, 1, 1.5, 2.5, 4, 6]]; bcam = [dict(band=b, **trial(8, .3, "camera", band=b)) for b in [.5, 1, 1.5, 2.5, 4, 6]]
fig, ax = plt.subplots(1, 2, figsize=(8.6, 3.5)); tool, hand, r = clip(np.random.default_rng(4), 12, .3); t = np.arange(len(tool)) / FPS; ax[0].plot(t, tool, color=ORANGE, lw=1.2, label="Tool in the camera frame"); ax[0].plot(t, tool - hand, color=TEAL, lw=1.2, label="Tool relative to the supporting hand"); ax[0].axvline(r / FPS, color=GREY, ls="--", lw=1); ax[0].legend(fontsize=9.5); ax[0].set_title("One simulated stroke (mm)"); ax[0].set_xlabel("Time (s)")
for f, c in [("camera", ORANGE), ("workpiece", TEAL)]: ax[1].plot(C, [100 * x["exact"] for x in rows if x["frame"] == f], "o-", color=c, label=f.capitalize() + " frame")
ax[1].set_ylim(0, 104); ax[1].legend(fontsize=9.5); ax[1].set_title("Clips with the reversal and nothing else (%)"); ax[1].set_xlabel("Shared motion of both hands (mm)"); save(fig, "craft"); dump("craft", dict(clips=600, rows=rows, noise=nz, bands_workpiece=bands, bands_camera=bcam))
