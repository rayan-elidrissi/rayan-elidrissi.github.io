"""Activation offloading under a device-memory budget, measured on a real GPU.
Talks to the CUDA driver API through ctypes, so the schedule has no framework allocator or autograd in the way."""
import ctypes as C, time, itertools, random
from common import *
cu = C.WinDLL("nvcuda.dll") if sys.platform == "win32" else C.CDLL("libcuda.so.1"); V = C.c_void_p; U64 = C.c_uint64
def ck(r, w=""):
    if r: raise RuntimeError(f"CUDA error {r} {w}")
ck(cu.cuInit(0)); dev = C.c_int(); ck(cu.cuDeviceGet(C.byref(dev), 0)); nm = C.create_string_buffer(99); cu.cuDeviceGetName(nm, 99, dev); ctx = V(); ck(cu.cuCtxCreate_v2(C.byref(ctx), 4, dev))
PTX = b""".version 7.0
.target sm_70
.address_size 64
.visible .entry work(.param .u64 p, .param .u32 iters){
 .reg .u32 %r<9>; .reg .u64 %d<5>; .reg .f32 %f<3>; .reg .pred %p<2>;
 ld.param.u64 %d1,[p]; cvta.to.global.u64 %d1,%d1; ld.param.u32 %r1,[iters];
 mov.u32 %r2,%tid.x; mov.u32 %r3,%ntid.x; mov.u32 %r4,%ctaid.x; mad.lo.u32 %r5,%r4,%r3,%r2;
 mul.wide.u32 %d2,%r5,4; add.u64 %d3,%d1,%d2; ld.global.f32 %f1,[%d3]; mov.u32 %r6,0;
L: fma.rn.f32 %f1,%f1,0f3F7FFFFF,0f3F000000; add.u32 %r6,%r6,1; setp.lt.u32 %p1,%r6,%r1; @%p1 bra L;
 st.global.f32 [%d3],%f1; ret; }
"""
mod = V(); ck(cu.cuModuleLoadData(C.byref(mod), PTX), "ptx"); fn = V(); ck(cu.cuModuleGetFunction(C.byref(fn), mod, b"work"))
def alloc(n): p = U64(); ck(cu.cuMemAlloc_v2(C.byref(p), C.c_size_t(n)), "alloc"); return p
def pinned(n): p = V(); ck(cu.cuMemAllocHost_v2(C.byref(p), C.c_size_t(n)), "pin"); return p
def stream(): s = V(); ck(cu.cuStreamCreate(C.byref(s), 0)); return s
def event(): e = V(); ck(cu.cuEventCreate(C.byref(e), 0)); return e
COMP, OUT, IN = stream(), stream(), stream(); sync = lambda: ck(cu.cuCtxSynchronize())
N_WORK = 4 << 20; scratch = alloc(N_WORK * 4); ck(cu.cuMemsetD32_v2(scratch, 0, C.c_size_t(N_WORK)))
def kernel(ptr, iters, elems=N_WORK, s=COMP):
    a, b = U64(ptr.value), C.c_uint32(iters); args = (V * 2)(C.cast(C.byref(a), V), C.cast(C.byref(b), V))
    ck(cu.cuLaunchKernel(fn, elems // 256, 1, 1, 256, 1, 1, 0, s, args, None), "launch")
h2d = lambda d, h, n, s=IN: ck(cu.cuMemcpyHtoDAsync_v2(d, h, C.c_size_t(n), s)); d2h = lambda h, d, n, s=OUT: ck(cu.cuMemcpyDtoHAsync_v2(h, d, C.c_size_t(n), s))
def wall(f, k=9):
    r = []
    for _ in range(k): sync(); t = time.perf_counter(); f(); sync(); r.append(time.perf_counter() - t)
    return float(np.median(r[1:]))
MB = 1 << 20
PYR = [96, 96, 64, 64, 48, 48, 32, 32, 24, 24, 16, 16, 12, 12, 8, 8]
SIZES = {"pyramid": PYR, "uniform": [40] * 16, "pyramid, fast kernels": PYR}     # activation MB per layer
_w = [2.5, 3, 2.5, 3, 2.5, 3, 2, 2.5, 2, 2.5, 1.5, 2, 1.5, 2, 1.5, 1.5]
WORK = {"pyramid": _w, "uniform": [2] * 16, "pyramid, fast kernels": [x / 2 for x in _w]}                       # target forward ms, backward takes twice as long
buf = alloc(96 * MB); hb = pinned(96 * MB); bw = {}
for m in [1, 4, 16, 64, 96]: bw[m] = dict(h2d=m * MB / wall(lambda: h2d(buf, hb, m * MB)) / 1e9, d2h=m * MB / wall(lambda: d2h(hb, buf, m * MB)) / 1e9)
for _ in range(60): kernel(scratch, 20000)                                                                      # bring clocks up before calibration
sync(); base = wall(lambda: kernel(scratch, 20000)); ITER_MS = 20000 / (base * 1e3)
dv = [alloc(96 * MB) for _ in range(16)]; hv = [pinned(96 * MB) for _ in range(16)]; done, od, idn = [event() for _ in range(32)], [event() for _ in range(16)], [event() for _ in range(16)]
rec, wait = lambda e, s: ck(cu.cuEventRecord(e, s)), lambda s, e: ck(cu.cuStreamWaitEvent(s, e, 0))
def plan(sz, S, B, prefetch=True):
    """Dependencies that keep accounted live bytes under B. Forward step k waits for eviction outw[k]; reload i waits for step after[i].
    Backward step b consumes activation 2n-1-b. Returns None when no order fits."""
    n = len(sz); outw = {}; q = sorted(S); live = 0; nf = 0
    for k in range(n):
        live += sz[k]
        while live > B:
            if nf < len(q) and q[nf] < k: live -= sz[q[nf]]; outw[k] = q[nf]; nf += 1
            else: return None
    ks = [0] * (n + 1)                                                                                            # ks[c]: resident bytes with index below c
    for i in range(n): ks[i + 1] = ks[i] + (0 if i in S else sz[i])
    if ks[n] > B: return None
    after = {}; c = n; back = list(reversed(q))                                                                   # c: activations below c are still needed
    for pos, i in enumerate(back):
        need = lambda c: ks[c] + sum(sz[t] for t in back[:pos + 1] if t < c)
        if prefetch:
            while c > i and need(c) > B: c -= 1
        else: c = i + 1
        if c <= i or need(c) > B: return None
        after[i] = 2 * n - 1 - c
    return outw, after
def simulate(sz, wk, S, P, up, down, lat=.02):
    """Three queues (compute, copy out, copy in) with the same dependencies. Milliseconds."""
    n = len(sz); outw, after = P; end = {}; t = 0; to = 0; od_ = {}
    for k in range(n):
        if k in outw: t = max(t, od_[outw[k]])
        t += wk[k]; end[k] = t
        if k in S: to = max(to, t) + sz[k] * MB / down / 1e6 + lat; od_[k] = to
    ti = 0; id_ = {}; q = sorted(S, reverse=True); qi = 0
    for b in range(n, 2 * n):
        i = 2 * n - 1 - b
        while qi < len(q) and after[q[qi]] < b: j = q[qi]; ti = max(ti, end[after[j]], od_[j]) + sz[j] * MB / up / 1e6 + lat; id_[j] = ti; qi += 1
        if i in S: t = max(t, id_[i])
        t += 2 * wk[i]; end[b] = t
    return t
T00 = time.time()
def execute(sz, wk, S, P, check=False):
    n = len(sz); outw, after = P; it = [max(1, int(w * ITER_MS)) for w in wk]; q = sorted(S, reverse=True)
    if check:
        for i in range(n): ck(cu.cuMemsetD32_v2(dv[i], C.c_uint32(0x40000000 + i), C.c_size_t(sz[i] * MB // 4)))
    sync(); t0 = time.perf_counter(); nxt = 0
    for k in range(n):
        if k in outw: wait(COMP, od[outw[k]])
        kernel(scratch, it[k]); rec(done[k], COMP)
        if k in S: wait(OUT, done[k]); d2h(hv[k], dv[k], sz[k] * MB); (ck(cu.cuMemsetD32Async(dv[k], 0, C.c_size_t(sz[k] * MB // 4), OUT)) if check else 0); rec(od[k], OUT)
    for b in range(n, 2 * n):
        i = 2 * n - 1 - b
        while nxt < len(q) and after[q[nxt]] < b: j = q[nxt]; wait(IN, done[after[j]]); wait(IN, od[j]); h2d(dv[j], hv[j], sz[j] * MB); rec(idn[j], IN); nxt += 1
        if i in S: wait(COMP, idn[i])
        kernel(scratch, 2 * it[i]); rec(done[b], COMP)
    sync(); el = (time.perf_counter() - t0) * 1e3
    if check:
        for i in range(n):
            v = C.c_uint32()
            for off in (0, sz[i] * MB // 2, sz[i] * MB - 4): ck(cu.cuMemcpyDtoH_v2(C.byref(v), U64(dv[i].value + off), C.c_size_t(4))); assert v.value == 0x40000000 + i, (i, hex(v.value))
    return el
UP, DOWN = bw[64]["h2d"], bw[64]["d2h"]                                                                            # GB/s, measured above
def sim(sz, wk, S, P): return simulate(sz, wk, S, P, UP, DOWN)
def grow(sz, B, order, prefetch=True):
    S = set()
    for i in order:
        P = plan(sz, S, B, prefetch)
        if P: return S, P
        S.add(i)
    P = plan(sz, S, B, prefetch); return (S, P) if P else None
def policies(sz, wk, B):
    n = len(sz); r = {}; t = time.perf_counter
    a = t(); r["On demand"] = grow(sz, B, range(n), False), t() - a
    a = t(); r["Largest first"] = grow(sz, B, sorted(range(n), key=lambda i: (-sz[i], i))), t() - a
    a = t(); r["Longest gap first"] = grow(sz, B, range(n)), t() - a
    a = t(); best = None
    for seed in range(2):                                                                                        # local search in the timing model
        g = random.Random(seed); cur = grow(sz, B, sorted(range(n), key=lambda i: g.random()) if seed else range(n))
        if not cur: continue
        c = sim(sz, wk, *cur); imp = True
        while imp:
            imp = False
            for i in range(n):
                for j in [None] + list(range(n)):
                    S = set(cur[0]) ^ {i} ^ ({j} if j is not None and j != i else set()); P = plan(sz, S, B)
                    if P and (v := sim(sz, wk, S, P)) < c - 1e-6: cur, c, imp = (S, P), v, True
        if best is None or c < best[1]: best = cur, c
    r["Search in model"] = (best[0] if best else None), t() - a
    return r
def optimum(sz, wk, B):
    b = None
    for m in range(1 << len(sz)):
        S = {i for i in range(len(sz)) if m >> i & 1}
        if sum(sz[i] for i in range(len(sz)) if i not in S) > B: continue
        P = plan(sz, S, B)
        if P and (b is None or (v := sim(sz, wk, S, P)) < b): b = sim(sz, wk, S, P)
    return b
def speed(w, k=12): return float(np.median([execute(SIZES[w], WORK[w], set(), ({}, {})) for _ in range(k)])) / (3 * sum(WORK[w]))
for _ in range(20): speed("pyramid", 1)                                                                           # reach steady clocks, then express kernel times at those clocks
SC = {w: speed(w) for w in SIZES}; scaled = lambda w, c=None: [x * (c or SC[w]) for x in WORK[w]]
rows = []; jobs = []; REP = 9
for w in SIZES:
    sz, wk = SIZES[w], WORK[w]; tot = sum(sz); jobs.append((w, 1.0, "Everything resident", set(), ({}, {}), 0))
    for f in [.8, .6, .4]:
        for p, (sol, dt) in policies(sz, scaled(w), f * tot).items():
            if sol: jobs.append((w, f, p, sol[0], sol[1], dt))
print('planned', round(time.time() - T00, 1), flush=True)
for j in jobs: execute(SIZES[j[0]], WORK[j[0]], j[3], j[4], check=True)
for _ in range(5):                                                                                                 # calibrate on the resident run, at the clocks the benchmark sees
    m = np.median([execute(SIZES["pyramid"], WORK["pyramid"], set(), ({}, {})) for _ in range(8)]); ITER_MS *= 3 * sum(WORK["pyramid"]) / m
# Laptop clocks wander by 15% between power states, so every run is normalised by resident runs measured just before and just after it.
resident = lambda w: execute(SIZES[w], WORK[w], set(), ({}, {})); ratio = {i: [] for i in range(len(jobs))}; RT = {w: [] for w in SIZES}; T = {i: [] for i in range(len(jobs))}
for w in SIZES:
    order = [i for i, j in enumerate(jobs) if j[0] == w] * REP; random.Random(0).shuffle(order); r0 = resident(w)
    for i in order: j = jobs[i]; v = execute(SIZES[w], WORK[w], j[3], j[4]); r1 = resident(w); RT[w].append(r1); T[i].append(v); ratio[i].append(2 * v / (r0 + r1)); r0 = r1
for i, j in enumerate(jobs):
    g = np.random.default_rng(0); q = np.array(ratio[i]); boot = np.median(g.choice(q, (4000, len(q))), 1); res = float(np.median(RT[j[0]])); wk = scaled(j[0], res / (3 * sum(WORK[j[0]]))); pred = sim(SIZES[j[0]], wk, j[3], j[4]) / res
    rows.append(dict(workload=j[0], budget=j[1], policy=j[2], ms=float(np.median(T[i])), overhead=float(np.median(q)) - 1, ci95=[float(np.quantile(boot, .025)) - 1, float(np.quantile(boot, .975)) - 1], model_overhead=pred - 1, model_ms=pred * res, resident_ms=res, moved_mb=sum(SIZES[j[0]][k] for k in j[3]), decision_ms=j[5] * 1e3))
t0 = time.perf_counter(); opt = {}
for f in [.6, .4]: opt[str(f)] = dict(optimum_ms=optimum(PYR, scaled("pyramid, fast kernels"), f * sum(PYR)), search_ms=sim(PYR, scaled("pyramid, fast kernels"), *next(j[3:5] for j in jobs if j[:3] == ("pyramid, fast kernels", f, "Search in model"))))
fig, ax = plt.subplots(1, 3, figsize=(9.6, 3.5), sharey=True)
for a, w in zip(ax, SIZES):
    for p, c in zip(["On demand", "Largest first", "Longest gap first", "Search in model"], [GREY, ORANGE, PURPLE, TEAL]):
        r = [x for x in rows if x["workload"] == w and x["policy"] == p]; a.errorbar([100 * x["budget"] for x in r], [100 * x["overhead"] for x in r], [[100 * (x["overhead"] - x["ci95"][0]) for x in r], [100 * (x["ci95"][1] - x["overhead"]) for x in r]], fmt="o-", color=c, label=p, capsize=2)
    a.set_title(w.capitalize()); a.set_xlabel("Budget (% of activations)"); a.invert_xaxis()
ax[0].set_ylabel("Added step time (%)"); ax[0].legend(fontsize=10); save(fig, "memory")
err = [abs(r["model_overhead"] - r["overhead"]) for r in rows]
dump("memory", dict(gpu=nm.value.decode(), bandwidth_gbs=bw, sizes_mb=SIZES, forward_ms=WORK, rows=rows, model_abs_error_median=np.median(err), model_abs_error_max=max(err), exhaustive=opt, exhaustive_seconds=time.perf_counter() - t0, repeats=REP))
