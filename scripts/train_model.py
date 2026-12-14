"""Trains the price model and exports it as JSON the app can run in the browser.

python scripts/train_model.py                          # the repo's listings
python scripts/train_model.py data/a.csv data/b.csv    # any files in the import format

Target: log of price per m2 (rent is monthly). Needs numpy, pandas, scikit-learn.
"""
import argparse
import datetime as dt
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.model_selection import GroupKFold, RepeatedKFold

TYPES = ["residential", "commercial", "administrative", "industrial", "hotel", "land"]
BUILDINGS = ["apartment", "villa", "townhouse", "duplex", "officeBuilding", "retailUnit", "warehouse",
             "industrialFacility", "hotel", "vacantLand"]
FINISHING = {"unfinished": 0, "semi": 1, "finished": 2, "superLuxury": 3}
FEATURES = (["isRent"] + [f"type:{t}" for t in TYPES] + [f"building:{b}" for b in BUILDINGS]
            + ["logArea", "rooms", "lat", "lng", "finishing"])
DEFAULT_FILES = ["data/real-estate-import/listings.csv", "data/real-estate-import-v2/listings.csv"]
SETTINGS = dict(n_estimators=200, learning_rate=0.05, max_depth=3, min_samples_leaf=4,
                subsample=0.8, loss="huber", random_state=0)


def finishing_of(row):
    value = row.get("finishing")
    if not isinstance(value, str) and isinstance(row.get("attributes"), str):
        value = json.loads(row["attributes"] or "{}").get("finishing")
    return FINISHING.get(value, -1)


def load(files):
    data = pd.concat([pd.read_csv(f) for f in files], ignore_index=True)
    total = len(data)
    if "paymentType" in data:  # an instalment total is not comparable with a cash price
        data = data[data["paymentType"].fillna("cash") != "installment"]
    if "isSynthetic" in data:
        data = data[data["isSynthetic"].astype(str).str.lower() != "true"]
    data = data.dropna(subset=["deal", "type", "buildingType", "price", "area", "lat", "lng"])
    data = data[(data["price"] > 0) & (data["area"] > 0)]
    data = data.drop_duplicates(subset=["deal", "type", "area", "price", "lat", "lng"])
    monthly = np.where((data["deal"] == "rent") & (data.get("rentPeriod") == "yearly"),
                       data["price"] / 12, data["price"])
    data = data.assign(pricePerM2=monthly / data["area"])
    return data.reset_index(drop=True), total


def features(data):
    rows = []
    for _, row in data.iterrows():
        rooms = row.get("rooms")
        rows.append([float(row["deal"] == "rent")]
                    + [float(row["type"] == t) for t in TYPES]
                    + [float(row["buildingType"] == b) for b in BUILDINGS]
                    + [np.log(row["area"]), -1.0 if pd.isna(rooms) else float(rooms),
                       float(row["lat"]), float(row["lng"]), float(finishing_of(row))])
    return np.array(rows)


def evaluate(data, x, y, splits):
    """Compares with the simplest alternative: the median of the same deal and type."""
    model_errors, baseline_errors = [], []
    deals = []
    for train, test in splits:
        model = GradientBoostingRegressor(**SETTINGS).fit(x[train], y[train])
        medians = data.iloc[train].groupby(["deal", "type"])["pricePerM2"].median()
        overall = data.iloc[train].groupby("deal")["pricePerM2"].median()
        actual = data.iloc[test]["pricePerM2"].to_numpy()
        base = np.array([medians.get((r.deal, r.type), overall.get(r.deal, np.median(actual)))
                         for r in data.iloc[test].itertuples()])
        model_errors.extend(np.abs(np.exp(model.predict(x[test])) - actual) / actual)
        baseline_errors.extend(np.abs(base - actual) / actual)
        deals.extend(data.iloc[test]["deal"])

    def summary(mask):
        model, baseline = np.array(model_errors)[mask], np.array(baseline_errors)[mask]
        return {"modelMedianErrorPct": round(float(np.median(model)) * 100, 1),
                "modelWithin20Pct": round(float((model <= 0.2).mean()) * 100, 1),
                "baselineMedianErrorPct": round(float(np.median(baseline)) * 100, 1)}

    deals = np.array(deals)
    report = {"all": summary(np.ones(len(deals), bool))}
    for deal in ("sale", "rent"):
        if (deals == deal).any():
            report[deal] = summary(deals == deal)
    return report


def export(model, x):
    trees = []
    for estimator in model.estimators_[:, 0]:
        tree = estimator.tree_
        trees.append({"feature": tree.feature.tolist(), "threshold": tree.threshold.tolist(),
                      "left": tree.children_left.tolist(), "right": tree.children_right.tolist(),
                      "value": [float(v) for v in tree.value[:, 0, 0]]})
    step = max(1, len(x) // 8)
    checks = [{"features": row.tolist(), "prediction": float(p)}
              for row, p in zip(x[::step], model.predict(x[::step]))]
    return {"features": FEATURES, "base": float(model.init_.constant_[0][0]),
            "learningRate": model.learning_rate, "trees": trees, "checks": checks}


def coverage(data):
    """What the model has actually seen, so the app can stay silent elsewhere."""
    result = {}
    for (deal, kind), group in data.groupby(["deal", "type"]):
        places = group[["lat", "lng"]].round(4).drop_duplicates().to_numpy().tolist()
        result[f"{deal}:{kind}"] = {"rows": len(group), "minArea": float(group["area"].min()),
                                    "maxArea": float(group["area"].max()), "places": places}
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("files", nargs="*", default=DEFAULT_FILES)
    parser.add_argument("--out", default="models/price-model.json")
    args = parser.parse_args()

    data, total = load(args.files)
    x, y = features(data), np.log(data["pricePerM2"].to_numpy())
    places = data["lat"].round(3).astype(str) + "," + data["lng"].round(3).astype(str)
    report = {
        # Test listings may sit next to training ones.
        "randomSplit": evaluate(data, x, y, RepeatedKFold(n_splits=5, n_repeats=5, random_state=0).split(x)),
        # Whole locations are held out: how it does on a place it has never seen.
        "newLocations": evaluate(data, x, y, GroupKFold(n_splits=5).split(x, y, places)),
    }
    model = GradientBoostingRegressor(**SETTINGS).fit(x, y)
    exported = export(model, x)
    exported.update(trainedAt=dt.date.today().isoformat(), rows=len(data), coverage=coverage(data),
                    files=[Path(f).as_posix() for f in args.files], evaluation=report)
    Path(args.out).write_text(json.dumps(exported, separators=(",", ":")), encoding="utf-8")

    print(f"{len(data)} usable rows of {total}")
    print(data.groupby(["deal", "type"]).size().to_string())
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
