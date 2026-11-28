from pydantic import BaseModel, EmailStr, Field, ConfigDict
from typing import Optional

class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=2, max_length=80)

class LoginIn(BaseModel):
    email: EmailStr
    password: str

class UserOut(BaseModel):
    id: int
    email: EmailStr
    display_name: str
    model_config = ConfigDict(from_attributes=True)

class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut

class PassportIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    brand: str = Field(default="", max_length=100)
    category: str = Field(min_length=2, max_length=60)
    condition: str = "good"
    description: str = Field(default="", max_length=3000)
    purchase_year: str = Field(default="", max_length=4)
    image_url: str = Field(default="", max_length=500)

class PassportOut(PassportIn):
    id: int
    owner_id: int
    model_config = ConfigDict(from_attributes=True)

class ListingIn(BaseModel):
    price: float = Field(gt=0, le=10000000)
    currency: str = Field(default="EUR", min_length=3, max_length=3)

class ListingOut(BaseModel):
    id: int
    price: float
    currency: str
    status: str
    passport: PassportOut
    seller_name: str
