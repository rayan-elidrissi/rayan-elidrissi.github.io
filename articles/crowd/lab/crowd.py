"""P2PNet-style point prediction on synthetic perspective crowds. Hungarian matching against nearest-point assignment.
python crowd.py hungarian 0 trains one model, python crowd.py merges."""
import torch, time, cv2
import torch.nn as nn, torch.nn.functional as F
from scipy.optimize import linear_sum_assignment as lsa
from common import *
torch.set_num_threads(5); S, ST = 128, 4
def scene(g):
    n = int(g.integers(20, 90)); im = np.full((S, S), .45, np.float32) + cv2.resize(g.normal(0, .12, (8, 8)).astype(np.float32), (S, S)); y = 14 + (S - 22) * g.beta(1.0, 1.9, n); x = g.uniform(4, S - 4, n); P = np.stack([x, y], 1)[np.argsort(y)]
    for (a, b) in P: r = 1.3 + 4.2 * b / S; c = float(g.uniform(.0, 1.)); cv2.ellipse(im, (int(a * 16), int((b + 2.1 * r) * 16)), (int(1.5 * r * 16), int(1.7 * r * 16)), 0, 0, 360, c, -1, cv2.LINE_AA, 4); cv2.circle(im, (int(a * 16), int(b * 16)), int(r * 16), float(np.clip(.75 + g.normal(0, .1), 0, 1)), -1, cv2.LINE_AA, 4)
    vis = [i for i, (a, b) in enumerate(P) if not any(np.hypot(a - c, b + 0 - (d + 2.1 * (1.3 + 4.2 * d / S)) * 0 - d) < .6 * (1.3 + 4.2 * d / S) for c, d in P[i + 1:])]; return (im + g.normal(0, .04, im.shape)).astype(np.float32), P[vis].astype(np.float32)
def data(n, seed): g = np.random.default_rng(seed); z = [scene(g) for _ in range(n)]; return torch.from_numpy(np.stack([a for a, _ in z]))[:, None], [b for _, b in z]
class Net(nn.Module):
    def __init__(s):
        super().__init__(); c = lambda i, o, st=1, d=1: nn.Sequential(nn.Conv2d(i, o, 3, st, d, d, bias=False), nn.BatchNorm2d(o), nn.ReLU()); s.b = nn.Sequential(c(1, 24), c(24, 40, 2), c(40, 40), c(40, 64, 2), c(64, 64), c(64, 64, 1, 2), c(64, 64)); s.h = nn.Conv2d(64, 3, 1); nn.init.constant_(s.h.bias, 0); s.h.bias.data[2] = -2; k = (torch.arange(S // ST) + .5) * ST; s.register_buffer("a", torch.stack(torch.meshgrid(k, k, indexing="xy"), -1).reshape(-1, 2))
    def forward(s, x): o = s.h(s.b(x)).flatten(2).transpose(1, 2); return s.a + 8 * torch.tanh(o[..., :2]), o[..., 2]
def assign(p, l, gt, how):
    D = np.linalg.norm(p[:, None] - gt[None], axis=-1)
    if how == "hungarian": return lsa(.05 * D - 1 / (1 + np.exp(-l))[:, None])
    j = D.argmin(1); i = np.flatnonzero(D[np.arange(len(p)), j] < 4); return i, j[i]                 # every proposal close to a head gets credit
def score(P, L, G, th):
    """Greedy one-to-one evaluation. A match must fall within half the mean distance to the 3 nearest heads (the paper's normalisation)."""
    r = []
    for p, l, gt in zip(P, L, G):
        k = l > th; q = p[k][np.argsort(-l[k])]; D = np.linalg.norm(gt[:, None] - gt[None], axis=-1); nn_ = np.sort(D, 1)[:, 1:4].mean(1); free = np.ones(len(gt), bool); hit = []
        for a in q:
            d = np.linalg.norm(gt - a, axis=1) / nn_; d[~free] = 9; j = d.argmin(); ok = d[j] < .5; hit.append(ok); free[j] &= not ok
        r.append((len(q), len(gt), sum(hit), hit, np.sort(-l[k]), free, nn_))
    return r
def nap(P, L, G):
    r = score(P, L, G, -20); s = np.concatenate([-x[4] for x in r]); h = np.concatenate([x[3] for x in r])[np.argsort(-s)]; tp = np.cumsum(h); pr = tp / np.arange(1, len(h) + 1); return float((np.maximum.accumulate(pr[::-1])[::-1] * h).sum() / sum(x[1] for x in r))
def train(how, seed, steps=450, bs=8):
    torch.manual_seed(seed); X, G = data(500, seed); net = Net(); opt = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-4); sch = torch.optim.lr_scheduler.OneCycleLR(opt, 4e-3, total_steps=steps); g = np.random.default_rng(seed); t = time.time()
    for it in range(steps):
        j = g.choice(500, bs, False); p, l = net(X[j]); pn, ln = p.detach().numpy(), l.detach().numpy(); tgt = torch.zeros_like(l); reg = 0; m = 0
        for b in range(bs): i, k = assign(pn[b], ln[b], G[j[b]], how); tgt[b, i] = 1; reg = reg + ((p[b, i] - torch.from_numpy(G[j[b]][k]))**2).sum(); m += len(i)
        w = torch.where(tgt > 0, 1., .5); loss = F.binary_cross_entropy_with_logits(l, tgt, w, reduction="sum") / m + .02 * reg / m; opt.zero_grad(); loss.backward(); opt.step(); sch.step()
    net.eval(); V, GV = data(100, 777); T, GT = data(300, 888)
    with torch.no_grad(): f = lambda X: [np.concatenate(z) for z in zip(*[[a.numpy() for a in net(x)] for x in X.split(50)])]; pv, lv = f(V); pt, lt = f(T)
    mae = lambda Q, G, th: np.mean([abs((l > th).sum() - len(q)) for (_, l), q in zip(Q, G)]); out = {}
    for rad in [0, 1.5, 2.5, 3.5, 5, 7]:                                              # suppression radius and threshold are chosen on validation images only
        Q = [nms(p, l, rad) for p, l in zip(pv, lv)]
        for th in np.arange(-4, 8, .25):
            m = mae(Q, GV, th)
            for k in (["none"] if rad == 0 else []) + ["nms"]:
                if k not in out or m < out[k][0]: out[k] = m, rad, th
    return dict(how=how, seed=seed, steps=steps, **{k: report([nms(p, l, rad) for p, l in zip(pt, lt)], GT, th) | dict(radius=rad, threshold=float(th)) for k, (_, rad, th) in out.items()})
def nms(p, l, rad):
    """Greedy suppression of candidates within `rad` pixels of a stronger one."""
    o = np.argsort(-l)[:400]; p, l = p[o], l[o]
    if rad == 0: return p, l
    D = np.linalg.norm(p[:, None] - p[None], axis=-1) < rad; keep = np.ones(len(p), bool)
    for i in range(len(p)):
        if keep[i]: keep[i + 1:] &= ~D[i, i + 1:]
    return p[keep], l[keep]
def report(Q, GT, th):
    P, L = zip(*Q); r = score(P, L, GT, th); n = np.array([[a, b, c] for a, b, c, *_ in r]); wrong = (n[:, 0] - n[:, 2]) + (n[:, 1] - n[:, 2]); ce = np.abs(n[:, 0] - n[:, 1]); near = ce <= 1; fr = np.concatenate([x[5] for x in r]); sp = np.concatenate([x[6] for x in r]); q = np.quantile(sp, [.25, .75])
    return dict(mae=ce.mean(), mean_count=n[:, 1].mean(), nap=nap(P, L, GT), precision=n[:, 2].sum() / n[:, 0].sum(), recall=n[:, 2].sum() / n[:, 1].sum(), errors_per_image=wrong.mean(), near_perfect_share=near.mean(), errors_when_count_within_1=wrong[near].mean() if near.any() else None, hidden=1 - ce.sum() / wrong.sum(), miss_dense=fr[sp <= q[0]].mean(), miss_sparse=fr[sp >= q[1]].mean(), scatter=[ce.tolist(), wrong.tolist()])
if __name__ == "__main__":
    part = lambda h, s: HERE / "results" / f"crowd_{h}_{s}.part.json"
    if len(sys.argv) > 1: h, s = sys.argv[1], int(sys.argv[2]); r = train(h, s); part(h, s).write_text(json.dumps(r, default=float)); print({k: {a: b for a, b in v.items() if a != "scatter"} if isinstance(v, dict) else v for k, v in r.items()}); sys.exit()
    R = [json.loads(part(h, s).read_text()) if part(h, s).exists() else json.loads(json.dumps(train(h, s), default=float)) for h in ["hungarian", "nearest"] for s in range(3)]; V = {"Nearest": ("nearest", "none"), "Nearest + suppression": ("nearest", "nms"), "One-to-one": ("hungarian", "none"), "One-to-one + suppression": ("hungarian", "nms")}; agg = {}
    for name, (h, k) in V.items(): rs = [r[k] for r in R if r["how"] == h]; agg[name] = {m: None if None in (v := [r[m] for r in rs]) else [np.mean(v), np.min(v), np.max(v)] for m in rs[0] if m != "scatter"}
    fig, ax = plt.subplots(1, 2, figsize=(8.6, 3.5)); g = np.random.default_rng(0)
    for n, c in [("Nearest + suppression", ORANGE), ("One-to-one", TEAL)]: h, k = V[n]; ce, w = map(np.array, next(r for r in R if r["how"] == h and r["seed"] == 0)[k]["scatter"]); ax[0].plot(ce + g.uniform(-.3, .3, len(ce)), w + g.uniform(-.3, .3, len(ce)), ".", ms=4, alpha=.6, color=c, label=n)
    ax[0].plot([0, 15], [0, 15], color=GREY, lw=1); ax[0].legend(fontsize=9.5, markerscale=2); ax[0].set_xlabel("Counting error (people)"); ax[0].set_title("Localisation mistakes per image")
    for i, (n, c) in enumerate([("Nearest + suppression", ORANGE), ("One-to-one", TEAL)]):
        v = [agg[n][k] for k in ["miss_sparse", "miss_dense"]]; ax[1].bar(np.arange(2) + (i - .5) * .36, [100 * x[0] for x in v], .34, color=c, yerr=[[100 * (x[0] - x[1]) for x in v], [100 * (x[2] - x[0]) for x in v]], ecolor="#555", capsize=2)
    ax[1].set_xticks([0, 1], ["Sparsest quarter", "Densest quarter"]); ax[1].set_title("Heads missed (%)"); save(fig, "crowd"); dump("crowd", dict(images=dict(train=500, validation=100, test=300), steps=450, batch=8, summary=agg, runs=[{k: ({a: b for a, b in v.items() if a != "scatter"} if isinstance(v, dict) else v) for k, v in r.items()} for r in R]))
