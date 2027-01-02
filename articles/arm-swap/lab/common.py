"""Shared plotting style and result writer. Every article number comes from results/*.json."""
import json, os, platform, sys
from pathlib import Path
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
HERE = Path(__file__).resolve().parent
FIG = HERE.parent / "assets" / "lab"
TEAL, PURPLE, ORANGE, BLUE, GREY = "#0e7c86", "#7355b9", "#b03c00", "#2c3484", "#8c8c8c"
COLORS = [TEAL, ORANGE, PURPLE, BLUE, GREY]
plt.rcParams.update({"font.family": "serif", "font.serif": ["Times New Roman", "Times", "DejaVu Serif"],
    "font.size": 12, "axes.spines.top": False, "axes.spines.right": False, "axes.edgecolor": "#888",
    "axes.grid": True, "grid.color": "#e4e4e4", "axes.axisbelow": True, "axes.titlesize": 12.5, "axes.titleweight": "bold",
    "axes.titlelocation": "left", "legend.frameon": False, "svg.fonttype": "path", "svg.hashsalt": "lab", "lines.linewidth": 2,
    "axes.prop_cycle": matplotlib.cycler(color=COLORS)})
def save(fig, name):
    FIG.mkdir(parents=True, exist_ok=True); fig.tight_layout()
    fig.savefig(FIG / f"{name}.svg", metadata={"Date": None})
    fig.savefig(HERE / "results" / f"{name}.png", dpi=80); plt.close(fig)
def dump(name, data):
    data = {"python": sys.version.split()[0], "platform": platform.platform(), **data}
    f = lambda o: o.tolist() if hasattr(o, "tolist") else str(o)
    (HERE / "results").mkdir(exist_ok=True)
    (HERE / "results" / f"{name}.json").write_text(json.dumps(data, indent=1, default=f), encoding="utf8")
    print(json.dumps(data, default=f)[:6000])
def ci(x):
    """Mean and 95% normal-approximation half-width across independent runs."""
    x = np.asarray(x, float); return float(x.mean()), float(1.96 * x.std(ddof=1) / np.sqrt(len(x)))
