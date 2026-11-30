from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, JSON, Numeric, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class SupplierDetails(Base):
    __tablename__ = "supplier_details"

    vendor_id: Mapped[str] = mapped_column(ForeignKey("vendors.vendor_id"), primary_key=True)
    contact_name: Mapped[str | None]
    phone: Mapped[str | None]
    category: Mapped[str | None]
    notes: Mapped[str | None]


class MachineDesign(Base):
    __tablename__ = "machine_designs"
    __table_args__ = (UniqueConstraint("name", "version"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(180))
    version: Mapped[str] = mapped_column(default="v1")
    description: Mapped[str | None]
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    original_filename: Mapped[str | None]
    stored_filename: Mapped[str | None]
    file_status: Mapped[str] = mapped_column(default="not_uploaded")
    analysis_status: Mapped[str] = mapped_column(default="pending")
    analysis: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class BomItem(Base):
    __tablename__ = "bom_items"

    id: Mapped[int] = mapped_column(primary_key=True)
    design_id: Mapped[int] = mapped_column(ForeignKey("machine_designs.id"), index=True)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("bom_items.id"))
    part_number: Mapped[str | None] = mapped_column(String(120), index=True)
    name: Mapped[str] = mapped_column(String(180))
    item_type: Mapped[str] = mapped_column(default="part")
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3), default=1)
    length_mm: Mapped[Decimal | None] = mapped_column(Numeric(14, 3))
    width_mm: Mapped[Decimal | None] = mapped_column(Numeric(14, 3))
    height_mm: Mapped[Decimal | None] = mapped_column(Numeric(14, 3))
    material: Mapped[str | None]
    source_label: Mapped[str | None]
    selected_vendor_id: Mapped[str | None] = mapped_column(ForeignKey("vendors.vendor_id"))


class VendorQuote(Base):
    __tablename__ = "vendor_quotes"
    __table_args__ = (UniqueConstraint("vendor_id", "part_number"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    vendor_id: Mapped[str] = mapped_column(ForeignKey("vendors.vendor_id"), index=True)
    part_number: Mapped[str] = mapped_column(String(120), index=True)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    lead_time_days: Mapped[int | None]
    moq: Mapped[int | None]
