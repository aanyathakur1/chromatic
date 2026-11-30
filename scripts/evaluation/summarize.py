"""Summarize the Phase 5C raw results and render editorial figures."""
import argparse
from collections import defaultdict
from itertools import combinations
import gzip
import json
from math import log2
from pathlib import Path
from statistics import mean, median, stdev

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

MODES = ["Cohesive", "Balanced", "Dynamic"]
ALGORITHMS = ["original", "random", "greedy", "annealing"]
PAPER = "#EDEDE7"
INK = "#171717"
COLORS = ["#54544D", "#A14825", "#171717", "#2445C6"]


def quantile(sorted_values, probability):
    position = (len(sorted_values) - 1) * probability
    lower = int(position)
    return sorted_values[lower] + (sorted_values[min(lower + 1, len(sorted_values) - 1)] -
                                   sorted_values[lower]) * (position - lower)


def stats(values):
    values = sorted(value for value in values if value is not None)
    if not values:
        return None
    return dict(n=len(values), mean=mean(values), median=median(values),
                sd=stdev(values) if len(values) > 1 else None,
                q05=quantile(values, .05), q25=quantile(values, .25),
                q75=quantile(values, .75), q95=quantile(values, .95),
                min=values[0], max=values[-1])


def by(rows, *keys):
    groups = defaultdict(list)
    for row in rows:
        groups[tuple(row[key] for key in keys)].append(row)
    return groups


def edges(order):
    return {tuple(sorted([value, order[j]])) for i, value in enumerate(order)
            for j in [i + 1, i + 3] if j < len(order) and (j == i + 3 or j % 3 != 0)}


def edge_change(a, b):
    first, second = edges(a), edges(b)
    return 1 - len(first & second) / len(first | second)


def tau_b(first, second):
    first = {item["id"]: round(item["score"], 9) for item in first}
    second = {item["id"]: round(item["score"], 9) for item in second}
    concordant = discordant = ties_a = ties_b = 0
    for i, j in combinations(first, 2):
        a, b = first[i] - first[j], second[i] - second[j]
        concordant += a * b > 0
        discordant += a * b < 0
        ties_a += a == 0 and b != 0
        ties_b += b == 0 and a != 0
    total = concordant + discordant
    denominator = ((total + ties_a) * (total + ties_b)) ** .5
    return (concordant - discordant) / denominator if denominator else None


def divergence(a, b):
    total_a, total_b = sum(a), sum(b)
    result = 0
    for count_a, count_b in zip(a, b, strict=True):
        p, q = count_a / total_a, count_b / total_b
        result += sum(value * log2(2 * value / (p + q)) for value in [p, q] if value) / 2
    return result


def summarize(raw):
    composition = []
    mode_differences = []
    within_mode = []
    for experiment in raw["compose"]:
        label = {key: experiment[key] for key in ["source", "family", "size"]}
        for (mode, algorithm), rows in by(experiment["results"], "mode", "algorithm").items():
            measurements = ["improvement", "gap", "runtimeMs", "neighborDeltaE", "neighborDistance",
                            "similarPairSeparation", "rowBalance", "columnBalance"]
            composition.append(dict(**label, mode=mode, algorithm=algorithm,
                                    **{key: stats(row[key] for row in rows) for key in measurements},
                                    before=stats(row["before"]["score"] for row in rows),
                                    after=stats(row["after"]["score"] for row in rows),
                                    components={key: stats(row["after"]["components"][key] for row in rows)
                                                for key in rows[0]["after"]["components"]},
                                    exactHits=sum(row["gap"] is not None and row["gap"] <= 1e-9 for row in rows)))
        annealing = [row for row in experiment["results"] if row["algorithm"] == "annealing"]
        for (mode,), rows in by(annealing, "mode").items():
            reference = next(row for row in rows if row["seed"] == 42)
            within_mode.append(dict(**label, mode=mode, **{
                "scoreRange": max(row["after"]["score"] for row in rows) - min(row["after"]["score"] for row in rows),
                "changedEdges": stats(edge_change(reference["order"], row["order"]) for row in rows if row["seed"] != 42),
            }))
        trials = by(annealing, "seed")
        for (seed,), rows in trials.items():
            for a, b in combinations(rows, 2):
                mode_differences.append(dict(**label, seed=seed, modeA=a["mode"], modeB=b["mode"],
                                             changedSlots=mean(x != y for x, y in zip(a["order"], b["order"], strict=True)),
                                             changedEdges=edge_change(a["order"], b["order"])))

    presets = []
    sensitivity = []
    for (scenario,), rows in by(raw["rankings"], "scenario").items():
        base = {row["preset"]: row["ranks"] for row in rows if not row["shift"]}
        for a, b in combinations(base, 2):
            presets.append(dict(scenario=scenario, a=a, b=b, tau=tau_b(base[a], base[b]),
                                winnerChanged=base[a][0]["id"] != base[b][0]["id"]))
        for row in rows:
            if not row["shift"]:
                continue
            first = base[row["preset"]]
            second = row["ranks"]
            ranks = {item["id"]: i for i, item in enumerate(second)}
            sensitivity.append(dict(**{key: value for key, value in row.items() if key != "ranks"},
                                    winner=first[0]["id"], newWinner=second[0]["id"],
                                    winnerChanged=first[0]["id"] != second[0]["id"],
                                    margin=first[0]["score"] - first[1]["score"],
                                    maxRankChange=max(abs(ranks[item["id"]] - i) for i, item in enumerate(first))))

    geometry = []
    for (family,), rows in by(raw["fingerprints"], "family").items():
        for row in rows:
            geometry.append(dict(family=family, shift=row["shift"], spans=row["spans"],
                                 occupiedCells=row["occupiedCells"],
                                 divergence=divergence(rows[0]["occupancy"], row["occupancy"]),
                                 covariance=row["projected"]["covariance"],
                                 paletteCovariance=row["palette"]["covariance"],
                                 invariance=sum(check["identical"] for check in row.get("checks", []))))

    return dict(composition=composition, modeDifferences=mode_differences, withinMode=within_mode, presets=presets,
                sensitivity=sensitivity, fingerprint=geometry,
                transformations={kind: stats(row["score"] for row in rows)
                                 for (kind,), rows in by(raw["transformations"], "kind").items()},
                performance={size: {key: stats(row[key] for row in rows) for key in
                                     ["imageAnalysis", "candidateMatching", "optimization", "fingerprint", "canvas"]}
                             for (size,), rows in by(raw["performance"], "size").items()},
                interactions={size: {key: stats(row[key] for row in rows) for key in
                                      ["upload", "analysis", "candidateUploadAnalysis", "weightsMedian",
                                       "move", "optimization", "composeRoundTrip", "restore"]}
                              for (size,), rows in by([row for row in raw["interactions"] if not row["warmup"]], "size").items()})


def figures(raw, summary, folder):
    plt.rcParams.update({
        "font.family": "DejaVu Sans", "font.size": 10, "text.color": INK,
        "figure.facecolor": PAPER, "axes.facecolor": PAPER, "axes.labelcolor": INK,
        "axes.spines.top": False, "axes.spines.right": False, "axes.titleweight": "bold",
        "xtick.color": INK, "ytick.color": INK, "svg.fonttype": "none", "svg.hashsalt": "chromatic-phase-5c",
    })

    def save(figure, name, title):
        figure.suptitle(title, x=.02, ha="left", fontsize=17, fontweight="bold")
        path = folder / f"{name}.svg"
        figure.savefig(path, bbox_inches="tight", facecolor=PAPER,
                       metadata={"Date": None})
        path.write_text("\n".join(line.rstrip() for line in path.read_text().splitlines()) + "\n")
        plt.close(figure)

    fig, axes = plt.subplots(1, 3, figsize=(11, 3.4), sharey=True, layout="constrained")
    sizes = sorted({item["size"] for item in raw["compose"]})
    for ax, mode in zip(axes, MODES):
        for index, algorithm in enumerate(ALGORITHMS):
            points = []
            for size in sizes:
                values = [result["improvement"] for item in raw["compose"] if item["size"] == size
                          for result in item["results"] if result["mode"] == mode and result["algorithm"] == algorithm]
                points.append(stats(values))
            ax.plot(sizes, [point["median"] for point in points], label=algorithm.title(), color=COLORS[index],
                    marker=["o", "s", "^", "D"][index], linestyle=["--", ":", "--", "-"][index], ms=4)
            if algorithm == "annealing":
                ax.fill_between(sizes, [point["q05"] for point in points],
                                [point["q95"] for point in points], color=COLORS[index], alpha=.15)
        ax.set(title=mode, xlabel="Photographs", xticks=sizes)
    axes[0].set_ylabel("Gain over original (points)")
    axes[-1].legend(frameon=False, fontsize=8)
    save(fig, "composition", "Composition quality by algorithm and grid size")

    labels = sorted(summary["transformations"], key=lambda label: -summary["transformations"][label]["median"])
    values = [summary["transformations"][label] for label in labels]
    fig, ax = plt.subplots(figsize=(8, 6.6), layout="constrained")
    for i, point in enumerate(values):
        ax.plot([point["q05"], point["q95"]], [i, i], color=COLORS[0], lw=1)
        ax.scatter(point["median"], i, color=COLORS[-1], s=22, zorder=3)
    ax.set(yticks=list(range(len(labels))), yticklabels=labels, xlabel="Balanced Match score (0–100)", xlim=(0, 103))
    ax.invert_yaxis()
    save(fig, "match", "Match scores across 27 source photographs")

    fig, axes = plt.subplots(1, 2, figsize=(12, 4.2), layout="constrained")
    preset_pairs = by(summary["presets"], "a", "b")
    values = [stats(row["tau"] for row in rows) for rows in preset_pairs.values()]
    ticks = list(range(len(values)))
    axes[0].hlines(ticks, [value["q05"] for value in values], [value["q95"] for value in values], color=COLORS[0])
    axes[0].scatter([value["median"] for value in values], ticks, color=COLORS[-1], s=22)
    axes[0].set(yticks=ticks, yticklabels=[f"{a} / {b}" for a, b in preset_pairs],
                xlabel="Kendall rank correlation (τ-b)", xlim=(-.1, 1.02))
    axes[0].invert_yaxis()
    components = by(summary["sensitivity"], "component")
    for index, (component,) in enumerate(components):
        subset = components[(component,)]
        groups = [[row for row in subset if abs(row["shift"]) == shift] for shift in [1, 5, 10]]
        axes[1].plot([1, 5, 10], [100 * mean(row["winnerChanged"] for row in group) for group in groups],
                     label=component.title(), marker=["o", "s", "^", "D", "x", "+"][index],
                     color=[*COLORS, "#68624E", "#785A86"][index])
    axes[1].set(xticks=[1, 5, 10], xlabel="Absolute change to one raw weight (points)",
                ylabel="Top-ranked candidate changes (%)")
    axes[1].legend(frameon=False, fontsize=8)
    save(fig, "sensitivity", "Ranking stability under presets and weight changes")

    rows = summary["fingerprint"]
    fig, axes = plt.subplots(1, 2, figsize=(10.5, 4), layout="constrained")
    original = [row for row in rows if row["shift"] == 0]
    axes[0].barh([row["family"] for row in original], [row["spans"][0] for row in original], color=COLORS[-1], label="Horizontal")
    axes[0].scatter([row["spans"][1] for row in original], [row["family"] for row in original], color=INK, label="Vertical")
    axes[0].invert_yaxis()
    axes[0].set_xlabel("Central 90% particle span (px)")
    axes[0].legend(frameon=False, fontsize=8)
    for i, ((family,), subset) in enumerate(by(rows, "family").items()):
        if len(subset) > 1:
            axes[1].plot([row["shift"] for row in subset], [row["divergence"] for row in subset],
                         label=family.title(), marker=["o", "s", "^", "D"][i], color=COLORS[i])
    axes[1].set(xlabel="Warm shift of one photo (RGB levels)", ylabel="Density divergence from original (bits)")
    axes[1].legend(frameon=False, fontsize=8)
    save(fig, "fingerprint", "Fingerprint spread and sensitivity")

    fig, ax = plt.subplots(figsize=(8, 4.6), layout="constrained")
    labels = ["Image analysis", "Candidate matching", "Optimization", "Fingerprint generation", "Canvas submission"]
    for index, (key, label) in enumerate(zip(next(iter(summary["performance"].values())), labels)):
        points = [summary["performance"][size][key] for size in sizes]
        ax.plot(sizes, [point["median"] for point in points], label=label, marker=["o", "s", "^", "D", "x"][index],
                color=[*COLORS, "#68624E"][index], linestyle=["-", "--", "-", "-.", ":"][index])
    ax.set(xticks=sizes, xlabel="Photographs per set", ylabel="Median milliseconds (log scale)", yscale="log")
    ax.legend(frameon=False, fontsize=9, loc="center left", bbox_to_anchor=(1, .5))
    save(fig, "performance", "Chromium stage timings")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", nargs="?", type=Path, default=Path("docs/evaluation"))
    folder = parser.parse_args().directory
    raw = {}
    for name in ["compose", "rankings", "fingerprints", "transformations", "performance", "interactions"]:
        path = folder / f"{name}.json"
        if path.exists():
            raw[name] = json.loads(path.read_text())
        else:
            with gzip.open(str(path) + ".gz", "rt") as stream:
                raw[name] = json.load(stream)
    summary = summarize(raw)
    (folder / "summary.json").write_text(json.dumps(summary, separators=(",", ":")) + "\n")
    figures(raw, summary, folder)
