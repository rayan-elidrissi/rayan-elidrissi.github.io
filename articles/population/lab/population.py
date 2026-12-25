"""Local-level model with negative-binomial counts on the 2024 Chicago weekly series, and a missing-visit simulation."""
from scipy.special import gammaln
from common import *
W = json.load(open(HERE / "data/chicago_2024_weekly.json")); wk = np.array([int(r["week"]) for r in W]); y = np.array([int(r["total"]) for r in W]); e = np.array([int(r["records"]) for r in W])
def nb(y, mu, k): return gammaln(y + k) - gammaln(k) - gammaln(y + 1) + k * np.log(k / (k + mu)) + y * np.log(mu / (k + mu))
def sample(y, e, obs, seed, steps=24000, burn=8000, thin=10):
    """Metropolis on log density z_t (random walk), log step size and log weekly dispersion. obs is chains x weeks."""
    g = np.random.default_rng(seed); C, T = obs.shape; R = np.arange(C)
    z = np.log(np.maximum(y, 1) / e) + g.normal(0, .5, (C, T)); ls, lk = np.log(.4) + g.normal(0, .5, C), np.log(8.) + g.normal(0, .5, C); out = []
    pr = lambda ls, lk: -.5 * ((ls - np.log(.4)) / .7)**2 - .5 * ((lk - np.log(8)) / 1.)**2
    ll = lambda z, lk: np.where(obs, nb(y, e * np.exp(z), np.exp(lk)[:, None]), 0)
    for i in range(steps):
        for par in (0, 1):                                   # checkerboard update of the latent states
            s2 = np.exp(2 * ls)[:, None]; idx = np.arange(par, T, 2); zn = z.copy(); zn[:, idx] += g.normal(0, .35, (C, len(idx)))
            def loc(v, w):                                   # terms touching week t when only week t moves
                p = np.zeros((C, T)); p[:, 1:] -= .5 * (v[:, 1:] - w[:, :-1])**2 / s2; p[:, :-1] -= .5 * (w[:, 1:] - v[:, :-1])**2 / s2; p[:, 0] -= .5 * ((v[:, 0] - 2) / 2)**2; return p + ll(v, lk)
            ok = np.zeros((C, T), bool); ok[:, idx] = np.log(g.random((C, len(idx)))) < (loc(zn, z) - loc(z, z))[:, idx]; z = np.where(ok, zn, z)
        d2 = (np.diff(z)**2).sum(1); n = ls + g.normal(0, .3, C); f = lambda v: -(T - 1) * v - .5 * d2 / np.exp(2 * v) + pr(v, lk)
        ls = np.where(np.log(g.random(C)) < f(n) - f(ls), n, ls); n = lk + g.normal(0, .4, C)
        lk = np.where(np.log(g.random(C)) < ll(z, n).sum(1) + pr(ls, n) - ll(z, lk).sum(1) - pr(ls, lk), n, lk)
        if i >= burn and i % thin == 0: out.append(np.c_[z, ls, lk])
    return np.array(out).transpose(1, 0, 2)
def rhat(c): c = np.array(c); n = c.shape[1]; w = c.var(1, ddof=1).mean(0); b = c.mean(1).var(0, ddof=1); return np.sqrt((n - 1) / n + b / w)
def main():
    obs = np.ones((4 + len(y) - 2, len(y)), bool)            # four full chains, then one chain per held-out week
    for t in range(1, len(y) - 1): obs[3 + t, t] = False
    res = sample(y, e, obs, 0)
    ch = res[:4]; S = np.concatenate(ch); T = len(y); q = np.exp(np.quantile(S[:, :T], [.05, .5, .95], 0)); i, j = list(wk).index(30), list(wk).index(31); ratio = np.exp(S[:, j] - S[:, i]); g = np.random.default_rng(0); cover = []; loo = []
    for t, c in zip(range(1, T - 1), res[4:]):
        mu = e[t] * np.exp(c[:, t]); k = np.exp(c[:, -1]); s = g.negative_binomial(k, k / (k + mu)); lo, hi = np.quantile(s, [.05, .95]); cover.append(bool(lo <= y[t] <= hi)); loo.append(dict(week=int(wk[t]), lo=lo, median=np.median(s), hi=hi, observed=int(y[t])))
    miss = []                                                # simulated survey, truth is a constant density
    for p in [0, .1, .2, .3, .4, .5]:
        a, b, pw = [], [], []
        for _ in range(4000):
            mu = 11.5; k = 1.; x = g.negative_binomial(k, k / (k + mu), (2, 80)).astype(float); m = np.stack([np.zeros(80, bool), g.random(80) < p]); a.append(np.where(m, 0, x)[1].mean() / x[0].mean()); b.append(x[1][~m[1]].mean() / x[0].mean())
        miss.append(dict(missing=p, zero_filled=np.mean(a), completed_only=np.mean(b)))
    fig, ax = plt.subplots(1, 2, figsize=(8.6, 3.4)); ax[0].fill_between(wk, q[0], q[2], color=TEAL, alpha=.2); ax[0].plot(wk, q[1], color=TEAL, label="Latent density, 90% interval"); ax[0].plot(wk, y / e, "o", color=ORANGE, ms=4, label="Observed per record"); ax[0].legend(fontsize=9.5); ax[0].set_title("Mosquitoes per record, 2024"); ax[0].set_xlabel("Survey week")
    ax[1].plot([100 * m["missing"] for m in miss], [100 * (m["zero_filled"] - 1) for m in miss], "o-", color=ORANGE, label="Missing stored as zero"); ax[1].plot([100 * m["missing"] for m in miss], [100 * (m["completed_only"] - 1) for m in miss], "o-", color=TEAL, label="Completed visits only"); ax[1].legend(fontsize=9.5); ax[1].set_title("False change in a constant population (%)"); ax[1].set_xlabel("Visits missed in second week (%)"); save(fig, "population")
    dump("population", dict(raw_ratio=y[j] / y[i], per_record_ratio=(y[j] / e[j]) / (y[i] / e[i]), posterior_ratio=np.quantile(ratio, [.05, .5, .95]), p_increase=(ratio > 1).mean(), p_doubled=(ratio > 2).mean(), dispersion=np.quantile(np.exp(S[:, -1]), [.05, .5, .95]), step=np.quantile(np.exp(S[:, -2]), [.05, .5, .95]), max_rhat=rhat(ch).max(), loo_coverage=[sum(cover), len(cover)], loo=loo, missing=miss))
if __name__ == "__main__": main()
