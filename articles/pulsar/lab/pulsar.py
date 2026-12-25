"""Does a pick-and-place policy survive a forearm swap? Kinematic 3-joint arm, behaviour cloning, 5 seeds, 100 held-out starts.
All networks train at once as one batched ensemble. A generic arm, not S1: no Pulsar geometry or data is used."""
import torch, time
from common import *
torch.set_num_threads(5); L1, H, TOOL, T = .30, .30, .12, 110; HOVER, GRASP = .14, .02; TRAY = torch.tensor([.05, .36, .05]); BUD = [5, 20, 50]; SEEDS = 5
def fk(q, L2): r = L1 * torch.cos(q[..., 1]) + L2 * torch.cos(q[..., 1] + q[..., 2]); return torch.stack([r * torch.cos(q[..., 0]), r * torch.sin(q[..., 0]), H - TOOL + L1 * torch.sin(q[..., 1]) + L2 * torch.sin(q[..., 1] + q[..., 2])], -1)
def ik(p, L2):
    r = p[..., :2].norm(dim=-1); z = p[..., 2] - H + TOOL; c = ((r * r + z * z - L1**2 - L2**2) / (2 * L1 * L2)).clamp(-.9999, .9999); e = -torch.acos(c)
    return torch.stack([torch.atan2(p[..., 1], p[..., 0]), torch.atan2(z, r) - torch.atan2(L2 * torch.sin(e), L1 + L2 * torch.cos(e)), e], -1)
def starts(shape, g): r = .27 + .16 * torch.rand(shape, generator=g); a = -1.0 + 1.4 * torch.rand(shape, generator=g); return torch.stack([r * torch.cos(a), r * torch.sin(a), torch.full(shape, GRASP)], -1)
HOME = torch.tensor([.30, 0., .20])
def expert(x, obj, hold):
    """Cartesian waypoint controller. Returns a displacement and a gripper command in [-1, 1]."""
    goal = torch.where(hold[..., None], TRAY.expand_as(x), obj); d = goal[..., :2] - x[..., :2]; far = d.norm(dim=-1); high = x[..., 2] > HOVER - .03
    z = torch.where(far > .015, HOVER, goal[..., 2]); mv = torch.where((high | (far < .02))[..., None], d, torch.zeros_like(d)); dp = torch.cat([mv, (z - x[..., 2])[..., None]], -1); dp = dp * (.025 / dp.norm(dim=-1, keepdim=True).clamp(min=.025))
    at = (far < .006) & ((x[..., 2] - goal[..., 2]).abs() < .006); return dp, torch.where(hold ^ at, 1., -1.)
def observe(q, hold, obj, L): x = fk(q, L); return torch.cat([torch.sin(q), torch.cos(q), x * 4, obj * 4, (obj - x) * 10, hold[..., None] * 2. - 1], -1), x
def step(q, a, rep, belief):
    """The controller only knows `belief`, the forearm length written in its model."""
    goal = q + a * .1 if rep == "joint" else ik(fk(q, belief) + a * .025, belief); return q + .7 * (goal - q).clamp(-.15, .15)
def demos(n, L, g):
    obj = starts((n,), g); q = ik(HOME.expand(n, 3), L) + .08 * torch.randn(n, 3, generator=g); hold = torch.zeros(n, dtype=bool); live = ~hold; O, J, C, K = [], [], [], []
    for _ in range(T):
        o, x = observe(q, hold, torch.where(hold[..., None], x if _ else obj, obj), L); dp, gr = expert(x, obj, hold); dj = ik(x + dp, L) - q; O.append(o); J.append(torch.cat([dj * 10, gr[:, None]], -1)); C.append(torch.cat([dp * 40, gr[:, None]], -1)); K.append(live.clone())
        noisy = dp + .004 * torch.randn(n, 3, generator=g); q = q + .7 * (ik(x + noisy, L) - q); new = fk(q, L); done = hold & (gr < 0); hold = hold | (~hold & (gr > 0)); live = live & ~done; obj = torch.where(hold[..., None], new, obj)
    m = torch.stack(K, 1).reshape(-1); f = lambda v: torch.stack(v, 1).reshape(n * T, -1)[m]; return f(O), f(J), f(C)
class Ens:
    def __init__(s, M, i, o, h=128, seed=0):
        g = torch.Generator().manual_seed(seed); d = [i, h, h, o]; s.p = [(torch.randn(M, a, b, generator=g) * (2 / a)**.5 * (.1 if b == o else 1)) for a, b in zip(d, d[1:])]; s.b = [torch.zeros(M, 1, b) for b in d[1:]]
    def __call__(s, x):
        for k in range(3): x = torch.baddbmm(s.b[k], x, s.p[k]); x = torch.tanh(x) if k < 2 else x
        return x
    def pick(s, idx): e = object.__new__(Ens); e.p = [v[idx].clone() for v in s.p]; e.b = [v[idx].clone() for v in s.b]; return e
    def fit(s, data, steps, lr, bs=192, seed=0):
        """data: one (obs, action) pair per member"""
        g = torch.Generator().manual_seed(seed); P = s.p + s.b; [v.requires_grad_(True) for v in P]; opt = torch.optim.Adam(P, lr); N = [len(d[0]) for d in data]; off = np.r_[0, np.cumsum(N)[:-1]]; X = torch.cat([d[0] for d in data]); Y = torch.cat([d[1] for d in data]); n, off = torch.tensor(N)[:, None], torch.tensor(off)[:, None]
        for i in range(steps):
            for gr in opt.param_groups: gr["lr"] = lr * (1 - i / steps) + 1e-5
            j = (torch.rand(len(N), bs, generator=g) * n).long() + off; e = (s(X[j]) - Y[j])**2; loss = (e[..., :3].sum(-1) + .3 * e[..., 3]).mean(1).sum(); opt.zero_grad(); loss.backward(); opt.step()
        [v.requires_grad_(False) for v in P]; return s
@torch.no_grad()
def evaluate(net, M, true, belief, rep, test):
    """true, belief: forearm length per member. Returns success and first failure stage per member."""
    t, b = torch.tensor(true)[:, None], torch.tensor(belief)[:, None]; n = test.shape[0]; obj = test.expand(M, n, 3).clone(); q = ik(HOME.expand(M, n, 3), t); hold = torch.zeros(M, n, dtype=bool); res = torch.zeros(M, n, dtype=torch.long)   # 0 running 1 ok 2 grasp 3 place
    for _ in range(T + 40):
        o, _x = observe(q, hold, torch.where(hold[..., None], fk(q, b), obj), b); a = net(o); grip = a[..., 3] > 0; x = fk(q, t); run = res == 0
        ok = ((x[..., :2] - obj[..., :2]).norm(dim=-1) < .012) & ((x[..., 2] - GRASP).abs() < .012); close = run & ~hold & grip; res[close & ~ok] = 2; rel = run & hold & ~grip; good = ((x[..., :2] - TRAY[:2]).norm(dim=-1) < .04) & (x[..., 2] < .08); res[rel & good] = 1; res[rel & ~good] = 3; hold = (hold | (close & ok)) & ~rel
        nq = step(q, a[..., :3], rep, b); q = torch.where((res == 0)[..., None], nq, q); obj = torch.where(hold[..., None], fk(q, t), obj)
    stage = {"success": res == 1, "reach": (res == 0) & ~hold, "grasp": res == 2, "place": (res == 3) | ((res == 0) & hold)}; return {k: v.float().mean(1).numpy() for k, v in stage.items()}
def calibration():
    """How wrong can the forearm length be, and how few touches of known points fix it?"""
    test = starts((100,), torch.Generator().manual_seed(999)); src = [demos(200, .30, torch.Generator().manual_seed(s)) for s in range(SEEDS)]; pre = Ens(SEEDS, 16, 4, seed=7).fit([(d[0], d[2]) for d in src], 5000, 2e-3); res = dict(error=[], touch=[]); L = .33
    for mm in [0, 2, 4, 6, 8, 10, 12, 15, 20, 30]:
        r = [evaluate(pre, SEEDS, [L] * 5, [L + s * mm / 1000] * 5, "cartesian", test)["success"] for s in (-1, 1)]; res["error"].append(dict(error_mm=mm, success=ci(np.mean(r, 0))))
    g = np.random.default_rng(0)
    for noise in [1, 3, 5]:
        for k in [1, 3, 10]:
            S_, E_ = [], []
            for rep in range(12):
                bel = []
                for m in range(SEEDS):                                              # touch k points with known position. Encoders are exact, the measured tip has `noise` mm per axis
                    q = torch.tensor(np.c_[g.uniform(-1, 1, k), g.uniform(.3, 1.2, k), g.uniform(-2.2, -1.0, k)], dtype=torch.float32); tip = fk(q, L) + torch.tensor(g.normal(0, noise / 1000, (k, 3)), dtype=torch.float32); a = fk(q, 0.); u = fk(q, 1.) - a; bel.append(float(((tip - a) * u).sum() / (u * u).sum()))
                S_ += evaluate(pre, SEEDS, [L] * 5, bel, "cartesian", test)["success"].tolist(); E_ += [abs(b - L) * 1000 for b in bel]
            res["touch"].append(dict(touches=k, noise_mm=noise, length_error_mm=np.mean(E_), success=ci(S_), worst=min(S_)))
    return res
if __name__ == "__main__":
    t0 = time.time()
    if sys.argv[1:] == ["calibration"]: (HERE / 'results' / 'pulsar_calibration.part.json').write_text(json.dumps(calibration(), default=float)); sys.exit()
    base = .30; arms = [.27, .33]; test = starts((100,), torch.Generator().manual_seed(999)); out = []; S = range(SEEDS); tick = lambda m: print(m, round(time.time() - t0, 1), flush=True)
    src = [demos(200, base, torch.Generator().manual_seed(s)) for s in S]; tgt = {(L, b, s): demos(b, L, torch.Generator().manual_seed(1000 + 100 * b + s + int(1e5 * L))) for L in arms for b in BUD for s in S}
    tick('demos')
    def log(name, rep, L, b, r): out.append(dict(policy=name, actions=rep, forearm=round(L / base, 2), demos=b, **{k: ci(v) for k, v in r.items()}))
    part = lambda r: HERE / "results" / f"pulsar_{r}.part.json"                     # python pulsar.py joint | cartesian, then python pulsar.py to merge
    for rep in sys.argv[1:] or ["joint", "cartesian"]:
        if len(sys.argv) == 1 and part(rep).exists(): out += json.loads(part(rep).read_text()); continue
        pick = lambda d: (d[0], d[1] if rep == "joint" else d[2]); pre = Ens(SEEDS, 16, 4, seed=7).fit([pick(d) for d in src], 5000, 2e-3)
        tick('pretrain ' + rep)
        for L in [.27, .30, .33]:
            log("reuse, model updated", rep, L, 0, evaluate(pre, SEEDS, [L] * 5, [L] * 5, rep, test))
            if L != base: log("reuse, model stale", rep, L, 0, evaluate(pre, SEEDS, [L] * 5, [base] * 5, rep, test))
        keys = [(L, b, s) for L in arms for b in BUD for s in S]; Ls = [k[0] for k in keys]; D = [pick(tgt[k]) for k in keys]
        ft = pre.pick([k[2] for k in keys]).fit(D, 1500, 5e-4, seed=1); sc = Ens(len(keys), 16, 4, seed=8).fit(D, 3000, 2e-3, seed=2)
        tick('adapt ' + rep)
        for nm, net in [("fine-tune", ft), ("scratch", sc)]:
            r = evaluate(net, len(keys), Ls, Ls, rep, test)
            for L in arms:
                for b in BUD: i = [k for k, x in enumerate(keys) if x[0] == L and x[1] == b]; log(nm, rep, L, b, {k: v[i] for k, v in r.items()})
    if len(sys.argv) > 1: part(sys.argv[1]).write_text(json.dumps(out)); sys.exit()
    cal = json.loads(part("calibration").read_text()) if part("calibration").exists() else calibration(); fig, ax = plt.subplots(1, 2, figsize=(8.6, 3.5), sharey=True)
    for nm, c in [("fine-tune", TEAL), ("scratch", ORANGE)]:
        for L, ls in [(.9, "-"), (1.1, "--")]:
            r = ([x for x in out if x["policy"] == "reuse, model updated" and x["forearm"] == L and x["actions"] == "cartesian"] if nm == "fine-tune" else []) + [x for x in out if x["policy"] == nm and x["forearm"] == L and x["actions"] == "cartesian"]; ax[0].errorbar([x["demos"] for x in r], [100 * x["success"][0] for x in r], [100 * x["success"][1] for x in r], fmt="o" + ls, color=c, capsize=2, label=f"{'Pretrained' if nm == 'fine-tune' else 'From scratch'}, forearm {L:.0%}")
    ax[0].plot([0], [0], "x", color=GREY, ms=9, mew=2, label="Pretrained, old arm model"); ax[0].set_xlabel("Demonstrations on the new arm"); ax[0].set_title("Success on 100 unseen starts (%)"); ax[0].legend(fontsize=9)
    e = cal["error"]; ax[1].errorbar([x["error_mm"] for x in e], [100 * x["success"][0] for x in e], [100 * x["success"][1] for x in e], fmt="o-", color=PURPLE, capsize=2); ax[1].axvline(12, color=GREY, ls=":", lw=1); ax[1].set_xlabel("Error in the forearm length the controller uses (mm)"); ax[1].set_title("Zero demonstrations, imperfect calibration"); save(fig, "pulsar")
    for r in out: print(r["policy"].ljust(22), r["actions"][:5], r["forearm"], r["demos"], *[f"{k} {100 * r[k][0]:.0f}±{100 * r[k][1]:.0f}" for k in ["success", "reach", "grasp", "place"]])
    dump("pulsar", dict(results=out, calibration=cal, seconds=time.time() - t0, source_demos=200, seeds=SEEDS, test_positions=100, grasp_tolerance_m=.012))
