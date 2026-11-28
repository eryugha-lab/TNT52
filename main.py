from pathlib import Path
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import select, or_, text
import uuid
from .database import Base, engine, get_db
from .models import User, Passport, Listing
from .schemas import RegisterIn, LoginIn, TokenOut, UserOut, PassportIn, PassportOut, ListingIn, ListingOut
from .security import hash_password, verify_password, create_access_token
from .deps import get_current_user

Base.metadata.create_all(bind=engine)
# Small local SQLite schema upgrade for existing MVP installs.
if engine.url.drivername == "sqlite":
    with engine.begin() as conn:
        columns = [row[1] for row in conn.execute(text("PRAGMA table_info(passports)"))]
        if "image_url" not in columns:
            conn.execute(text("ALTER TABLE passports ADD COLUMN image_url VARCHAR(500) NOT NULL DEFAULT ''"))

UPLOAD_DIR = Path(__file__).resolve().parent.parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="HomePassport API", version="0.1.0", description="Digital product passports + marketplace MVP")

@app.get("/api/health")
def health():
    return {"status": "ok", "app": "HomePassport"}

@app.post("/api/auth/register", response_model=TokenOut, status_code=201)
def register(data: RegisterIn, db: Session = Depends(get_db)):
    email = data.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    user = User(email=email, password_hash=hash_password(data.password), display_name=data.display_name.strip())
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"access_token": create_access_token(user.id), "user": user}

@app.post("/api/auth/login", response_model=TokenOut)
def login(data: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return {"access_token": create_access_token(user.id), "user": user}

@app.get("/api/auth/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user

@app.get("/api/passports", response_model=list[PassportOut])
def my_passports(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.scalars(select(Passport).where(Passport.owner_id == user.id).order_by(Passport.created_at.desc())).all()

@app.post("/api/passports", response_model=PassportOut, status_code=201)
def create_passport(data: PassportIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    allowed_conditions = {"new", "like_new", "good", "fair", "for_parts"}
    if data.condition not in allowed_conditions:
        raise HTTPException(status_code=422, detail="Unsupported item condition.")
    passport = Passport(**data.model_dump(), owner_id=user.id)
    db.add(passport)
    db.commit()
    db.refresh(passport)
    return passport

@app.post("/api/passports/{passport_id}/image", response_model=PassportOut)
async def upload_passport_image(
    passport_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user)
):
    passport = db.get(Passport, passport_id)
    if not passport or passport.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Passport not found.")
    allowed = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
    if file.content_type not in allowed:
        raise HTTPException(status_code=415, detail="Use a JPG, PNG or WEBP image.")
    content = await file.read(5 * 1024 * 1024 + 1)
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Image must be 5 MB or smaller.")
    if not content:
        raise HTTPException(status_code=400, detail="The image is empty.")
    filename = f"{uuid.uuid4().hex}{allowed[file.content_type]}"
    (UPLOAD_DIR / filename).write_bytes(content)
    passport.image_url = f"/uploads/{filename}"
    db.commit()
    db.refresh(passport)
    return passport

@app.delete("/api/passports/{passport_id}")
def delete_passport(passport_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    passport = db.get(Passport, passport_id)
    if not passport or passport.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Passport not found.")
    if passport.listing:
        raise HTTPException(status_code=409, detail="Unpublish the listing before deleting this passport.")
    db.delete(passport)
    db.commit()
    return {"ok": True}

def listing_payload(item: Listing):
    return {
        "id": item.id, "price": float(item.price), "currency": item.currency,
        "status": item.status, "passport": item.passport, "seller_name": item.seller.display_name
    }

@app.get("/api/listings")
def browse_listings(q: str = "", category: str = "", db: Session = Depends(get_db)):
    stmt = select(Listing).join(Listing.passport).options(joinedload(Listing.passport), joinedload(Listing.seller)).where(Listing.status == "active")
    if q.strip():
        term = f"%{q.strip()}%"
        stmt = stmt.where(or_(Passport.name.ilike(term), Passport.brand.ilike(term), Passport.description.ilike(term)))
    if category:
        stmt = stmt.where(Passport.category == category)
    items = db.scalars(stmt.order_by(Listing.created_at.desc())).unique().all()
    return [listing_payload(item) for item in items]

@app.post("/api/passports/{passport_id}/publish", response_model=ListingOut, status_code=201)
def publish(passport_id: int, data: ListingIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    passport = db.get(Passport, passport_id)
    if not passport or passport.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Passport not found.")
    if passport.listing:
        raise HTTPException(status_code=409, detail="This passport is already listed.")
    currency = data.currency.upper()
    if not currency.isalpha():
        raise HTTPException(status_code=422, detail="Currency must be a 3-letter code.")
    item = Listing(passport_id=passport.id, seller_id=user.id, price=data.price, currency=currency)
    db.add(item)
    db.commit()
    db.refresh(item)
    item = db.scalar(select(Listing).options(joinedload(Listing.passport), joinedload(Listing.seller)).where(Listing.id == item.id))
    return listing_payload(item)

@app.delete("/api/listings/{listing_id}")
def unpublish(listing_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    item = db.get(Listing, listing_id)
    if not item or item.seller_id != user.id:
        raise HTTPException(status_code=404, detail="Listing not found.")
    item.status = "archived"
    db.commit()
    return {"ok": True}

@app.get("/api/my/listings")
def my_listings(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    items = db.scalars(select(Listing).options(joinedload(Listing.passport), joinedload(Listing.seller)).where(Listing.seller_id == user.id).order_by(Listing.created_at.desc())).unique().all()
    return [listing_payload(item) for item in items]

web_dir = Path(__file__).resolve().parent.parent / "web"
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
app.mount("/", StaticFiles(directory=web_dir, html=True), name="web")
