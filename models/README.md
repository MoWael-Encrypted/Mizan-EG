# Price model

`price-model.json` is written by `scripts/train_model.py`. The valuation page shows it as an experimental second opinion; it never changes the engine's value.

Training data:
- `data/real-estate-import*/listings.csv` (this repository)
- [egypt-real-estate-prices-compounds-2026](https://huggingface.co/datasets/elsiddik/egypt-real-estate-prices-compounds-2026) by elsiddik,
  stated licence CC BY 4.0, filtered to cash listings with coordinates. The rows were scraped from property
  portals whose terms were not checked: use for the prototype only, and do not call it licensed or official data.

To rebuild (the download is not kept in this repository; put it in any folder):

    python scripts/convert_public_listings.py egypt_real_estate_listings_1000.csv public-listings.csv
    python scripts/train_model.py data/real-estate-import/listings.csv data/real-estate-import-v2/listings.csv public-listings.csv

All prices are asking prices. Typical (median) error, from `evaluation` in the JSON: about 27% when similar
places are in the training data, about 33% on locations the model has never seen.

To run the local demo on these real listings instead of the synthetic ones: `npm run dev:real`.
