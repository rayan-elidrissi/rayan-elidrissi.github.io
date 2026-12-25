"""Port of the SIRIUS publish path. Contract check: Move/sources/sirius.move push_commit.
Client: Backend/src/application/usecases/CommitUseCase.ts (reads head at commit time, manifest = staged entries only).
race mode "merge" is the rule of sirius-fix.patch: refuse if the same file changed since staging, else commit on the current head."""
from itertools import permutations
import random
from common import *
class Fork(Exception): pass
class Repo:
    def __init__(s): s.commits = [dict(parent=None, files={"a": 0, "b": 0, "c": 0})]; s.head = 0
    def push(s, parent, files):
        if parent != s.head: raise Fork()              # E_FORK_DETECTED
        s.commits.append(dict(parent=parent, files=dict(files))); s.head = len(s.commits) - 1
class Client:
    """mode: shipped | inherit (merge into head at commit time) | pinned (base recorded at stage time)"""
    def __init__(s, repo, mode, path, value): s.r, s.mode, s.path, s.value, s.rejected = repo, mode, path, value, 0
    def stage(s): s.base = s.r.head; s.seen = dict(s.r.commits[s.base]["files"])
    def read_head(s): s.parent = s.base if s.mode == "pinned" else s.r.head
    def push(s):
        old = s.r.commits[s.parent]["files"]
        files = {s.path: s.value} if s.mode == "shipped" else {**old, s.path: s.value}
        s.overwrote_unseen = s.parent != s.base and old.get(s.path) != s.seen.get(s.path)
        try: s.r.push(s.parent, files)
        except Fork: s.rejected = 1
def orders():
    return sorted({p for p in permutations([0, 0, 0, 1, 1, 1])})
def enumerate_all(mode, paths):
    out = dict(total=0, clean=0, rejected=0, dropped_files=0, silent_overwrite=0)
    for o in orders():
        r = Repo(); c = [Client(r, mode, paths[0], 1), Client(r, mode, paths[1], 2)]; k = [0, 0]
        for i in o: [c[i].stage, c[i].read_head, c[i].push][k[i]](); k[i] += 1
        final = r.commits[r.head]["files"]; out["total"] += 1
        rej = c[0].rejected + c[1].rejected; drop = len(final) < 3
        over = any(x.overwrote_unseen and not x.rejected for x in c)
        out["rejected"] += rej > 0; out["dropped_files"] += drop; out["silent_overwrite"] += over
        out["clean"] += not (rej or drop or over)
    return out
def race(mode, review_s, clients=5, hours=8, gap=1800, publish_s=3, files=20, seed=0):
    """Poisson edits. Each edit: stage, review for review_s, read head, sign for publish_s, push."""
    rng = random.Random(seed); ev = []; head = 0; ver = [0] * files; log = [[0] * files]; res = dict(n=0, rej=0, silent=0, conflict=0)
    for c in range(clients):
        t = rng.expovariate(1 / gap)
        while t < hours * 3600:
            ev += [(t, "stage", len(ev), c)]; t += review_s + publish_s + rng.expovariate(1 / gap)
    q = sorted((t, 0, i) for i, (t, *_ ) in enumerate(ev)); st = {}
    import heapq; heapq.heapify(q)
    while q:
        t, phase, i = heapq.heappop(q)
        if phase == 0: st[i] = dict(base=head, f=min(int(rng.expovariate(.25)), files - 1)); heapq.heappush(q, (t + rng.expovariate(1 / review_s), 1, i))
        elif phase == 1 and mode == "merge" and log[head][st[i]["f"]] != log[st[i]["base"]][st[i]["f"]]: res["n"] += 1; res["rej"] += 1; res["conflict"] += 1
        elif phase == 1: st[i]["parent"] = st[i]["base"] if mode == "pinned" else head; heapq.heappush(q, (t + publish_s, 2, i))
        else:
            s = st[i]; res["n"] += 1
            if s["parent"] != head: res["rej"] += 1; continue
            res["silent"] += log[head][s["f"]] != log[s["base"]][s["f"]]
            v = list(log[head]); v[s["f"]] = i + 1; log.append(v); head = len(log) - 1
    return res
enum = {m: {"same file": enumerate_all(m, "aa"), "different files": enumerate_all(m, "ab")} for m in ["shipped", "inherit", "pinned"]}
xs = [30, 120, 300, 900, 1800, 3600]; sweep = {}
for m in ["inherit", "pinned", "merge"]:
    sweep[m] = []
    for x in xs:
        rs = [race(m, x, seed=s) for s in range(300)]; n = sum(r["n"] for r in rs)
        sweep[m].append(dict(review_s=x, commits=n, silent=sum(r["silent"] for r in rs) / n, rejected=sum(r["rej"] for r in rs) / n, conflict=sum(r["conflict"] for r in rs) / n))
fig, ax = plt.subplots(1, 2, figsize=(8.6, 3.3)); mins = [x / 60 for x in xs]
for m, c, label in [("inherit", ORANGE, "Head read at commit"), ("pinned", TEAL, "Whole version pinned"), ("merge", PURPLE, "Same file checked, then merged")]:
    ls = "--" if m == "merge" else "-"
    ax[0].plot(mins, [100 * r["silent"] for r in sweep[m]], "o" + ls, color=c, label=label); ax[1].plot(mins, [100 * r["rejected"] for r in sweep[m]], "o" + ls, color=c)
ax[0].set_title("Silent overwrites (% of commits)"); ax[1].set_title("Visible rejections (% of commits)"); ax[0].legend(loc="center right", bbox_to_anchor=(1, .33), fontsize=11)
for a in ax: a.set_xlabel("Mean review time before publishing (min)")
save(fig, "sirius"); dump("sirius", dict(interleavings=enum, race=sweep, race_setup="5 clients, 8 h, one edit per 30 min each, 20 files with skewed popularity, 3 s signing window, 300 seeds"))
