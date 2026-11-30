import csv
import io
import logging
import os
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from cad_processor.step_parser import parse_step_structure
from . import models
from .bom_models import BomItem, MachineDesign, SupplierDetails, VendorQuote
from .bom_schemas import DesignInput, ItemInput, QuoteInput, VendorInput, VendorSelection
from .database import get_db
from .cad_geometry import geometry_details

router = APIRouter(prefix="/api")
logger = logging.getLogger(__name__)
UPLOAD_ROOT = Path(os.environ.get("BOM_UPLOAD_DIR", "uploads/bom"))


def require(db: Session, model, identity):
    value = db.get(model, identity)
    if value is None:
        raise HTTPException(404, f"{model.__name__} not found")
    return value


def record(value) -> dict:
    return {column.name: getattr(value, column.name) for column in value.__table__.columns}


def supplier(db: Session, vendor) -> dict:
    details = db.get(SupplierDetails, vendor.vendor_id)
    return {
        "id": vendor.vendor_id, "name": vendor.company_name,
        "email": vendor.email, "whatsapp_number": vendor.whatsapp_number,
        "is_active": vendor.status != "Inactive",
        **{key: getattr(details, key, None) for key in ("contact_name", "phone", "category", "notes")},
        "part_count": db.query(VendorQuote).filter_by(vendor_id=vendor.vendor_id).count(),
    }


def write_supplier(db: Session, data: VendorInput, vendor=None):
    if vendor is None:
        vendor = models.Vendor(vendor_id=f"VEN-{uuid4().hex[:12]}")
        db.add(vendor)
    vendor.company_name = data.name
    vendor.email = data.email
    vendor.whatsapp_number = data.whatsapp_number
    vendor.status = "Active" if data.is_active else "Inactive"
    details = db.get(SupplierDetails, vendor.vendor_id)
    if details is None:
        details = SupplierDetails(vendor_id=vendor.vendor_id)
        db.add(details)
    for key in ("contact_name", "phone", "category", "notes"):
        setattr(details, key, getattr(data, key))
    db.flush()
    return vendor


def quote_rows(db: Session, part_number: str | None = None):
    query = db.query(VendorQuote, models.Vendor).join(
        models.Vendor, models.Vendor.vendor_id == VendorQuote.vendor_id
    )
    if part_number is not None:
        query = query.filter(VendorQuote.part_number == part_number)
    return query.order_by(VendorQuote.unit_price, VendorQuote.vendor_id).all()


def auto_assign(db: Session, design_id: int | None = None) -> None:
    quotes = defaultdict(list)
    for quote, vendor in quote_rows(db):
        if vendor.status != "Inactive":
            quotes[(quote.part_number, quote.currency)].append(quote)
    designs = db.query(MachineDesign)
    if design_id is not None:
        designs = designs.filter_by(id=design_id)
    for design in designs:
        for item in db.query(BomItem).filter_by(design_id=design.id):
            eligible = quotes[(item.part_number, design.currency)]
            if not any(q.vendor_id == item.selected_vendor_id for q in eligible):
                item.selected_vendor_id = eligible[0].vendor_id if eligible else None
    db.flush()


def amount(value: Decimal | None) -> float | None:
    return None if value is None else float(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def load_bom(db: Session, design_id: int) -> dict:
    design = require(db, MachineDesign, design_id)
    rows = db.query(BomItem).filter_by(design_id=design_id).order_by(BomItem.id).all()
    vendors = {v.vendor_id: v for v in db.query(models.Vendor).all()}
    quotes = {(q.vendor_id, q.part_number): q for q, _ in quote_rows(db)}
    children = defaultdict(list)
    for item in rows:
        children[item.parent_id].append(item)
    ordered = []
    costs = {}

    def walk(parent, level: int, prefix: str, parent_qty: Decimal):
        if level > 50:
            raise HTTPException(422, "BOM hierarchy exceeds 50 levels")
        for index, item in enumerate(children[parent], 1):
            vendor = vendors.get(item.selected_vendor_id)
            quote = quotes.get((item.selected_vendor_id, item.part_number))
            if vendor is None or vendor.status == "Inactive" or (quote and quote.currency != design.currency):
                quote = None
            number = f"{prefix}.{index}" if prefix else str(index)
            total_qty = parent_qty * item.quantity
            entry = {
                **record(item), "quantity": float(item.quantity), "level": level,
                "item_no": number, "total_qty": float(total_qty),
                "child_count": len(children[item.id]), "vendor_name": vendor.company_name if quote else None,
                "selected_vendor_id": item.selected_vendor_id if quote else None,
                "unit_price": amount(quote.unit_price) if quote else None,
                "currency": design.currency,
                "lead_time_days": quote.lead_time_days if quote else None,
                "moq": quote.moq if quote else None,
                "quote_count": sum(
                    1 for (vid, pn), q in quotes.items()
                    if pn == item.part_number and q.currency == design.currency
                    and vendors[vid].status != "Inactive"
                ),
            }
            ordered.append(entry)
            walk(item.id, level + 1, number, total_qty)
            descendants = children[item.id]
            if descendants:
                cost = sum((costs[c.id] or Decimal(0)) * c.quantity for c in descendants)
                missing = any(next(e for e in ordered if e["id"] == c.id)["missing_price"] for c in descendants)
            else:
                cost = quote.unit_price if quote else None
                missing = cost is None
            costs[item.id] = cost
            entry.update(unit_cost=amount(cost), extended_cost=amount(cost * total_qty) if cost is not None else None,
                         missing_price=missing)

    walk(None, 0, "", Decimal(1))
    if len(ordered) != len(rows):
        raise HTTPException(422, "BOM contains a cycle or an invalid parent")
    leaves = [i for i in ordered if not i["child_count"]]
    total = sum(((costs[r.id] or Decimal(0)) * r.quantity for r in children[None]), Decimal(0))
    return {"items": ordered, "summary": {
        "total_cost": amount(total), "currency": design.currency, "bom_lines": len(ordered),
        "purchased_lines": len(leaves), "unique_part_numbers": len({i["part_number"] for i in leaves if i["part_number"]}),
        "priced_lines": sum(i["unit_price"] is not None for i in leaves),
        "unpriced_lines": sum(i["unit_price"] is None for i in leaves),
        "vendors_used": len({i["selected_vendor_id"] for i in leaves if i["selected_vendor_id"]}),
        "assemblies": sum(bool(i["child_count"]) for i in ordered),
        "max_depth": max((i["level"] for i in ordered), default=0),
    }}


@router.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(select(1))
    return {"ok": True, "service": "sam-builder", "database": "connected"}


@router.get("/vendors")
def vendors(db: Session = Depends(get_db)):
    return [supplier(db, v) for v in db.query(models.Vendor).order_by(models.Vendor.company_name)]


@router.post("/vendors", status_code=201)
def create_vendor(data: VendorInput, db: Session = Depends(get_db)):
    vendor = write_supplier(db, data)
    db.commit()
    return supplier(db, vendor)


@router.put("/vendors/{vendor_id}")
def update_vendor(vendor_id: str, data: VendorInput, db: Session = Depends(get_db)):
    vendor = write_supplier(db, data, require(db, models.Vendor, vendor_id))
    auto_assign(db)
    db.commit()
    return supplier(db, vendor)


@router.get("/vendors/{vendor_id}/parts")
def vendor_parts(vendor_id: str, db: Session = Depends(get_db)):
    require(db, models.Vendor, vendor_id)
    result = []
    for quote in db.query(VendorQuote).filter_by(vendor_id=vendor_id).order_by(VendorQuote.part_number):
        item = db.query(BomItem).filter_by(part_number=quote.part_number).first()
        result.append({**record(quote), "part_name": item.name if item else None})
    return result


def upsert_quote(db: Session, data: QuoteInput):
    require(db, models.Vendor, data.vendor_id)
    quote = db.query(VendorQuote).filter_by(vendor_id=data.vendor_id, part_number=data.part_number).first()
    if quote is None:
        quote = VendorQuote()
        db.add(quote)
    for key, value in data.model_dump().items():
        setattr(quote, key, value)
    db.flush()


@router.post("/vendor-parts", status_code=201)
def create_quote(data: QuoteInput, db: Session = Depends(get_db)):
    upsert_quote(db, data)
    auto_assign(db)
    db.commit()
    return {"message": "Quote saved"}


async def read_upload(file: UploadFile, extensions: tuple[str, ...], limit: int) -> bytes:
    if Path(file.filename or "").suffix.lower() not in extensions:
        raise HTTPException(400, f"Accepted file types: {', '.join(extensions)}")
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, f"File exceeds the {limit // (1024 * 1024)} MB limit")
    if not data:
        raise HTTPException(400, "The uploaded file is empty")
    return data


@router.post("/vendor-parts/import")
async def import_quotes(csvFile: UploadFile = File(...), db: Session = Depends(get_db)):
    data = await read_upload(csvFile, (".csv",), 2 * 1024 * 1024)
    try:
        reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig")), strict=True)
        headers = [h.strip().lower() for h in reader.fieldnames or []]
        if not {"vendor_name", "part_number", "unit_price"}.issubset(headers):
            raise HTTPException(400, "CSV requires vendor_name, part_number and unit_price columns")
        reader.fieldnames = headers
        rows = list(reader)
    except (UnicodeDecodeError, csv.Error) as exc:
        raise HTTPException(400, f"Invalid UTF-8 CSV: {exc}") from exc
    if not rows or len(rows) > 20000:
        raise HTTPException(400, "CSV must contain between 1 and 20000 data rows")
    errors, prepared = [], []
    for index, row in enumerate(rows, 2):
        try:
            vendor = VendorInput(
                name=(row.get("vendor_name") or "").strip(), contact_name=row.get("contact_name"),
                email=row.get("email"), phone=row.get("phone"), category=row.get("vendor_category"),
                whatsapp_number=row.get("whatsapp_number"),
            )
            quote = QuoteInput(
                vendor_id="pending", part_number=row.get("part_number"),
                unit_price=row.get("unit_price"), currency=row.get("currency") or "INR",
                lead_time_days=row.get("lead_time_days"), moq=row.get("moq"),
            )
            prepared.append((vendor, quote))
        except ValidationError as exc:
            errors.append(f"Row {index}: " + "; ".join(f"{e['loc'][0]}: {e['msg']}" for e in exc.errors()))
    if errors:
        raise HTTPException(400, detail={"message": "CSV not imported; correct the invalid rows and retry.", "errors": errors[:20]})
    seen = set()
    created = 0
    for data, quote in prepared:
        vendor = db.query(models.Vendor).filter(func.lower(models.Vendor.company_name) == data.name.lower()).first()
        if vendor is None:
            vendor = write_supplier(db, data)
            created += 1
        seen.add(vendor.vendor_id)
        upsert_quote(db, quote.model_copy(update={"vendor_id": vendor.vendor_id}))
    auto_assign(db)
    db.commit()
    return {
        "message": f"Imported {len(prepared)} prices from {len(seen)} vendors ({created} new vendors).",
        "quotes": len(prepared), "vendors": len(seen), "created_vendors": created, "errors": [],
    }


@router.get("/designs")
def designs(db: Session = Depends(get_db)):
    return [record(d) for d in db.query(MachineDesign).order_by(MachineDesign.created_at.desc(), MachineDesign.id.desc())]


@router.post("/designs", status_code=201)
def create_design(data: DesignInput, db: Session = Depends(get_db)):
    design = MachineDesign(**data.model_dump())
    db.add(design)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "A design with this name and version already exists") from exc
    return record(design)


@router.get("/designs/{design_id}")
def get_design(design_id: int, db: Session = Depends(get_db)):
    return record(require(db, MachineDesign, design_id))


def detect_units(text: str) -> str | None:
    upper = "".join(text.upper().split())
    for marker, unit in (("SI_UNIT(.MILLI.,.METRE.)", "millimetre"), ("SI_UNIT(.CENTI.,.METRE.)", "centimetre"),
                         ("SI_UNIT($,.METRE.)", "metre"), ("'INCH'", "inch")):
        if marker in upper:
            return unit
    return None


@router.post("/designs/{design_id}/upload")
async def upload_step(design_id: int, stepFile: UploadFile = File(...), db: Session = Depends(get_db)):
    design = require(db, MachineDesign, design_id)
    data = await read_upload(stepFile, (".step", ".stp"), 100 * 1024 * 1024)
    text = data.decode("utf-8", errors="replace")
    if "ISO-10303-21;" not in text[:4096].upper():
        raise HTTPException(400, "Not a STEP ISO-10303-21 exchange file")
    try:
        analysis = parse_step_structure(text)
    except (ValueError, RecursionError) as exc:
        raise HTTPException(422, f"Unable to extract a complete STEP hierarchy: {exc}") from exc
    if analysis["truncated"]:
        raise HTTPException(422, "STEP exceeds the 5000-node limit; the previous BOM was kept")
    if not analysis["tree"] or not analysis["assembly_links"]:
        raise HTTPException(422, "No assembly links found. Export STEP with assembly structure preserved. The previous BOM was kept.")
    analysis.update(
        status="ok", source_file=Path(stepFile.filename).name, units_detected=detect_units(text),
        dimensions_available=False,
        message=f"Assembly structure extracted: {analysis['node_count']} BOM nodes, {analysis['unique_products']} unique products.",
    )
    tree = analysis.pop("tree")

    def validate_tree(nodes, depth=0):
        if depth > 50:
            raise HTTPException(422, "STEP exceeds 50 hierarchy levels; the previous BOM was kept")
        for node in nodes:
            validate_tree(node["children"], depth + 1)

    validate_tree(tree)
    UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)
    stored = f"{uuid4().hex}{Path(stepFile.filename).suffix.lower()}"
    path = UPLOAD_ROOT / stored
    path.write_bytes(data)
    old_file = design.stored_filename
    try:
        analysis.update(geometry_details(path))
        # Manual items below replaced CAD assemblies are retained as top-level items.
        old_ids = {i.id for i in db.query(BomItem).filter(
            BomItem.design_id == design_id, BomItem.source_label.in_(("__STEP__", "__STEP_ROOT__"))
        )}
        for item in db.query(BomItem).filter(BomItem.design_id == design_id, BomItem.parent_id.in_(old_ids)):
            if item.id not in old_ids:
                item.parent_id = None
        db.flush()
        db.query(BomItem).filter(BomItem.id.in_(old_ids)).delete(synchronize_session=False)

        def insert(nodes, parent_id=None):
            for node in nodes:
                item = BomItem(
                    design_id=design_id, parent_id=parent_id, name=node["name"][:180],
                    part_number=(node["part_number"] or "")[:120] or None,
                    item_type=node["item_type"], quantity=node["quantity"], material=node["material"],
                    source_label="__STEP_ROOT__" if parent_id is None else "__STEP__",
                )
                db.add(item)
                db.flush()
                insert(node["children"], item.id)

        insert(tree)
        design.original_filename = Path(stepFile.filename).name
        design.stored_filename = stored
        design.file_status = "uploaded"
        design.analysis_status = "completed"
        design.analysis = analysis
        auto_assign(db, design_id)
        result = load_bom(db, design_id)
        db.commit()
    except (IntegrityError, OSError, HTTPException, ValueError, RuntimeError):
        db.rollback()
        path.unlink(missing_ok=True)
        logger.exception("STEP import failed for design %s", design_id)
        raise
    if old_file:
        (UPLOAD_ROOT / old_file).unlink(missing_ok=True)
    summary = result["summary"]
    return {
        "design_id": design_id, "analysis": analysis, "bom_nodes_created": analysis["node_count"],
        "summary": summary,
        "message": f"{analysis['message']} {summary['priced_lines']} of {summary['purchased_lines']} purchased lines matched to vendor prices.",
    }


@router.get("/designs/{design_id}/bom")
def get_bom(design_id: int, db: Session = Depends(get_db)):
    return load_bom(db, design_id)


@router.post("/designs/{design_id}/bom", status_code=201)
def add_item(design_id: int, data: ItemInput, db: Session = Depends(get_db)):
    require(db, MachineDesign, design_id)
    if data.parent_id is not None:
        parent = require(db, BomItem, data.parent_id)
        if parent.design_id != design_id:
            raise HTTPException(400, "Parent item must belong to this design")
        if next(i for i in load_bom(db, design_id)["items"] if i["id"] == parent.id)["level"] >= 50:
            raise HTTPException(422, "BOM hierarchy cannot exceed 50 levels")
        parent.item_type = "assembly"
    item = BomItem(design_id=design_id, **data.model_dump())
    db.add(item)
    db.flush()
    auto_assign(db, design_id)
    db.commit()
    return record(item)


@router.get("/bom-items/{item_id}")
def item_detail(item_id: int, db: Session = Depends(get_db)):
    original = require(db, BomItem, item_id)
    items = load_bom(db, original.design_id)["items"]
    by_id = {i["id"]: i for i in items}
    item = by_id[item_id]
    path, current = [], item
    while current["parent_id"]:
        current = by_id[current["parent_id"]]
        path.insert(0, {key: current[key] for key in ("id", "name", "part_number")})
    quotes, used = [], []
    if item["part_number"]:
        for quote, vendor in quote_rows(db, item["part_number"]):
            quotes.append({
                **record(quote), **{key: value for key, value in supplier(db, vendor).items() if key != "id"},
                "vendor_name": vendor.company_name, "selected": vendor.vendor_id == item["selected_vendor_id"],
            })
        for design in db.query(MachineDesign).filter(
            MachineDesign.id.in_(select(BomItem.design_id).where(BomItem.part_number == item["part_number"]))
        ):
            matched = [i for i in load_bom(db, design.id)["items"] if i["part_number"] == item["part_number"]]
            used.append({"design_id": design.id, "design_name": design.name, "version": design.version,
                         "quantity": sum(i["total_qty"] for i in matched)})
    return {"item": item, "path": path, "children": [i for i in items if i["parent_id"] == item_id],
            "quotes": quotes, "where_used": used}


@router.put("/bom-items/{item_id}/vendor")
def select_vendor(item_id: int, data: VendorSelection, db: Session = Depends(get_db)):
    item = require(db, BomItem, item_id)
    if data.vendor_id:
        vendor = require(db, models.Vendor, data.vendor_id)
        design = require(db, MachineDesign, item.design_id)
        quote = db.query(VendorQuote).filter_by(vendor_id=data.vendor_id, part_number=item.part_number).first()
        if not quote or vendor.status == "Inactive":
            raise HTTPException(400, "This active vendor must have a quote for the part number")
        if quote.currency != design.currency:
            raise HTTPException(400, f"Quote currency must match the design currency ({design.currency}); no exchange rate is assumed")
    item.selected_vendor_id = data.vendor_id or None
    db.commit()
    return {"message": "Vendor updated"}


@router.get("/designs/{design_id}/export.xlsx")
def export_excel(design_id: int, db: Session = Depends(get_db)):
    from .bom_export import workbook

    design = require(db, MachineDesign, design_id)
    data = load_bom(db, design_id)
    vendors = [supplier(db, v) for v in db.query(models.Vendor).order_by(models.Vendor.company_name)]
    numbers = {i["part_number"] for i in data["items"] if i["part_number"]}
    quotes = [{**record(q), "vendor_name": v.company_name, "is_active": v.status != "Inactive"}
              for q, v in quote_rows(db) if q.part_number in numbers]
    output = io.BytesIO()
    workbook(record(design), data, vendors, quotes).save(output)
    output.seek(0)
    import re
    filename = re.sub(r"[^a-zA-Z0-9_-]", "_", f"{design.name}_{design.version}") + "_BOM.xlsx"
    return StreamingResponse(output, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})
