"""Steps 1, 2 and 4 of the algorithm on our poster, on the replay of cache.py: a demand model trained by federated averaging,
a local refinement, and a placement rule learned from reward. Compared with the counting formula of cache.py.
Usage: python cache_learned.py 0.4 for one point, python cache_learned.py to merge."""
import sys; ARG = sys.argv[1:]; sys.argv = sys.argv[:1] + ["import"]
import json, types
from pathlib import Path
src = (Path(__file__).resolve().parent / "cache.py").read_text(encoding="utf8").split("LOC = [0, .2")[0]; base = types.ModuleType("base"); base.__file__ = __file__; exec(compile(src, "cache.py", "exec"), base.__dict__)
from common import *
NODES, FILES, EPOCHS, CAP, VOL, WARM = base.NODES, base.FILES, base.EPOCHS, base.CAP, base.VOL, 4
class Demand:
    """Score of a file = its own learned bias + a small network on the node's own recent counts of that file. Softmax over the catalogue."""
    H = 8
    def init(s, g): return dict(b=np.zeros(FILES), W=g.normal(0, .3, (3, s.H)), c=np.zeros(s.H), v=np.zeros(s.H))
    def feats(s, C, H, n): return np.stack([np.log1p(C), np.log1p(H), np.log1p(1500 * H / max(n, 1))], 1) / 3
    def forward(s, w, X): h = np.tanh(X @ w["W"] + w["c"]); z = w["b"] + h @ w["v"]; z = z - z.max(); p = np.exp(z); return h, p / p.sum()
    def grad(s, w, X, y):
        h, p = s.forward(w, X); r = p - y; q = r[:, None] * w["v"] * (1 - h * h); return dict(b=r + 1e-5 * w["b"], W=X.T @ q, c=q.sum(0), v=h.T @ r + 1e-4 * w["v"])
    def train(s, w, X, y, steps, lr):
        """Adam on the node, from the received weights. y is the share of each file in the period to predict."""
        w = {k: v.copy() for k, v in w.items()}; m = {k: 0 * v for k, v in w.items()}; u = {k: 0 * v for k, v in w.items()}
        for t in range(1, steps + 1):
            g = s.grad(w, X, y)
            for k in w: m[k] = .9 * m[k] + .1 * g[k]; u[k] = .99 * u[k] + .01 * g[k]**2; w[k] -= lr * (m[k] / (1 - .9**t)) / (np.sqrt(u[k] / (1 - .99**t)) + 1e-8)
        return w
def place(p, size, cap, th): return base.fill(p**th[0] / size**th[1], size, cap)
class Placement:
    """Direct policy search: value = p^a / size^b. After each period the node perturbs (a, b), scores the candidates by the hits they would have had, and moves to the best."""
    def __init__(s, g): s.th, s.g, s.sd = np.array([1., 1.]), g, .3
    def learn(s, p, size, cap, cnt):
        cand = [s.th] + [np.clip(s.th + s.g.normal(0, s.sd, 2), [.1, 0], 3) for _ in range(12)]; r = [cnt[list(place(p, size, cap, t))].sum() for t in cand]; s.th = .5 * s.th + .5 * cand[int(np.argmax(r))]
def replay(loc, seed):
    size, tr = base.world(loc, seed); cap = CAP * size.sum(); g = np.random.default_rng([seed, 7]); D = Demand(); H = np.zeros((NODES, FILES)); prev = np.zeros((NODES, FILES)); G = D.init(g); L = [D.init(np.random.default_rng([seed, 7])) for _ in range(NODES)]; rl = [Placement(np.random.default_rng([seed, n])) for n in range(NODES)]
    res, last, fc = {}, {}, base.forecast
    def log(k, n, S, cnt): a = res.setdefault(k, np.zeros((NODES, 4))); q = np.zeros(FILES, bool); q[list(S)] = 1; old = last.get((k, n), np.zeros(FILES, bool)); a[n] += [cnt[q].sum(), cnt.sum(), (cnt * size)[~q].sum(), size[q & ~old].sum()]; last[k, n] = q; return q
    for t in range(EPOCHS):
        cnt = np.stack([np.bincount(x, minlength=FILES) for x in tr[t]]); X = [D.feats(prev[n], H[n], H[n].sum()) for n in range(NODES)]
        if t >= WARM:
            P = {"Shared counts": fc(H, "Pooled"), "Local counts": fc(H, "Local"), "Mixture of counts": fc(H, "Per-node pooling"), "Federated model": np.stack([D.forward(G, X[n])[1] for n in range(NODES)]), "Local model": np.stack([D.forward(L[n], X[n])[1] for n in range(NODES)])}
            if t > WARM: P["Federated, refined on the node"] = np.stack([D.forward(R[n], X[n])[1] for n in range(NODES)])
            else: P["Federated, refined on the node"] = P["Federated model"]
            for k, p in P.items():
                Q = [log(k, n, place(p[n], size, cap, (1, 1)), cnt[n]) for n in range(NODES)]
                if k == "Mixture of counts": U = np.any(Q, 0); [res.setdefault("Mixture, neighbours answer misses", np.zeros((NODES, 4))).__setitem__(n, res["Mixture, neighbours answer misses"][n] + [cnt[n][U].sum(), cnt[n].sum(), (cnt[n] * size)[~U].sum(), 0]) for n in range(NODES)]
            for k in ["Mixture of counts", "Federated, refined on the node"]:
                for n in range(NODES): log(k + " + learned placement", n, place(P[k][n], size, cap, rl[n].th if k[0] == "M" else (1, 1)), cnt[n]) if k[0] == "M" else None
            for n in range(NODES): rl[n].learn(P["Mixture of counts"][n], size, cap, cnt[n]); log("Clairvoyant", n, base.fill(cnt[n] / size, size, cap), cnt[n])
        if t:                                                                         # learn to predict this period from the features known before it
            y = cnt / cnt.sum(1, keepdims=True)
            for _ in range(5): W = [D.train(G, X[n], y[n], 12, .05) for n in range(NODES)]; w = VOL / VOL.sum(); G = {k: sum(w[n] * W[n][k] for n in range(NODES)) for k in G}
            R = [D.train(G, X[n], y[n], 12, .05) for n in range(NODES)]; L = [D.train(L[n], X[n], y[n], 60, .05) for n in range(NODES)]
        S = H.sum(0) + .01; fc.prev, fc.pn, fc.pg, fc.last = H.copy(), H.sum(1, keepdims=True), S / S.sum(), cnt; H = .8 * H + cnt; prev = cnt
    tot = [sum((np.bincount(x, minlength=FILES) * size).sum() for x in [tr[t][n] for t in range(WARM, EPOCHS)]) for n in range(NODES)]
    return {k: dict(hit=v[:, 0].sum() / v[:, 1].sum(), small=float((v[:3, 0] / v[:3, 1]).mean()), origin=v[:, 2:].sum() / sum(tot), origin_small=float(v[:3, 2:].sum() / sum(tot[:3])), fill=v[:, 3].sum() / sum(tot)) for k, v in res.items()}, [r.th.tolist() for r in rl]
LOC = [0., .2, .4, .6, .8, 1.]; S = 10; part = lambda l: HERE / "results" / f"cache_learned_{l}.part.json"
if __name__ == "__main__":
    if ARG: l = float(ARG[0]); rs = [replay(l, s) for s in range(int(ARG[1]) if len(ARG) > 1 else S)]; o = {k: {m: ci([r[0][k][m] for r in rs]) for m in rs[0][0][k]} for k in rs[0][0]}; part(l).write_text(json.dumps(dict(results=o, placement=np.median([r[1] for r in rs], (0, 1)).tolist()))); [print(l, k.ljust(44), *[f"{m} {100 * v[0]:.1f}±{100 * v[1]:.1f}" for m, v in e.items()]) for k, e in o.items()]
    else: (HERE / "results" / "cache_learned.json").write_text(json.dumps({str(l): json.loads(part(l).read_text()) for l in LOC}, indent=1))
