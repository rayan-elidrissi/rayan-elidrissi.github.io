"""Trace-driven cache placement on eight edge nodes. Pooled, local and partially pooled demand forecasts."""
from collections import OrderedDict
from common import *
NODES, FILES, EPOCHS, CAP = 8, 1500, 16, .03
VOL = np.array([80, 120, 200, 300, 500, 900, 1600, 3000])                       # requests per epoch and node
def world(loc, seed):
    g = np.random.default_rng(seed); size = np.clip(g.lognormal(1.6, 1.1, FILES), .2, 200); z = 1 / np.arange(1, FILES + 1)**.9; z /= z.sum()
    glob = z[g.permutation(FILES)]; pref = np.stack([z[g.permutation(FILES)] for _ in range(NODES)]); tr = []
    for t in range(EPOCHS):
        for a in [glob, *pref]:                                                 # popularity drift: swap 3% of files each epoch
            i = g.choice(FILES, int(.03 * FILES), False); a[i] = a[np.roll(i, 1)]
        tr.append([g.choice(FILES, VOL[n], p=(1 - loc) * glob + loc * pref[n]) for n in range(NODES)])
    return size, tr
def forecast(H, kind):
    """H[node, file] is an exponentially decayed request count. Returns expected share per node."""
    g = H.sum(0) + .01; g = g / g.sum(); n = H.sum(1, keepdims=True)
    if kind == "Pooled": return np.repeat(g[None], NODES, 0)
    if kind == "Local": return H / np.maximum(n, 1)
    best = None                                                                 # Dirichlet prior centred on the pooled forecast, strength fitted by predictive likelihood
    for k in [10, 30, 100, 300, 1000, 3000, 10000, 100000]:
        P = (forecast.prev + k * forecast.pg) / (forecast.pn + k); ll = (forecast.last * np.log(P + 1e-12)).sum()
        if best is None or ll > best[0]: best = ll, k
    if kind == "Per-node pooling":
        K = [10, 30, 100, 300, 1000, 3000, 10000, 100000]; L = np.stack([(forecast.last * np.log((forecast.prev + k * forecast.pg) / (forecast.pn + k) + 1e-12)).sum(1) for k in K]); k = np.array(K)[L.argmax(0)][:, None]
        forecast.kn = k[:, 0]; return (H + k * g) / (n + k)
    forecast.k = best[1]; return (H + best[1] * g) / (n + best[1])
def fill(value, size, cap):
    o = np.argsort(-value); s = set(); u = 0
    for f in o:
        if value[f] <= 0: break
        if u + size[f] <= cap: s.add(int(f)); u += size[f]
    return s
def replay(loc, seed):
    size, tr = world(loc, seed); cap = CAP * size.sum(); res = {}; warm = 4
    def add(k, hit, tot, bh, bt): r = res.setdefault(k, np.zeros((NODES, 4))); r[n] += [hit, tot, bh, bt]
    for n in range(NODES):
        for pol in ["LRU", "LFU"]:
            c = OrderedDict(); u = 0; freq = np.zeros(FILES)
            for t in range(EPOCHS):
                h = b = 0
                for f in tr[t][n]:
                    f = int(f); freq[f] += 1
                    if f in c: h += 1; b += size[f]; c.move_to_end(f)
                    elif size[f] <= cap:
                        while u + size[f] > cap:
                            v = next(iter(c)) if pol == "LRU" else min(c, key=freq.item); u -= size[v]; del c[v]
                        c[f] = 1; u += size[f]
                if t >= warm: add(pol, h, len(tr[t][n]), b, size[tr[t][n]].sum())
    H = np.zeros((NODES, FILES)); ks = []
    for t in range(EPOCHS):
        cnt = np.stack([np.bincount(x, minlength=FILES) for x in tr[t]])
        if t >= warm:
            for kind in ["Pooled", "Local", "Partially pooled", "Per-node pooling"]:
                P = forecast(H, kind)
                if kind == "Partially pooled": ks.append(forecast.k)
                for n in range(NODES):
                    for obj, val in [("hits", P[n] / size), ("bytes", P[n])]:
                        s = np.zeros(FILES, bool); s[list(fill(val, size, cap))] = 1; add(f"{kind} · {obj}", cnt[n][s].sum(), cnt[n].sum(), (cnt[n] * size)[s].sum(), (cnt[n] * size).sum())
            for n in range(NODES): s = np.zeros(FILES, bool); s[list(fill(cnt[n] / size, size, cap))] = 1; add("Clairvoyant · hits", cnt[n][s].sum(), cnt[n].sum(), (cnt[n] * size)[s].sum(), (cnt[n] * size).sum())
        g = H.sum(0) + .01; forecast.prev, forecast.pn, forecast.pg, forecast.last = H.copy(), H.sum(1, keepdims=True), g / g.sum(), cnt; H = .8 * H + cnt
    return {k: dict(hit=v[:, 0].sum() / v[:, 1].sum(), node_hit=(v[:, 0] / v[:, 1]).tolist(), byte=v[:, 2].sum() / v[:, 3].sum()) for k, v in res.items()}, float(np.median(ks)), forecast.kn
LOC = [0, .2, .4, .6, .8, 1.]; S = 10; out = {}
if len(sys.argv) > 1: LOC = [float(sys.argv[1])]                                # python cache.py 0.4 computes one point, python cache.py merges and plots
part = lambda l: HERE / "results" / f"cache_{l}.part.json"
for l in LOC:
    if len(sys.argv) == 1 and part(float(l)).exists(): out[l] = json.loads(part(float(l)).read_text(encoding="utf8")); continue
    rs = [replay(l, s) for s in range(S)]; out[l] = {k: dict(hit=ci([r[0][k]["hit"] for r in rs]), byte=ci([r[0][k]["byte"] for r in rs]), mean_node_hit=ci([np.mean(r[0][k]["node_hit"]) for r in rs]), small=ci([np.mean(r[0][k]["node_hit"][:3]) for r in rs]), large=ci([np.mean(r[0][k]["node_hit"][-2:]) for r in rs])) for k in rs[0][0]}; out[l]["prior_strength"] = np.median([r[1] for r in rs])
if len(sys.argv) > 1: part(LOC[0]).write_text(json.dumps(out[LOC[0]], default=float), encoding='utf8'); sys.exit()
fig, ax = plt.subplots(1, 2, figsize=(8.6, 3.5), sharey=True)
for a, f, t in zip(ax, ["small", "large"], ["Three quietest nodes", "Two busiest nodes"]):
    for k, c in [("Pooled · hits", ORANGE), ("Local · hits", PURPLE), ("Partially pooled · hits", TEAL), ("LRU", GREY)]:
        m = np.array([out[l][k][f] for l in LOC]) * 100; a.plot(LOC, m[:, 0], "o-", color=c, label=k.split(" ·")[0]); a.fill_between(LOC, m[:, 0] - m[:, 1], m[:, 0] + m[:, 1], color=c, alpha=.15)
    a.set_title(t + ": hit rate (%)"); a.set_xlabel("Share of demand specific to the node")
ax[0].legend(fontsize=10); save(fig, "cache"); dump("cache", dict(setup=dict(nodes=NODES, files=FILES, epochs=EPOCHS, warmup=4, capacity_share=CAP, requests_per_epoch=VOL, seeds=S), results=out))
