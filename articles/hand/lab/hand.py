"""Hand keypoints: what each optimisation does to error and latency, then what latency does to the pose a user sees. x86 CPU, not Snapdragon."""
import torch, time, copy, warnings, cv2
import torch.nn as nn, torch.nn.functional as F
from common import *
warnings.filterwarnings("ignore"); torch.set_num_threads(4); torch.manual_seed(0); S = 64
LEN = np.array([[.35, .28, .22], [.32, .22, .18], [.34, .24, .19], [.32, .22, .18], [.26, .18, .16]]); BASE = np.array([[.25, .15], [.18, .62], [.02, .66], [-.13, .62], [-.26, .54]]); ANG = np.radians([50, 97, 90, 84, 76])
def hand(p):
    """p [n, 9]: x, y, roll, scale, five finger curls. Returns 21 planar joints with depth, in palm lengths."""
    n = len(p); J = np.zeros((n, 21, 3))
    for f in range(5):
        pos = np.tile(BASE[f], (n, 1)); z = np.zeros(n); J[:, 1 + 4 * f, :2] = pos; c = p[:, 4 + f]
        for k in range(3): bend = c * (k + 1) * .55; l = LEN[f, k]; pos = pos + (l * np.cos(bend))[:, None] * np.array([np.cos(ANG[f]), np.sin(ANG[f])]); z = z + l * np.sin(bend); J[:, 2 + 4 * f + k, :2] = pos; J[:, 2 + 4 * f + k, 2] = z
    c, s = np.cos(p[:, 2]), np.sin(p[:, 2]); x, y = J[..., 0].copy(), J[..., 1].copy() - .5; J[..., 0] = (c[:, None] * x - s[:, None] * y) * p[:, 3:4] + p[:, 0:1]; J[..., 1] = (s[:, None] * x + c[:, None] * y) * p[:, 3:4] + p[:, 1:2]; J[..., 2] *= p[:, 3:4]; return J
def draw(J, g):
    im = np.zeros((len(J), 1, S, S), np.float32)
    for i, j in enumerate(J):
        q = ((j[:, :2] + 1.35) / 2.7 * S * 16).astype(int); a = np.zeros((S, S), np.uint8); cv2.fillConvexPoly(a, cv2.convexHull(q[[0, 1, 5, 9, 13, 17]]), 120, cv2.LINE_AA, 4)
        for f in np.argsort([j[4 + 4 * f, 2] for f in range(5)]):
            for k in range(3): b = 1 + 4 * f + k; cv2.line(a, tuple(map(int, q[b])), tuple(map(int, q[b + 1])), int(150 + 90 * min(1, j[b + 1, 2] * 1.6)), 4, cv2.LINE_AA, 4)
        im[i, 0] = a / 255.
    return torch.from_numpy(np.clip(im + g.normal(0, .06, im.shape), 0, 1).astype(np.float32))
def params(n, g): return np.c_[g.uniform(-.25, .25, (n, 2)), g.uniform(-.7, .7, n), g.uniform(.75, 1.05, n), g.uniform(0, 1.1, (n, 5))]
class Block(nn.Module):
    def __init__(s, i, o, st): super().__init__(); s.c = nn.Conv2d(i, o, 3, st, 1, bias=False); s.b = nn.BatchNorm2d(o); s.r = nn.ReLU()
    def forward(s, x): return s.r(s.b(s.c(x)))
class Net(nn.Module):
    def __init__(s): super().__init__(); s.f = nn.Sequential(Block(1, 32, 1), Block(32, 48, 2), Block(48, 64, 2), Block(64, 96, 1), Block(96, 128, 2), Block(128, 128, 1)); s.h = nn.Linear(128 * 64, 63); s.q, s.d = torch.ao.quantization.QuantStub(), torch.ao.quantization.DeQuantStub()
    def forward(s, x): return s.d(s.h(s.f(s.q(x)).flatten(1)))
err = lambda o, J: float(np.linalg.norm(o.reshape(-1, 21, 3) - J, axis=-1).mean())
if __name__ == "__main__":
    g = np.random.default_rng(0); t0 = time.time(); Jt = hand(params(9000, g)); X = draw(Jt, g); Y = torch.tensor(Jt.reshape(-1, 63), dtype=torch.float32); Jv = hand(params(500, g)); V = draw(Jv, g)
    W = HERE / "results" / "hand_net.pt"; net = Net(); torch.set_num_threads(8); E = 0 if W.exists() else 7; opt = torch.optim.AdamW(net.parameters(), 2e-3); sch = torch.optim.lr_scheduler.OneCycleLR(opt, 4e-3, total_steps=max(E, 1) * 71)
    for e in range(E):
        pm = torch.randperm(9000)
        for i in range(0, 9000, 128): j = pm[i:i + 128]; l = F.smooth_l1_loss(net(X[j]), Y[j], beta=.05); opt.zero_grad(); l.backward(); opt.step(); sch.step()
    if E: torch.save(net.state_dict(), W); print("trained", time.time() - t0, flush=True); sys.exit()       # python hand.py trains, a second call benchmarks on an idle machine
    net.load_state_dict(torch.load(W, weights_only=True)); net.eval(); torch.set_num_threads(4); Q = torch.ao.quantization
    fused = Q.fuse_modules(copy.deepcopy(net), [[f"f.{i}.c", f"f.{i}.b", f"f.{i}.r"] for i in range(6)]); iq = copy.deepcopy(fused); QE = next(e for e in ["x86", "fbgemm", "onednn", "qnnpack"] if e in torch.backends.quantized.supported_engines); torch.backends.quantized.engine = QE; iq.qconfig = Q.get_default_qconfig(QE); Q.prepare(iq, inplace=True); iq(X[:512]); Q.convert(iq, inplace=True); cl = copy.deepcopy(fused).to(memory_format=torch.channels_last)
    var = {"FP32": (net, V), "FP32 fused": (fused, V), "FP32 fused, channels last": (cl, V.to(memory_format=torch.channels_last)), "INT8 fused": (iq, V)}; lat = {k: [] for k in var}; res = {}; sz = lambda m: len(__import__("pickle").dumps({k: (v.int_repr().numpy() if getattr(v, "is_quantized", False) else v.numpy()) for k, v in m.state_dict().items() if torch.is_tensor(v)})) / 1e6
    with torch.inference_mode():
        for k, (m, x) in var.items(): [m(x[:1]) for _ in range(30)]
        for r in range(600):                                                       # interleaved so that every variant sees the same machine state
            for k, (m, x) in var.items(): a = x[r % 500:r % 500 + 1]; t = time.perf_counter(); m(a); lat[k].append((time.perf_counter() - t) * 1e3)
        for k, (m, x) in var.items(): o = m(x).numpy(); d = np.linalg.norm(o.reshape(-1, 21, 3) - Jv, axis=-1); q = np.quantile(lat[k], [.5, .95, .99]); res[k] = dict(p50=q[0], p95=q[1], p99=q[2], error=d.mean(), fingertip_error=d[:, 4::4].mean(), palm_error=d[:, [0, 1, 5, 9, 13, 17]].mean())
        # Part 2: replay a moving hand through a pipeline. Palm length 9 cm. Camera 120 fps.
        fps = 120; T = 1200; tt = np.arange(T * 4) / (fps * 4); ph = g.uniform(0, 6, 9); fr = np.array([.9, .7, .5, .2, 1.6, 1.8, 2.0, 1.9, 1.7]); am = np.array([.22, .22, .5, .08, .5, .5, .5, .5, .5]); mid = np.array([0, 0, 0, .9, .55, .55, .55, .55, .55]); traj = hand(mid + am * np.sin(2 * np.pi * fr * tt[:, None] + ph)); at = lambda t: traj[np.minimum((np.asarray(t) * fps * 4).astype(int), len(traj) - 1)]
        cap = np.arange(T) / fps; pred = fused(draw(at(cap), g)).numpy().reshape(-1, 21, 3); base = np.array(lat["FP32"]); pipe = []; CM = 9.
        for scale in [2, 5, 9, 12, 20]:                                            # stand-in for slower hardware: mean service time in ms with the measured shape
            sv = base[np.random.default_rng(1).integers(0, 600, T)]; sv = sv / sv.mean() * scale / 1e3
            for mode in ["queue every frame", "newest frame only", "newest + prediction"]:
                free = 0.; shown = []; i = 0
                while i < T:
                    st = max(free, cap[i])
                    if mode != "queue every frame": i = max(i, min(int(st * fps + 1e-9), T - 1))
                    free = max(free, cap[i]) + sv[i]; shown.append((free, i)); i += 1
                ts = np.array([a for a, _ in shown]); ix = np.array([b for _, b in shown]); dis = np.arange(.5, T / fps - .5, 1 / 60); k = np.searchsorted(ts, dis) - 1; ok = k >= 2; dis, k = dis[ok], k[ok]; p = pred[ix[k]]; age = dis - cap[ix[k]]
                if mode == "newest + prediction":
                    dtc = cap[ix[k]] - cap[ix[k - 2]]; vel = (pred[ix[k]] - pred[ix[k - 2]]) / dtc[:, None, None]; p = p + vel * np.minimum(age, .08)[:, None, None]
                d = np.linalg.norm(p - at(dis), axis=-1) * CM; pipe.append(dict(service_ms=scale, mode=mode, age_ms_p50=np.median(age) * 1e3, age_ms_p95=np.quantile(age, .95) * 1e3, error_cm=d.mean(), fingertip_cm=d[:, 4::4].mean(), processed=len(shown) / T))
        cap_err = float(np.linalg.norm(pred - at(cap), axis=-1).mean() * CM)
    fig, ax = plt.subplots(1, 2, figsize=(8.6, 3.5)); ks = list(res); ax[0].barh(ks[::-1], [res[k]["p99"] for k in ks[::-1]], color="#cfe3e5", label="p99"); ax[0].barh(ks[::-1], [res[k]["p50"] for k in ks[::-1]], color=TEAL, label="p50"); ax[0].set_title("Latency per frame (ms)"); ax[0].legend(); [ax[0].text(res[k]["p99"], len(ks) - 1 - i, f" {res[k]['error'] * CM:.2f} cm", va="center", fontsize=9.5) for i, k in enumerate(ks)]; ax[0].set_xlim(0, max(r["p99"] for r in res.values()) * 1.3)
    for m, c in zip(["queue every frame", "newest frame only", "newest + prediction"], [ORANGE, TEAL, PURPLE]): r = [x for x in pipe if x["mode"] == m]; ax[1].semilogy([x["service_ms"] for x in r], [x["error_cm"] for x in r], "o-", color=c, label=m.capitalize())
    ax[1].axhline(cap_err, color=GREY, ls="--", lw=1); ax[1].axvline(1000 / 120, color=GREY, ls=":", lw=1); ax[1].set_title("Error on screen (cm)"); ax[1].set_xlabel("Mean inference time (ms), 120 fps camera"); ax[1].legend(fontsize=9.5); save(fig, "hand")
    dump("hand", dict(cpu=platform.processor(), threads=4, int8_engine=QE, variants=res, error_at_capture_cm=cap_err, pipeline=pipe, seconds=time.time() - t0))
