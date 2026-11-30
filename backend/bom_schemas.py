from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Input(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)


class VendorInput(Input):
    name: str = Field(min_length=1, max_length=160)
    contact_name: str | None = None
    email: str | None = None
    phone: str | None = None
    whatsapp_number: str | None = None
    category: str | None = None
    notes: str | None = None
    is_active: bool = True


class DesignInput(Input):
    name: str = Field(min_length=1, max_length=180)
    version: str = Field(default="v1", min_length=1, max_length=80)
    description: str | None = None
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")


class ItemInput(Input):
    name: str = Field(min_length=1, max_length=180)
    part_number: str | None = Field(default=None, max_length=120)
    item_type: Literal["assembly", "part", "unknown"] = "part"
    quantity: Decimal = Field(default=Decimal(1), gt=0, max_digits=12, decimal_places=3)
    parent_id: int | None = None
    length_mm: Decimal | None = Field(default=None, ge=0)
    width_mm: Decimal | None = Field(default=None, ge=0)
    height_mm: Decimal | None = Field(default=None, ge=0)
    material: str | None = None


class QuoteInput(Input):
    vendor_id: str
    part_number: str = Field(min_length=1, max_length=120)
    unit_price: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    currency: str = Field(default="INR", pattern=r"^[A-Za-z]{3}$")
    lead_time_days: int | None = Field(default=None, ge=0)
    moq: int | None = Field(default=None, ge=0)

    @field_validator("lead_time_days", "moq", mode="before")
    @classmethod
    def empty_optional_number(cls, value):
        return None if value == "" else value

    @field_validator("currency")
    @classmethod
    def upper_currency(cls, value: str) -> str:
        return value.upper()


class VendorSelection(Input):
    vendor_id: str | None = None
