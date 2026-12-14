"""Converts the public Hugging Face listings file into the app's import format.

Source: elsiddik/egypt-real-estate-prices-compounds-2026 (stated licence CC BY 4.0).
The rows were scraped from property portals whose terms were not checked, so
sourceTermsChecked stays false: fine for training experiments, rejected by app import.

python scripts/convert_public_listings.py downloaded.csv out.csv
"""
import sys

import pandas as pd

# source property type -> (type, usage, buildingType). "Compound Project" is not one unit, so it is dropped.
KINDS = {
    "Apartment": ("residential", "apartment"), "Studio": ("residential", "apartment"),
    "Penthouse": ("residential", "apartment"), "Duplex": ("residential", "duplex"),
    "Townhouse": ("residential", "townhouse"), "Twin House": ("residential", "townhouse"),
    "Villa": ("residential", "villa"), "iVilla": ("residential", "villa"), "Chalet": ("residential", "villa"),
    "Commercial": ("commercial", "retailUnit"), "Medical": ("administrative", "officeBuilding"),
    "Hotel Apartment": ("hotel", "hotel"),
}
FINISHING = {"Core & Shell": "unfinished", "Semi-Finished": "semi", "Fully Finished": "finished",
             "Super Lux": "superLuxury"}


def convert(raw):
    data = raw[(raw["paymentMethod"] == "Cash") & raw["propertyType"].isin(KINDS) & (raw["currency"] == "EGP")]
    data = data.dropna(subset=["priceEgp", "areaSqm", "latitude", "longitude"])
    per_m2 = data["priceEgp"] / data["areaSqm"]
    # Outside these limits the price or area is almost certainly a typing error.
    data = data[data["areaSqm"].between(20, 2000) & per_m2.between(5_000, 500_000)]
    types = data["propertyType"].map(lambda name: KINDS[name][0])
    return pd.DataFrame({
        "id": "hf-" + data["portalListingId"].astype(str),
        "type": types, "usage": types, "deal": data["listingType"],
        "buildingType": data["propertyType"].map(lambda name: KINDS[name][1]),
        "price": data["priceEgp"].astype("int64"), "priceType": "asking", "rentPeriod": "",
        "paymentType": "cash", "area": data["areaSqm"], "rooms": data["bedrooms"].astype("Int64"),
        "lat": data["latitude"], "lng": data["longitude"],
        "observedAt": data["listedAt"].fillna(data["scrapedAt"]).astype(str).str[:10],
        "coordAccuracy": "street", "finishing": data["finishingStatus"].map(FINISHING),
        "sourceName": data["portal"] + " (via Hugging Face, elsiddik, CC BY 4.0)",
        "sourceUrl": data["url"], "sourceTermsChecked": "false", "isSynthetic": "false",
    })


if __name__ == "__main__":
    source, target = sys.argv[1:3]
    raw = pd.read_csv(source)
    result = convert(raw)
    result.to_csv(target, index=False)
    print(f"{len(result)} of {len(raw)} rows written to {target}")
