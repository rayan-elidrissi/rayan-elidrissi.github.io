"""Real training steps under a memory budget: keep, offload or recompute the activations of each block.
A Transformer (next byte of Python source files) and a ResNet (upscaled handwritten digits), PyTorch, one laptop GPU.
Usage: python memory_train.py transformer | wide | resnet, alone on the machine, then python memory_train.py to merge."""
import gc, glob, math, os, random, time
import torch, torch.nn as nn, torch.nn.functional as F
from torch.utils.checkpoint import checkpoint
from common import *
MB = 1 << 20; ARENA = 700; dev = "cuda"
class Attn(nn.Module):
    def __init__(s, d, h): super().__init__(); s.n1, s.n2, s.q, s.o, s.a, s.b, s.h = nn.LayerNorm(d), nn.LayerNorm(d), nn.Linear(d, 3 * d), nn.Linear(d, d), nn.Linear(d, 4 * d), nn.Linear(4 * d, d), h
    def forward(s, x):
        B, T, D = x.shape; q, k, v = s.q(s.n1(x)).view(B, T, 3, s.h, D // s.h).permute(2, 0, 3, 1, 4)
        x = x + s.o(F.scaled_dot_product_attention(q, k, v, is_causal=True).transpose(1, 2).reshape(B, T, D)); return x + s.b(F.gelu(s.a(s.n2(x))))
class GPT(nn.Module):
    def __init__(s, d=512, L=12, h=8, T=512): super().__init__(); s.e, s.p, s.blocks, s.n, s.f = nn.Embedding(256, d), nn.Parameter(torch.zeros(T, d)), nn.ModuleList(Attn(d, h) for _ in range(L)), nn.LayerNorm(d), nn.Linear(d, 256)
    def stem(s, x): return s.e(x) + s.p
    def loss(s, x, y): return F.cross_entropy(s.f(s.n(x)).flatten(0, 1).float(), y.flatten())
class Res(nn.Module):
    def __init__(s, i, o, st):
        super().__init__(); g = lambda c: nn.GroupNorm(8, c); s.c1, s.n1, s.c2, s.n2 = nn.Conv2d(i, o, 3, st, 1, bias=False), g(o), nn.Conv2d(o, o, 3, 1, 1, bias=False), g(o); s.sk = nn.Conv2d(i, o, 1, st, bias=False) if st > 1 or i != o else nn.Identity()
    def forward(s, x): return F.relu(s.n2(s.c2(F.relu(s.n1(s.c1(x))))) + s.sk(x))
class ResNet(nn.Module):
    def __init__(s): super().__init__(); s.c = nn.Conv2d(1, 64, 5, 2, 2); w = [(64, 64, 1), (64, 64, 1), (64, 64, 1), (64, 128, 2), (128, 128, 1), (128, 128, 1), (128, 256, 2), (256, 256, 1), (256, 256, 1), (256, 512, 2), (512, 512, 1), (512, 512, 1)]; s.blocks = nn.ModuleList(Res(*a) for a in w); s.f = nn.Linear(512, 10)
    def stem(s, x): return s.c(x)
    def loss(s, x, y): return F.cross_entropy(s.f(x.mean((2, 3))).float(), y)
def data(kind):
    g = torch.Generator().manual_seed(0)
    if kind != "resnet":
        n = 10 if kind == "transformer" else 4; t = b"".join(open(f, "rb").read() for f in sorted(glob.glob(os.path.dirname(os.__file__) + "/*.py"))); t = torch.frombuffer(bytearray(t), dtype=torch.uint8).long(); print("corpus MB", len(t) / 1e6)
        def batch(): i = torch.randint(len(t) - 513, (n,), generator=g); x = torch.stack([t[a:a + 513] for a in i]).to(dev); return x[:, :-1], x[:, 1:]
    else:
        d = np.load(HERE / 'data' / 'digits.npz'); X, Y = torch.tensor(d['images'], dtype=torch.float32)[:, None] / 16, torch.tensor(d['target']).long()   # UCI handwritten digits, as shipped with scikit-learn
        def batch(): i = torch.randint(len(X), (12,), generator=g); return F.interpolate(X[i].to(dev), size=(160, 160), mode="bilinear"), Y[i].to(dev)
    return batch
class Offload:
    """Saves the tensors a block needs for its backward pass in pinned host memory. Copies run on their own streams.
    record_stream makes the allocator wait for a copy to finish before it reuses the memory."""
    def __init__(s, n): s.arena = torch.empty(ARENA * MB, dtype=torch.uint8, pin_memory=True); s.out, s.inn = torch.cuda.Stream(), torch.cuda.Stream(); s.n = n; s.reset()
    def reset(s): s.used = 0; s.host = [{} for _ in range(s.n)]; s.back = [None] * s.n
    def bytes(s, i): return sum(h.numel() for h, *_ in s.host[i].values())
    def hooks(s, i, keep, ghost=False):
        def pack(t):
            st = t.untyped_storage(); key = st.data_ptr()
            if not t.is_cuda or key in keep or st.nbytes() < MB: return t
            if key not in s.host[i]:
                n = st.nbytes(); h = s.arena[s.used:s.used + n]; s.used += (n + 4095) // 4096 * 4096; assert h.numel() == n, 'pinned arena full'
                src = torch.empty(0, dtype=torch.uint8, device=dev).set_(st); s.out.wait_stream(torch.cuda.current_stream())
                with torch.cuda.stream(s.out): h.copy_(src, non_blocking=True)
                src.record_stream(s.out); s.host[i][key] = (h, src)                    # src is dropped at the end of the block, so an address cannot be reused inside it
            if ghost: return t
            return (i, key, t.dtype, t.storage_offset(), t.size(), t.stride())
        def unpack(p):
            if torch.is_tensor(p): return p
            i, key, dt, off, sz, sd = p; s.fetch(i); b, e = s.back[i]; torch.cuda.current_stream().wait_event(e); b[key].record_stream(torch.cuda.current_stream())
            return torch.empty(0, dtype=dt, device=dev).set_(b[key].untyped_storage(), off, sz, sd)
        return torch.autograd.graph.saved_tensors_hooks(pack, unpack)
    def seal(s, i): s.host[i] = {k: (h, None) for k, (h, _) in s.host[i].items()}
    def fetch(s, i):
        if s.back[i] is None and s.host[i]:
            b = {k: torch.empty(h.numel(), dtype=torch.uint8, device=dev) for k, (h, _) in s.host[i].items()}; s.inn.wait_stream(torch.cuda.current_stream()); s.inn.wait_stream(s.out)
            with torch.cuda.stream(s.inn):
                for k, (h, _) in s.host[i].items(): b[k].copy_(h, non_blocking=True); b[k].record_stream(s.inn)
                s.back[i] = b, s.inn.record_event()
    def drop(s, i): s.back[i] = None; s.host[i] = {}
class Trainer:
    """plan: one letter per block. K keep, O offload with prefetch, D offload with PyTorch's save_on_cpu (fetched on demand), R recompute.
    C makes the copies of O and then ignores them, which isolates what the copies cost the computation next to them.
    ahead: how many blocks early an offloaded block starts its trip back."""
    ahead = 1; marks = None
    def __init__(s, kind): torch.manual_seed(0); s.m = dict(transformer=GPT, wide=lambda: GPT(1536, 5, 16), resnet=ResNet)[kind]().to(dev); s.opt = torch.optim.AdamW(s.m.parameters(), 3e-4, fused=True); s.batch = data(kind); s.n = len(s.m.blocks); s.off = Offload(s.n); s.amp = lambda: torch.autocast(dev, torch.bfloat16)
    def grads(s, x, y, plan):
        s.off.reset(); off = s.off; keep = {p.untyped_storage().data_ptr() for p in s.m.parameters()}
        with s.amp():
            h = s.m.stem(x)
            for i, (b, c) in enumerate(zip(s.m.blocks, plan)):
                if c == "K": h = b(h)
                elif c == "R": h = checkpoint(b, h, use_reentrant=False)
                elif c == "D":
                    with torch.autograd.graph.save_on_cpu(pin_memory=True): h = b(h)
                else:
                    with off.hooks(i, keep, c == "C"): h = b(h)
                    off.seal(i)
                h.register_hook(lambda g, i=i: ([off.fetch(j) for j in range(i - 1, max(-1, i - 1 - s.ahead), -1) if plan[j] in "OC"], s.mark("b", i), None)[-1]); s.mark("f", i)   # runs when block i starts its backward pass
            loss = s.m.loss(h, y)
        loss.backward(); return loss
    def mark(s, k, i):
        if s.marks is not None: e = torch.cuda.Event(enable_timing=True); e.record(); s.marks[k, i] = e
    def profile(s, reps=9):
        """Milliseconds of each block, forward and backward, timed inside ordinary resident steps."""
        F_, B_ = [], []
        for _ in range(reps):
            s.marks = {}; s.step("K" * s.n); torch.cuda.synchronize(); m, s.marks = s.marks, None; f = [m["f", i].elapsed_time(m["f", i + 1]) for i in range(s.n - 1)]; b = [m["b", i + 1].elapsed_time(m["b", i]) for i in range(s.n - 1)]; F_.append(f[:1] + f); B_.append(b + b[-1:])
        return np.median(F_, 0).tolist(), np.median(B_, 0).tolist()
    def step(s, plan): s.opt.zero_grad(set_to_none=False); l = s.grads(*s.batch(), plan); s.opt.step(); return l
    def time(s, plan, k=1):
        torch.cuda.synchronize(); t = time.perf_counter()
        for _ in range(k): s.step(plan)
        torch.cuda.synchronize(); return (time.perf_counter() - t) * 1e3 / k
    def peak(s, plan):
        s.step(plan); torch.cuda.synchronize(); s.off.reset(); gc.collect(); torch.cuda.reset_peak_memory_stats(); base = torch.cuda.memory_allocated(); s.step(plan); torch.cuda.synchronize(); return (torch.cuda.max_memory_allocated() - base) / MB
def predict(plan, ahead, size, f, b, bw):
    """Three queues: compute, copy out, copy in. Added milliseconds per step."""
    n = len(plan); t = to = ti = 0; out, inn = {}, {}
    for i in range(n):
        t += f[i]
        if plan[i] == "O": to = max(to, t) + size[i] * MB / bw / 1e6; out[i] = to
        if plan[i] == "D": t += size[i] * MB / bw / 1e6
    for i in range(n - 1, -1, -1):
        for j in range(i - 1, max(-1, i - 1 - ahead), -1):
            if plan[j] == "O" and j not in inn: ti = max(ti, t, to) + size[j] * MB / bw / 1e6; inn[j] = ti
        if plan[i] == "O": t = max(t, inn.get(i, t))
        t += b[i] + (f[i] if plan[i] == "R" else 0) + (size[i] * MB / bw / 1e6 if plan[i] == "D" else 0)
    return t - sum(f) - sum(b)
def plans(n):
    P = [("PyTorch save_on_cpu", "D" * o, 1) for o in range(1, 7)] + [("Offload, prefetched", "O" * o, a) for o in range(1, 7) for a in (2, 8)] + [("Recompute", "R" * r, 1) for r in range(1, n)]
    P += [("Offload and recompute", "O" * o + "R" * r, 8) for o in (1, 2, 3) for r in range(1, n - o)] + [("Copies only", "C" * o, 8) for o in range(1, 5)]
    return [(k, p + "K" * (n - len(p)), a) for k, p, a in P if len(p) < n]
def run(kind, reps=5):
    torch.backends.cudnn.benchmark = True; T = Trainer(kind); n = T.n; keep = "K" * n; losses = [T.step(keep) for _ in range(30)]; losses = [float(l.detach()) for l in losses]
    x, y = T.batch(); amp = T.amp; T.amp = lambda: torch.autocast(dev, enabled=False); G = {}                 # gradients in full precision, same batch and weights
    for c in "KDOR": T.opt.zero_grad(set_to_none=False); T.grads(x, y, c + keep[1:]); torch.cuda.synchronize(); G[c] = torch.cat([q.grad.flatten() for q in T.m.parameters()]).clone()
    same = {c: float((G[c] - G["K"]).norm() / G["K"].norm()) for c in "DOR"}; del G; T.amp = amp; size = []
    for i in range(n): T.grads(x, y, "K" * i + "O" + "K" * (n - i - 1)); size.append(T.off.used / MB); T.off.reset()
    a = torch.empty(256 * MB, dtype=torch.uint8, device=dev); bw = []
    for _ in range(9): torch.cuda.synchronize(); t = time.perf_counter(); a.copy_(T.off.arena[:256 * MB], non_blocking=True); torch.cuda.synchronize(); bw.append(256 * MB / (time.perf_counter() - t) / 1e9)
    del a; bw = float(np.median(bw)); full = T.peak(keep); f, b = T.profile(); assert max(f) < 4 * min(f) or kind == "resnet", "the model spilled out of GPU memory"; print(kind, "gradient difference", same, "MB", np.round(size), "forward ms", np.round(f, 2), "backward ms", np.round(b, 2), "GB/s", round(bw, 1), "peak", round(full), flush=True)
    rows = []
    for k, p, ah in plans(n):
        if sum(s_ for s_, c in zip(size, p) if c in "ODC") > (580 if "D" in p else ARENA - 40): continue
        T.ahead = ah; rows.append(dict(family=k, plan=p, ahead=ah, peak_mb=T.peak(p), predicted_ms=predict(p, ah, size, f, b, bw), overhead=[]))
    R = []; T.time(keep, 5)
    for rep in range(reps):                                                                                   # every plan is timed between two resident runs, in shuffled order
        o = list(range(len(rows))); random.Random(rep).shuffle(o); r0 = T.time(keep, 3)
        for i in o: T.ahead = rows[i]["ahead"]; T.time(rows[i]["plan"]); v = T.time(rows[i]["plan"], 3); T.time(keep); r1 = T.time(keep, 3); R.append(r1); rows[i]["overhead"].append(2 * v / (r0 + r1) - 1); r0 = r1
    f2, b2 = T.profile(); out = dict(workload=kind, torch=torch.__version__, gpu=torch.cuda.get_device_name(), blocks=n, parameters=sum(p.numel() for p in T.m.parameters()), loss_first_last=[losses[0], float(np.mean(losses[-5:]))], gradient_difference_fp32=same, activation_mb=size, forward_ms=f, backward_ms=b, forward_ms_after=f2, backward_ms_after=b2, bandwidth_gbs=bw, resident_peak_mb=full, resident_ms=float(np.median(R)), rows=rows)
    (HERE / "results" / f"memory_train_{kind}.part.json").write_text(json.dumps(out)); return out
def summary(d):
    res = []
    for B in (.75, .6, .45, .35):
        ok = [r for r in d["rows"] if r["family"] != "Copies only" and r["peak_mb"] <= B * d["resident_peak_mb"]]; late = lambda r: float(np.median(r["overhead"][1:])); best = {}
        for r in ok:
            if r["family"] not in best or np.median(r["overhead"]) < np.median(best[r["family"]]["overhead"]): best[r["family"]] = r
        e = dict(budget=B, best={k: dict(plan=r["plan"], ahead=r["ahead"], overhead=float(np.median(r["overhead"])), low=min(r["overhead"]), high=max(r["overhead"]), peak_mb=r["peak_mb"]) for k, r in best.items()})
        if ok: m = sorted(ok, key=lambda r: r["predicted_ms"]); e.update(plans_that_fit=len(ok), model_pick=dict(plan=m[0]["plan"], ahead=m[0]["ahead"], overhead=late(m[0])), model_then_trial=(lambda r: dict(plan=r["plan"], ahead=r["ahead"], overhead=late(r)))(min(m[:5], key=lambda r: r["overhead"][0])), best_measured=min(late(r) for r in ok))
        res.append(e)
    return res
if __name__ == "__main__" and len(sys.argv) == 1:
    D = {k: json.loads((HERE / "results" / f"memory_train_{k}.part.json").read_text()) for k in ("transformer", "wide", "resnet")}; dump("memory_train", {k: dict(**d, budgets=summary(d)) for k, d in D.items()})
elif __name__ == "__main__": t0 = time.time(); d = run(sys.argv[1]); print(d["loss_first_last"], round(d["resident_ms"], 1), "ms,", len(d["rows"]), "plans,", round(time.time() - t0), "s"); [print(json.dumps(e)) for e in summary(d)]
