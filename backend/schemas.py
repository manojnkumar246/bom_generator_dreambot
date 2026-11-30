from pydantic import BaseModel, ConfigDict
from typing import List, Optional
from datetime import datetime

class ServiceBase(BaseModel):
    service_id: str
    service_name: str

class ServiceCreate(ServiceBase):
    pass

class Service(ServiceBase):
    model_config = ConfigDict(from_attributes=True)

class VendorBase(BaseModel):
    vendor_id: str
    company_name: str
    cin: Optional[str] = None
    gst_number: Optional[str] = None
    address: Optional[str] = None
    status: Optional[str] = "Active"
    api_key: Optional[str] = None
    jlcpcb_api_key: Optional[str] = None
    email: Optional[str] = None
    whatsapp_number: Optional[str] = None

class VendorCreate(VendorBase):
    services: Optional[List[str]] = [] # list of service_ids

class Vendor(VendorBase):
    created_at: datetime
    updated_at: Optional[datetime] = None
    services: List[Service] = []
    
    model_config = ConfigDict(from_attributes=True)

class PartUsageBase(BaseModel):
    product_name: str

class PartUsage(PartUsageBase):
    id: int
    model_config = ConfigDict(from_attributes=True)

class PartBase(BaseModel):
    part_id: str
    part_name: Optional[str] = None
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
    products: Optional[List[str]] = [] # e.g. ["SAM", "Alpha"]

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
    
    model_config = ConfigDict(from_attributes=True)

class ProductBase(BaseModel):
    id: str
    name: str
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
    quantity: Optional[int] = 1

class RFQCreate(BaseModel):
    vendor_id: str
    product_name: str
    parts: Optional[List[PartItemForRFQ]] = []
    notes: Optional[str] = None
    target_delivery_date: Optional[str] = None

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
