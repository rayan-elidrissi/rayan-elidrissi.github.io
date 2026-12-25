"""The policy of pulsar.py, unchanged, on an arm whose elbow bends under gravity behind the encoder.
Quasi-static: the arm is in balance at every control step, without vibration or contact forces. A generic arm, not S1: no Pulsar geometry or data is used.
Usage: python pulsar_bend.py 0.27 and 0.33, then python pulsar_bend.py to merge."""
import time, torch
from scipy.optimize import least_squares
from pulsar import *
G, M_ARM, M_TOOL = 9.81, .8, .5                                                     # forearm and gripper mass, kg
def fkb(q, L, c, load=0.):
    """Tool position when the elbow has compliance c (rad per N m). The bend adds to the angle read by the encoder. load: mass held, kg."""
    a = q[..., 1] + q[..., 2]; e = a
    for _ in range(12): e = a - c * G * torch.cos(e) * L * (M_ARM / 2 + M_TOOL + load)
    r = L1 * torch.cos(q[..., 1]) + L * torch.cos(e); return torch.stack([r * torch.cos(q[..., 0]), r * torch.sin(q[..., 0]), H - TOOL + L1 * torch.sin(q[..., 1]) + L * torch.sin(e)], -1)
soft = lambda mm: mm / 1000 / (G * .30**2 * (M_ARM / 2 + M_TOOL))                    # compliance that lowers the tool by mm when a 30 cm forearm is horizontal
@torch.no_grad()
def trial(net, L, c, Lb, cb, test, tol=.012, load=.2):
    """L, c: the arm. Lb, cb: what the controller believes. One value per member."""
    v = lambda x: torch.tensor(np.asarray(x), dtype=torch.float32)[:, None]; L, c, Lb, cb = map(v, (L, c, Lb, cb)); M, n = len(L), len(test); obj = test.expand(M, n, 3).clone(); q = ik(HOME.expand(M, n, 3), L); hold = torch.zeros(M, n, dtype=bool); res = torch.zeros(M, n, dtype=torch.long); miss = torch.full((M, n, 3), float("nan"))
    for _ in range(T + 40):
        w = hold * load; x = fkb(q, Lb, cb, w); ob = torch.where(hold[..., None], x, obj); o = torch.cat([torch.sin(q), torch.cos(q), x * 4, ob * 4, (ob - x) * 10, hold[..., None] * 2. - 1], -1); a = net(o); grip = a[..., 3] > 0; tip = fkb(q, L, c, w); run = res == 0; d = tip - obj
        ok = (d[..., :2].norm(dim=-1) < tol) & ((tip[..., 2] - GRASP).abs() < tol); close = run & ~hold & grip; miss[close] = d[close]; res[close & ~ok] = 2; rel = run & hold & ~grip; good = ((tip[..., :2] - TRAY[:2]).norm(dim=-1) < .04) & (tip[..., 2] < .08); res[rel & good] = 1; res[rel & ~good] = 3; hold = (hold | (close & ok)) & ~rel
        nq = step(q, a[..., :3], "cartesian", Lb); q = torch.where((res == 0)[..., None], nq, q); obj = torch.where(hold[..., None], fkb(q, L, c, load), obj)
    m = miss.numpy() * 1000; return (res == 1).float().mean(1).numpy(), np.nanmedian(np.linalg.norm(m, axis=-1), 1), np.nanmedian(m[..., 2], 1)
def calibrate(L, c, k, noise, bend, g):
    """k resting poses. An external probe reads the tool with `noise` mm of error per axis. Least squares on the length, and on the bend if asked."""
    q = torch.tensor(np.c_[g.uniform(-1, 1, k), g.uniform(.3, 1.2, k), g.uniform(-2.2, -1.0, k)], dtype=torch.float64); p = fkb(q, L, c) + torch.tensor(g.normal(0, noise / 1000, (k, 3)))
    r = least_squares(lambda v: ((fkb(q, v[0], v[1] / 100 if bend else 0.) - p) * 1000).numpy().ravel(), [.30, 0.][:1 + bend], x_scale=.01).x; return r[0], r[1] / 100 if bend else 0.
part = lambda L: HERE / "results" / f"pulsar_bend_{L:.2f}.part.json"
if __name__ == "__main__" and len(sys.argv) == 1: rows = sum([json.loads(part(L).read_text()) for L in (.27, .33)], []); dump("pulsar_bend", dict(rows=rows, noise_mm=1, repeats=10, seeds=SEEDS, masses_kg=[M_ARM, M_TOOL, .2]))
elif __name__ == "__main__":
    torch.set_num_threads(4); t0 = time.time(); test = starts((100,), torch.Generator().manual_seed(999)); src = [demos(200, .30, torch.Generator().manual_seed(s)) for s in range(SEEDS)]; pre = Ens(SEEDS, 16, 4, seed=7).fit([(d[0], d[2]) for d in src], 5000, 2e-3); print("policy", round(time.time() - t0), flush=True)
    SAG = [0, 5, 10, 20, 30, 40]; ways = [("exact length", 0, 0), ("10 touches, length only", 10, 0), ("10 touches, length and bend", 10, 1)]; rows = []; L = float(sys.argv[1])
    for mm in SAG:
        c = soft(mm)
        for name, k, b in ways:
            g = np.random.default_rng([mm, k, int(L * 100)]); reps = 10 if k else 1; bel = [calibrate(L, c, k, 1., b, g) if k else (L, 0.) for _ in range(reps * SEEDS)]; net = pre.pick(list(range(SEEDS)) * reps)
            for tol in (.012, .006): s, m, z = trial(net, [L] * len(bel), [c] * len(bel), [x[0] for x in bel], [x[1] for x in bel], test, tol); rows.append(dict(forearm=L, gripper_mm=1000 * tol, sag_mm=mm, sag_here_mm=mm * (L / .30)**2, way=name, success=ci(s), worst=float(s.min()), miss_mm=float(np.median(m)), length_mm=float(np.median([1000 * x[0] for x in bel]))))
    for r in rows: print(r["forearm"], r["gripper_mm"], r["sag_mm"], r["way"].ljust(28), f"{100 * r['success'][0]:.1f} ± {100 * r['success'][1]:.1f}", f"worst {100 * r['worst']:.0f}", f"miss {r['miss_mm']:.1f} L {r['length_mm']:.0f}")
    part(L).write_text(json.dumps(rows)); print(round(time.time() - t0), "s")
