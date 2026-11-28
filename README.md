# HomePassport — MVP

A starter marketplace with digital product passports. Built with Python, FastAPI, SQLite, and plain HTML/CSS/JavaScript.

## Included
- Registration and login (JWT token; passwords hashed with Argon2)
- Create and view digital passports
- Publish passports as marketplace listings
- Browse and search listings
- Responsive dark interface with slowly drifting, fading geometric background effects
- Demo-friendly local SQLite database

## Requirements
- Python 3.10+
- pip

## Run locally

### Windows
```powershell
cd homepassport_mvp
py -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

### macOS / Linux
```bash
cd homepassport_mvp
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000

API documentation: http://127.0.0.1:8000/docs

## First steps
1. Register an account.
2. Open **My passports** and create a passport for an item you own.
3. Publish it to the marketplace.
4. Search listings from the marketplace.

## Important MVP notes
- This is a learning prototype, not a production marketplace.
- Do not add real payments or store card details in this app.
- Private documents, image uploads, messaging, shipping, moderation tools, and seller verification are planned follow-ups.
- The current passport form stores text details only; upload handling should be added with private object storage and access checks.
- Before a public launch, add rate limiting, email verification, CSRF/CORS review, secure secret management, moderation/reporting, privacy policy, terms, and country-specific legal review.
- Set `HOMEPASSPORT_SECRET_KEY` to a long random secret outside local development.


## HomePassport v2
- Three-step item creation: photo, description/specifications, price.
- Image upload (JPG/PNG/WEBP, up to 5 MB) and image previews in listings.
- Save a passport without publishing, or enter a price to publish it.
- Fixed the sign-in/sign-out click conflict.
- Existing local SQLite databases are upgraded with the image field automatically.
