from sqlalchemy import Boolean, Column, ForeignKey, Integer, String, Float, Table, DateTime
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
try:
    from .database import Base
except ImportError:
    from database import Base

# Association table for Vendors and Services (Many-to-Many)
vendor_service_association = Table(
    'vendor_service',
    Base.metadata,
    Column('vendor_id', String, ForeignKey('vendors.vendor_id'), primary_key=True),
    Column('service_id', String, ForeignKey('services.service_id'), primary_key=True)
)

class Service(Base):
    __tablename__ = "services"

    service_id = Column(String, primary_key=True, index=True)
    service_name = Column(String, unique=True, index=True)

    vendors = relationship("Vendor", secondary=vendor_service_association, back_populates="services")


class Vendor(Base):
    __tablename__ = "vendors"

    vendor_id = Column(String, primary_key=True, index=True)
    company_name = Column(String, index=True)
    cin = Column(String)
    gst_number = Column(String)
    address = Column(String)
    status = Column(String, default="Active")
    api_key = Column(String, nullable=True)
    jlcpcb_api_key = Column(String, nullable=True)
    email = Column(String, nullable=True)
    whatsapp_number = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    services = relationship("Service", secondary=vendor_service_association, back_populates="vendors")
    parts = relationship("Part", back_populates="vendor")


class Part(Base):
    __tablename__ = "parts"

    part_id = Column(String, primary_key=True, index=True)
    part_name = Column(String, index=True)
    part_number = Column(String, index=True)
    quantity = Column(Integer, default=0)
    unit_cost = Column(Float, default=0.0)
    total_cost = Column(Float, default=0.0)
    inventory = Column(Integer, default=0)
    purchase_link = Column(String)
    description = Column(String)
    sub_assembly = Column(String)
    criticality = Column(String)
    
    # Scalability Type: "Customizable DreamBot Part", "Fixed DreamBot Part", "Off-the-Shelf Part", "Not Assigned"
    scalability_type = Column(String, default="Not Assigned")
    
    vendor_id = Column(String, ForeignKey("vendors.vendor_id"), nullable=True)
    required_service_id = Column(String, ForeignKey("services.service_id"), nullable=True)
    
    source_sheet = Column(String)
    source_row = Column(Integer)

    vendor = relationship("Vendor", back_populates="parts")
    required_service = relationship("Service")
    usages = relationship("PartUsage", back_populates="part", cascade="all, delete-orphan")


class PartUsage(Base):
    """
    Tracks which product a part is used in. 
    Product can be "SAM", "Alpha", "Alpha 1", etc.
    """
    __tablename__ = "part_usages"
    
    id = Column(Integer, primary_key=True, index=True)
    part_id = Column(String, ForeignKey("parts.part_id"))
    product_name = Column(String, index=True)

    part = relationship("Part", back_populates="usages")


class Product(Base):
    __tablename__ = "products"

    id = Column(String, primary_key=True, index=True)
    name = Column(String, index=True)
    description = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    files = relationship("ProductFile", back_populates="product", cascade="all, delete-orphan")


class ProductFile(Base):
    __tablename__ = "product_files"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(String, ForeignKey("products.id"))
    file_type = Column(String, index=True) # e.g., GLB, Guide, BOM, Gerber, Image
    file_path = Column(String)
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now())

    product = relationship("Product", back_populates="files")


class RFQRecord(Base):
    __tablename__ = "rfq_records"

    rfq_id = Column(String, primary_key=True, index=True)
    vendor_id = Column(String, ForeignKey("vendors.vendor_id"), nullable=True)
    product_name = Column(String, index=True)
    parts_count = Column(Integer, default=1)
    status = Column(String, default="Sent")
    zip_filename = Column(String)
    zip_path = Column(String)
    included_files = Column(String) # JSON string
    notes = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    vendor = relationship("Vendor")
