import re
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from typing import List, Literal, Optional
from datetime import datetime

class Input(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)


class ServiceBase(Input):
    service_id: str
    service_name: str = Field(min_length=1, max_length=160)

class ServiceCreate(ServiceBase):
    pass

class Service(ServiceBase):
    model_config = ConfigDict(from_attributes=True)

class VendorBase(Input):
    vendor_id: str
    company_name: str = Field(min_length=1, max_length=160)
    cin: Optional[str] = None
    gst_number: Optional[str] = None
    address: Optional[str] = None
    status: Literal["Active", "Inactive"] = "Active"
    api_key: Optional[str] = None
    jlcpcb_api_key: Optional[str] = None
    email: Optional[str] = None
    whatsapp_number: Optional[str] = None

    @field_validator("email")
    @classmethod
    def valid_email(cls, value):
        if value and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Invalid email address")
        return value or None

    @field_validator("whatsapp_number")
    @classmethod
    def valid_phone(cls, value):
        if value and (not re.fullmatch(r"\+?[0-9\s().-]+", value) or not 8 <= len(re.sub(r"\D", "", value)) <= 15):
            raise ValueError("WhatsApp number must contain 8-15 digits including the country code")
        return value or None

class VendorCreate(VendorBase):
    services: Optional[List[str]] = Field(default_factory=list) # list of service_ids

class Vendor(BaseModel):
    vendor_id: str
    company_name: str
    cin: Optional[str] = None
    gst_number: Optional[str] = None
    address: Optional[str] = None
    status: Optional[str] = "Active"
    email: Optional[str] = None
    whatsapp_number: Optional[str] = None
    created_at: datetime
    updated_at: Optional[datetime] = None
    services: List[Service] = Field(default_factory=list)

    model_config = ConfigDict(from_attributes=True)

class PartUsageBase(BaseModel):
    product_name: str

class PartUsage(PartUsageBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

class PartBase(Input):
    part_id: str
    part_name: Optional[str] = Field(default=None, min_length=1, max_length=180)
    part_number: Optional[str] = None
    quantity: Optional[int] = 0
    unit_cost: Optional[float] = 0.0
    total_cost: Optional[float] = 0.0
    inventory: Optional[int] = 0
    purchase_link: Optional[str] = None
    description: Optional[str] = None
    sub_assembly: Optional[str] = None
    criticality: Optional[str] = None
    scalability_type: Optional[str] = "Not Assigned"
    source_sheet: Optional[str] = None
    source_row: Optional[int] = None
    
    vendor_id: Optional[str] = None
    required_service_id: Optional[str] = None

class PartCreate(PartBase):
    products: Optional[List[str]] = Field(default_factory=list) # e.g. ["SAM", "Alpha"]

class Part(PartBase):
    usages: List[PartUsage] = []
    vendor: Optional[Vendor] = None
    required_service: Optional[Service] = None

    model_config = ConfigDict(from_attributes=True)

class ProductFileBase(BaseModel):
    file_type: str
    file_path: str

class ProductFileCreate(ProductFileBase):
    pass

class ProductFile(ProductFileBase):
    id: int
    product_id: str
    uploaded_at: datetime
    filename: str
    
    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def derive_filename(cls, value):
        path = (value.get("file_path", "") if isinstance(value, dict) else getattr(value, "file_path", "")) or ""
        stored_name = path.replace("\\", "/").rsplit("/", 1)[-1]
        original_name = stored_name[33:] if re.match(r"^[0-9a-f]{32}_", stored_name) else stored_name
        if isinstance(value, dict):
            return {**value, "filename": original_name}
        return {
            "id": value.id,
            "product_id": value.product_id,
            "file_type": value.file_type,
            "file_path": value.file_path,
            "uploaded_at": value.uploaded_at,
            "filename": original_name,
        }

class ProductBase(Input):
    id: str
    name: str = Field(min_length=1, max_length=200)
    description: Optional[str] = None

class ProductCreate(ProductBase):
    pass

class Product(ProductBase):
    created_at: datetime
    updated_at: Optional[datetime] = None
    files: List[ProductFile] = []

    model_config = ConfigDict(from_attributes=True)

class PartItemForRFQ(BaseModel):
    part_id: Optional[str] = None
    part_name: Optional[str] = None
    part_number: Optional[str] = None
    description: Optional[str] = None
    scalability_type: Optional[str] = None
    quantity: int = Field(default=1, strict=True, gt=0)

class RFQCreate(Input):
    vendor_id: str
    product_name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    product_id: Optional[str] = None
    batch_quantity: int = Field(default=1, strict=True, ge=1, le=1_000_000)
    parts: Optional[List[PartItemForRFQ]] = Field(default_factory=list)
    notes: Optional[str] = None
    target_delivery_date: Optional[str] = None

    @model_validator(mode="after")
    def validate_title(self):
        if not (self.product_name or "").strip() and not self.product_id:
            raise ValueError("A nonblank product_name or product_id is required")
        return self

class RFQRecord(BaseModel):
    rfq_id: str
    vendor_id: Optional[str] = None
    product_name: str
    parts_count: int
    status: str
    zip_filename: str
    included_files: str
    notes: Optional[str] = None
    created_at: datetime
    vendor: Optional[Vendor] = None

    model_config = ConfigDict(from_attributes=True)
