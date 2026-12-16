"""Regenerate the small per-100-g reference from USDA FoodData Central SR Legacy CSVs.
Usage: python3 scripts/nutrients.py /path/to/unzipped-SR-Legacy
"""
from pathlib import Path
import csv
import sys
import json

LABELS = {
    168932: "熟短粒白米饭", 169704: "熟长粒糙米饭", 173424: "水煮全蛋", 169967: "清水煮西兰花",
    173944: "生香蕉", 171688: "带皮生苹果", 169097: "鲜橙", 170457: "生红番茄",
    168409: "带皮生黄瓜", 167762: "鲜草莓", 171711: "鲜蓝莓", 174683: "鲜红绿葡萄",
    167765: "鲜西瓜", 170438: "带皮水煮后去皮土豆", 168484: "去皮水煮红薯", 171705: "鲜牛油果",
    168153: "鲜绿心猕猴桃", 170393: "生胡萝卜", 169124: "鲜菠萝", 169999: "清水煮黄甜玉米",
}
FIELDS = {"1008": "kcal", "1003": "protein", "1005": "carbs", "1004": "fat", "1079": "fiber"}


def create(source):
    foods = {}
    with (source / "food.csv").open(encoding="utf-8-sig") as inp:
        for row in csv.DictReader(inp):
            code = int(row["fdc_id"])
            if code in LABELS and row["data_type"] == "sr_legacy_food":
                foods[code] = {"fdc": code, "description": row["description"], "values": dict.fromkeys(FIELDS.values())}
    with (source / "food_nutrient.csv").open(encoding="utf-8-sig") as inp:
        for row in csv.DictReader(inp):
            code, field = int(row["fdc_id"]), FIELDS.get(row["nutrient_id"])
            if code in foods and field and row["amount"]:
                foods[code]["values"][field] = float(row["amount"])
    if set(foods) != set(LABELS) or any(f["values"]["kcal"] is None for f in foods.values()):
        raise ValueError("Reference incomplete. Check source release.")
    return {label: foods[code] for code, label in LABELS.items()}


if __name__ == "__main__":
    dest = Path(__file__).resolve().parents[1] / "cloudfunctions/wristMeal/foods.json"
    dest.write_text(json.dumps(create(Path(sys.argv[1])), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
