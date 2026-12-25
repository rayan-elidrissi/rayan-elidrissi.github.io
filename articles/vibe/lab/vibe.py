"""Two hands meet, one is hidden, then they separate. Which tracker keeps the identities? All trackers get identical detections."""
import time
from common import *
FPS, R = 30, 1.0                                        # distances in hand widths. A hand closer than R to the other one is hidden
def scene(kind, hold, g, noise=.06, miss=.02):
    n = 30; u = np.linspace(-1, 1, 2 * n); h = int(hold * FPS); off = g.uniform(.15, .55); amp = g.uniform(3, 5)
    x = np.r_[u[:n], np.zeros(h), u[n:]] * amp; x = np.convolve(np.pad(x, 4, "edge"), np.ones(9) / 9, "valid"); y0 = .25 * np.sin(np.linspace(0, 2, len(x)) + g.uniform(0, 6))
    if kind == "bounce": x = -np.abs(x)                  # hands meet and go back to their own side
    A = np.stack([x, y0], 1); B = np.stack([-x, y0 + off], 1); P = np.stack([A, B], 1); front = g.integers(2); hid = np.linalg.norm(A - B, axis=1) < R; det = []
    for t in range(len(P)): det.append([(P[t, i] + g.normal(0, noise, 2), i) for i in g.permutation(2) if not (hid[t] and i != front) and g.random() > miss])
    look = np.array([[1., 0], [0, 1.]]); return P, det, hid, look
class Tracker:
    def __init__(s, motion, look_weight, match): s.m, s.w, s.match = motion, look_weight, match
    def run(s, det, look, g, blur):
        F = np.eye(4); F[0, 2] = F[1, 3] = 1; Q = np.diag([1e-4, 1e-4, 4e-3, 4e-3]); Hm = np.eye(2, 4); Rn = np.eye(2) * .06**2; x = None; out = []; lat = []
        for d in det:
            t0 = time.perf_counter_ns(); z = [p for p, _ in d]; e = [look[i] + g.normal(0, blur, 2) for _, i in d]
            if x is None:
                if len(z) < 2: out.append(None); continue
                x = [np.r_[p, 0, 0] for p in z]; Pc = [np.diag([.01, .01, .05, .05])] * 2; ap = list(e); ids = [i for _, i in d]; out.append((ids[0], ids[1])); continue
            if s.m: x = [F @ v for v in x]; Pc = [F @ p @ F.T + Q for p in Pc]
            c = np.array([[np.linalg.norm(v[:2] - p) + s.w * np.linalg.norm(a - b) for p, b in zip(z, e)] for v, a in zip(x, ap)]) if z else np.zeros((2, 0)); pair = [None, None]
            if len(z) == 2:
                if s.match == "optimal": pair = [0, 1] if c[0, 0] + c[1, 1] <= c[0, 1] + c[1, 0] else [1, 0]
                else: i, j = np.unravel_index(c.argmin(), c.shape); pair[i], pair[1 - i] = j, 1 - j
            elif len(z) == 1: pair[int(c[:, 0].argmin())] = 0
            for k, j in enumerate(pair):
                if j is None: continue
                if s.m: S = Hm @ Pc[k] @ Hm.T + Rn; K = Pc[k] @ Hm.T @ np.linalg.inv(S); x[k] = x[k] + K @ (z[j] - Hm @ x[k]); Pc[k] = (np.eye(4) - K @ Hm) @ Pc[k]
                else: x[k] = np.r_[z[j], 0, 0]
                if s.w: ap[k] = .9 * ap[k] + .1 * e[j]
            lat.append(time.perf_counter_ns() - t0); out.append(tuple(d[j][1] if j is not None else None for j in pair))
        last = next(o for o in reversed(out) if o and None not in o); first = next(o for o in out if o); return last == first, lat
TR = {"Nearest box": (0, 0, "greedy"), "Optimal assignment": (0, 0, "optimal"), "Constant velocity": (1, 0, "optimal"), "Velocity + appearance": (1, 3., "optimal")}
N = 400; HOLD = [0, .25, .5, 1., 2.]
def survival(kind):
    rows, lat = [], {k: [] for k in TR}
    for h in HOLD:
        ok = {k: [] for k in TR}; hid = []
        for i in range(N):
            P, det, hd, look = scene(kind, h, np.random.default_rng(i)); hid.append(hd.sum() / FPS)
            for k, (m, w, a) in TR.items(): r, l = Tracker(m, w, a).run(det, look, np.random.default_rng(10**5 + i), .35); ok[k].append(r); lat[k] += l
        rows.append(dict(kind=kind, pause_s=h, hidden_s=np.mean(hid), **{k: np.mean(v) for k, v in ok.items()}))
    return dict(rows=rows, latency_us={k: dict(zip(["p50", "p95", "p99"], np.quantile(v, [.5, .95, .99]) / 1e3)) for k, v in lat.items()})
def appearance(_):
    app = []; e = np.random.default_rng(0).normal(size=(100000, 2))
    for b in [.2, .35, .7, 1., 1.5, 2.5]:
        v = [Tracker(*TR["Velocity + appearance"]).run(scene(k, .5, np.random.default_rng(i))[1], np.eye(2), np.random.default_rng(i), b)[0] for i in range(N // 2) for k in ["cross", "bounce"]]
        app.append(dict(blur=b, single_frame_accuracy=float(np.mean(1 + b * e[:, 0] > b * e[:, 1])), survival=np.mean(v)))
    return app
part = lambda k: HERE / "results" / f"vibe_{k}.part.json"                         # python vibe.py cross | bounce | appearance, then python vibe.py to merge
W = dict(cross=survival, bounce=survival, appearance=appearance)
if len(sys.argv) > 1: part(sys.argv[1]).write_text(json.dumps(W[sys.argv[1]](sys.argv[1]), default=float)); sys.exit()
D = {k: json.loads(part(k).read_text()) if part(k).exists() else f(k) for k, f in W.items()}; rows = D["cross"]["rows"] + D["bounce"]["rows"]; app = D["appearance"]
fig, ax = plt.subplots(1, 2, figsize=(8.6, 3.5), sharey=True)
for a, kind in zip(ax, ["cross", "bounce"]):
    for k, c in zip(TR, [GREY, PURPLE, ORANGE, TEAL]): r = [x for x in rows if x["kind"] == kind]; a.plot([x["pause_s"] for x in r], [100 * x[k] for x in r], "o-", color=c, label=k)
    a.set_title("Hands cross" if kind == "cross" else "Hands touch and go back"); a.set_xlabel("Pause while overlapped (s)"); a.set_ylim(-4, 104)
ax[0].set_ylabel("Clips with identities intact (%)"); ax[0].legend(fontsize=9.5, loc="center right"); save(fig, "vibe")
dump("vibe", dict(clips_per_point=N, rows=rows, appearance=app, latency_us=D["cross"]["latency_us"]))
