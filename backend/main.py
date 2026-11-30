import csv
import io
import json
import os
import re
import struct
import uuid
import zipfile
from contextlib import asynccontextmanager
from itertools import islice
from pathlib import Path
from typing import List, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import models, rfq, schemas
from .bom import router as bom_router
from .sam_sizer import router as sam_sizer_router
from .database import engine, get_db

models.Base.metadata.create_all(bind=engine)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        yield
    finally:
        engine.dispose()


app = FastAPI(title="Scaler Tool API", lifespan=lifespan)
app.include_router(bom_router)
app.include_router(sam_sizer_router)

_cors_origins = [
    "http://localhost:3000", "http://127.0.0.1:3000",
    "http://localhost:5173", "http://127.0.0.1:5173",
]
_cors_origins.extend(
    origin.strip() for origin in os.environ.get("CORS_ALLOWED_ORIGINS", "").split(",")
    if origin.strip() and origin.strip() != "*"
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(_cors_origins)),
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = os.environ.get("PRODUCT_UPLOAD_DIR", os.environ.get("UPLOAD_DIR", "uploads"))
MAX_FILE_SIZE = 100 * 1024 * 1024
MAX_VENDOR_CSV_SIZE = 2 * 1024 * 1024
MAX_VENDOR_CSV_ROWS = 20_000
FILE_CATEGORIES = {"GLB", "Guide", "BOM", "Gerber", "Images"}
_SAFE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")


def _validate_id(value: Optional[str], label: str) -> str:
    if value is None or not _SAFE_ID.fullmatch(value):
        raise HTTPException(status_code=422, detail=f"Invalid {label}")
    return value


def _validate_part_refs(part: schemas.PartBase, db: Session) -> None:
    _validate_id(part.part_id, "part_id")
    if part.vendor_id and not db.query(models.Vendor).filter_by(vendor_id=part.vendor_id).first():
        raise HTTPException(status_code=422, detail=f"Unknown vendor_id: {part.vendor_id}")
    if part.required_service_id and not db.query(models.Service).filter_by(service_id=part.required_service_id).first():
        raise HTTPException(status_code=422, detail=f"Unknown required_service_id: {part.required_service_id}")


def _part_values(part: schemas.PartCreate) -> dict:
    return part.model_dump(exclude={"products"})


def _commit_or_conflict(db: Session, message: str) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail=message) from exc


@app.get("/parts", response_model=List[schemas.Part])
def get_parts(db: Session = Depends(get_db)):
    return db.query(models.Part).all()


@app.get("/parts/{part_id}", response_model=schemas.Part)
def get_part(part_id: str, db: Session = Depends(get_db)):
    part = db.query(models.Part).filter(models.Part.part_id == part_id).first()
    if not part:
        raise HTTPException(status_code=404, detail="Part not found")
    return part


@app.post("/parts", response_model=schemas.Part)
def create_part(part: schemas.PartCreate, db: Session = Depends(get_db)):
    _validate_part_refs(part, db)
    if db.query(models.Part).filter_by(part_id=part.part_id).first():
        raise HTTPException(status_code=409, detail="Part already exists")
    db_part = models.Part(**_part_values(part))
    db.add(db_part)
    for product_name in part.products or []:
        db_part.usages.append(models.PartUsage(product_name=product_name))
    _commit_or_conflict(db, "Part already exists")
    db.refresh(db_part)
    return db_part


@app.post("/parts/bootstrap", response_model=List[schemas.Part])
def bootstrap_parts(parts: List[schemas.PartCreate], db: Session = Depends(get_db)):
    existing = db.query(models.Part).all()
    if existing:
        return existing
    ids = [part.part_id for part in parts]
    if len(ids) != len(set(ids)):
        raise HTTPException(status_code=409, detail="Duplicate part_id in bootstrap payload")
    for part in parts:
        _validate_part_refs(part, db)
    try:
        for part in parts:
            db_part = models.Part(**_part_values(part))
            db.add(db_part)
            for product_name in part.products or []:
                db_part.usages.append(models.PartUsage(product_name=product_name))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        existing = db.query(models.Part).all()
        if existing:
            return existing
        raise HTTPException(status_code=409, detail="Bootstrap conflicts with existing parts") from exc
    return db.query(models.Part).all()


@app.put("/parts/{part_id}", response_model=schemas.Part)
def update_part(part_id: str, part: schemas.PartBase, db: Session = Depends(get_db)):
    _validate_id(part_id, "part_id")
    if part.part_id != part_id:
        raise HTTPException(status_code=409, detail="Path part_id must match body part_id")
    _validate_part_refs(part, db)
    db_part = db.query(models.Part).filter(models.Part.part_id == part_id).first()
    if not db_part:
        raise HTTPException(status_code=404, detail="Part not found")
    for key, value in part.model_dump(exclude_unset=True).items():
        setattr(db_part, key, value)
    _commit_or_conflict(db, "Part update conflicts with existing data")
    db.refresh(db_part)
    return db_part


@app.get("/vendors", response_model=List[schemas.Vendor])
def get_vendors(db: Session = Depends(get_db)):
    return db.query(models.Vendor).all()


@app.get("/vendors/{vendor_id}", response_model=schemas.Vendor)
def get_vendor(vendor_id: str, db: Session = Depends(get_db)):
    vendor = db.query(models.Vendor).filter(models.Vendor.vendor_id == vendor_id).first()
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")
    return vendor


def _vendor_services(db: Session, service_ids: List[str]) -> List[models.Service]:
    services = []
    for service_id in service_ids:
        service = db.query(models.Service).filter_by(service_id=service_id).first()
        if not service:
            raise HTTPException(status_code=422, detail=f"Unknown service_id: {service_id}")
        if service not in services:
            services.append(service)
    return services


@app.post("/vendors", response_model=schemas.Vendor)
def create_vendor(vendor: schemas.VendorCreate, db: Session = Depends(get_db)):
    _validate_id(vendor.vendor_id, "vendor_id")
    if db.query(models.Vendor).filter_by(vendor_id=vendor.vendor_id).first():
        raise HTTPException(status_code=409, detail="Vendor already exists")
    services = _vendor_services(db, vendor.services or [])
    db_vendor = models.Vendor(**vendor.model_dump(exclude={"services"}))
    db_vendor.services = services
    db.add(db_vendor)
    _commit_or_conflict(db, "Vendor already exists")
    db.refresh(db_vendor)
    return db_vendor


@app.get("/services", response_model=List[schemas.Service])
def get_services(db: Session = Depends(get_db)):
    return db.query(models.Service).all()


@app.post("/services", response_model=schemas.Service)
def create_service(service: schemas.ServiceCreate, db: Session = Depends(get_db)):
    _validate_id(service.service_id, "service_id")
    if db.query(models.Service).filter_by(service_id=service.service_id).first():
        raise HTTPException(status_code=409, detail="Service already exists")
    db_service = models.Service(**service.model_dump())
    db.add(db_service)
    _commit_or_conflict(db, "Service already exists")
    db.refresh(db_service)
    return db_service


@app.post("/import/bom", response_model=List[schemas.Part])
def import_bom(parts: List[schemas.PartCreate], db: Session = Depends(get_db)):
    ids = [part.part_id for part in parts]
    if len(ids) != len(set(ids)):
        raise HTTPException(status_code=409, detail="Duplicate part_id in import")
    for part in parts:
        _validate_part_refs(part, db)
        if db.query(models.Part).filter_by(part_id=part.part_id).first():
            raise HTTPException(status_code=409, detail=f"Part already exists: {part.part_id}")
    try:
        for part in parts:
            db_part = models.Part(**_part_values(part))
            db.add(db_part)
            for product_name in part.products or []:
                db_part.usages.append(models.PartUsage(product_name=product_name))
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="BOM import conflicts with existing parts") from exc
    return db.query(models.Part).filter(models.Part.part_id.in_(ids)).all() if ids else []


@app.post("/import/vendors")
async def import_vendors(file: UploadFile = File(...), db: Session = Depends(get_db)):
    raw = await file.read(MAX_VENDOR_CSV_SIZE + 1)
    if len(raw) > MAX_VENDOR_CSV_SIZE:
        raise HTTPException(status_code=413, detail="Vendor CSV must be no larger than 2 MB")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=422, detail="Vendor CSV must be UTF-8 encoded") from exc
    reader = csv.DictReader(io.StringIO(text, newline=""), strict=True)
    if not reader.fieldnames:
        raise HTTPException(status_code=422, detail="CSV header is required")
    normalized_headers = {header.strip().casefold(): header for header in reader.fieldnames if header}
    if len(normalized_headers) != len(reader.fieldnames) or "" in normalized_headers:
        raise HTTPException(status_code=422, detail="CSV headers must be nonblank and unique")
    name_header = next((normalized_headers[key] for key in ("company_name", "vendor_name", "name") if key in normalized_headers), None)
    if not name_header:
        raise HTTPException(status_code=422, detail="Required CSV column: company_name (or vendor_name/name)")

    rows = []
    errors = []
    try:
        csv_rows = list(islice(reader, MAX_VENDOR_CSV_ROWS + 1))
    except csv.Error as exc:
        raise HTTPException(status_code=422, detail=f"Invalid CSV: {exc}") from exc
    for row_number, row in enumerate(csv_rows, start=2):
        if row_number - 1 > MAX_VENDOR_CSV_ROWS:
            raise HTTPException(status_code=413, detail="Vendor CSV must not exceed 20,000 rows")
        if not any((value or "").strip() for value in row.values() if isinstance(value, str)):
            continue
        values = {key.strip().casefold(): (row.get(source) or "").strip() for key, source in normalized_headers.items()}
        company = values.get(name_header.strip().casefold(), "")
        if not company:
            errors.append({"row": row_number, "error": "company_name is required"})
            continue
        if values.get("email") and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", values["email"]):
            errors.append({"row": row_number, "error": "email is invalid"})
        phone = values.get("whatsapp_number")
        if phone and (not re.fullmatch(r"\+?[0-9\s().-]+", phone) or not 8 <= len(re.sub(r"\D", "", phone)) <= 15):
            errors.append({"row": row_number, "error": "whatsapp_number must include a country code and 8-15 digits"})
        if len(company) > 160:
            errors.append({"row": row_number, "error": "company_name cannot exceed 160 characters"})
        if None in row:
            errors.append({"row": row_number, "error": "Too many CSV fields; quote values containing commas"})
        rows.append({
            "row": row_number,
            "company_name": company,
            "vendor_id": values.get("vendor_id") or None,
            "email": values.get("email") or None,
            "whatsapp_number": values.get("whatsapp_number") or None,
            "cin": values.get("cin") or None,
            "gst_number": values.get("gst_number") or None,
            "address": values.get("address") or None,
            "services": [service.strip() for service in values.get("services", "").split(";") if service.strip()],
        })

    known_by_name = {
        vendor.company_name.strip().casefold(): vendor
        for vendor in db.query(models.Vendor).all()
    }
    known_by_id = {vendor.vendor_id: vendor for vendor in db.query(models.Vendor).all()}
    name_ids = {}
    id_names = {}
    for row in rows:
        company_key = row["company_name"].casefold()
        vendor_id = row["vendor_id"]
        existing_name = known_by_name.get(company_key)
        if vendor_id:
            try:
                _validate_id(vendor_id, "vendor_id")
            except HTTPException as exc:
                errors.append({"row": row["row"], "error": exc.detail})
                continue
            existing_id = known_by_id.get(vendor_id)
            if existing_id and existing_id.company_name.strip().casefold() != company_key:
                errors.append({"row": row["row"], "error": f"vendor_id {vendor_id} belongs to another company"})
            if existing_name and existing_name.vendor_id != vendor_id:
                errors.append({"row": row["row"], "error": f"company already exists as vendor_id {existing_name.vendor_id}"})
            if company_key in name_ids and name_ids[company_key] != vendor_id:
                errors.append({"row": row["row"], "error": "duplicate company has conflicting vendor_id values"})
            if vendor_id in id_names and id_names[vendor_id] != company_key:
                errors.append({"row": row["row"], "error": "vendor_id is assigned to multiple companies"})
            name_ids[company_key] = vendor_id
            id_names[vendor_id] = company_key
        elif company_key in name_ids:
            row["vendor_id"] = name_ids[company_key]
        elif existing_name:
            row["vendor_id"] = existing_name.vendor_id
            name_ids[company_key] = existing_name.vendor_id
        else:
            row["vendor_id"] = f"VEN-{uuid.uuid4().hex[:12].upper()}"
            name_ids[company_key] = row["vendor_id"]

    if errors:
        raise HTTPException(status_code=422, detail={"message": "Vendor CSV validation failed", "errors": errors})
    if not rows:
        raise HTTPException(status_code=422, detail="Vendor CSV contains no vendor rows")

    service_by_name = {
        service.service_name.strip().casefold(): service
        for service in db.query(models.Service).all()
    }
    try:
        for row in rows:
            vendor = db.query(models.Vendor).filter_by(vendor_id=row["vendor_id"]).first()
            if vendor is None:
                vendor = models.Vendor(vendor_id=row["vendor_id"], company_name=row["company_name"])
                db.add(vendor)
            else:
                vendor.company_name = row["company_name"]
            for field in ("email", "whatsapp_number", "cin", "gst_number", "address"):
                if row[field] is not None:
                    setattr(vendor, field, row[field])
            for service_name in row["services"]:
                key = service_name.casefold()
                service = service_by_name.get(key)
                if service is None:
                    service = models.Service(service_id=f"SVC-{uuid.uuid4().hex[:12].upper()}", service_name=service_name)
                    db.add(service)
                    service_by_name[key] = service
                if service not in vendor.services:
                    vendor.services.append(service)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Vendor import conflicts with existing records") from exc
    return {"message": f"Imported {len(rows)} vendor row(s).", "imported": len(rows)}


@app.put("/vendors/{vendor_id}", response_model=schemas.Vendor)
def update_vendor(vendor_id: str, vendor: schemas.VendorBase, db: Session = Depends(get_db)):
    if vendor.vendor_id != vendor_id:
        raise HTTPException(status_code=409, detail="Path vendor_id must match body vendor_id")
    db_vendor = db.query(models.Vendor).filter(models.Vendor.vendor_id == vendor_id).first()
    if not db_vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")
    for key, value in vendor.model_dump(exclude_unset=True).items():
        setattr(db_vendor, key, value)
    _commit_or_conflict(db, "Vendor update conflicts with existing data")
    db.refresh(db_vendor)
    return db_vendor


@app.get("/products", response_model=List[schemas.Product])
def get_products(db: Session = Depends(get_db)):
    return db.query(models.Product).all()


@app.post("/products", response_model=schemas.Product)
def create_product(product: schemas.ProductCreate, db: Session = Depends(get_db)):
    _validate_id(product.id, "product id")
    if db.query(models.Product).filter_by(id=product.id).first():
        raise HTTPException(status_code=409, detail="Product already exists")
    db_product = models.Product(**product.model_dump())
    db.add(db_product)
    _commit_or_conflict(db, "Product already exists")
    db.refresh(db_product)
    return db_product


def _upload_root() -> Path:
    return Path(UPLOAD_DIR).resolve()


def _clean_filename(client_name: Optional[str]) -> str:
    if not client_name or any(ord(char) < 32 for char in client_name):
        raise HTTPException(status_code=422, detail="A valid original filename is required")
    if "/" in client_name or "\\" in client_name:
        raise HTTPException(status_code=422, detail="Invalid filename")
    if any(char in client_name for char in '<>:"|?*') or client_name in {"", ".", ".."} or len(client_name) > 200:
        raise HTTPException(status_code=422, detail="Invalid filename")
    return client_name


def _zip_members(data: bytes, label: str) -> List[str]:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            infos = archive.infolist()
            if not infos or len(infos) > 1000 or sum(info.file_size for info in infos) > 200 * 1024 * 1024:
                raise HTTPException(status_code=422, detail=f"{label} archive exceeds allowed bounds")
            for info in infos:
                path = Path(info.filename.replace("\\", "/"))
                if path.is_absolute() or ".." in path.parts:
                    raise HTTPException(status_code=422, detail=f"{label} archive contains an unsafe path")
            return [info.filename.lower() for info in infos if not info.is_dir()]
    except zipfile.BadZipFile as exc:
        raise HTTPException(status_code=422, detail=f"{label} must be a valid ZIP archive") from exc


def _validate_file_content(category: str, filename: str, data: bytes) -> None:
    extension = Path(filename).suffix.lower()
    allowed = {
        "GLB": {".glb"},
        "Guide": {".pdf", ".doc", ".docx"},
        "BOM": {".csv", ".xlsx"},
        "Gerber": {".zip"},
        "Images": {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp"},
    }
    if extension not in allowed[category]:
        raise HTTPException(status_code=422, detail=f"{category} does not accept {extension or 'extensionless'} files")
    if category == "GLB":
        if len(data) < 20 or data[:4] != b"glTF":
            raise HTTPException(status_code=422, detail="GLB file signature is invalid")
        version, declared_size = struct.unpack("<II", data[4:12])
        if version != 2 or declared_size != len(data):
            raise HTTPException(status_code=422, detail="GLB header is invalid")
        offset = 12
        first_chunk_type = None
        while offset < len(data):
            if offset + 8 > len(data):
                raise HTTPException(status_code=422, detail="GLB chunk header is incomplete")
            chunk_size, chunk_type = struct.unpack("<I4s", data[offset:offset + 8])
            offset += 8
            if chunk_size == 0 or offset + chunk_size > len(data):
                raise HTTPException(status_code=422, detail="GLB chunk size is invalid")
            chunk_data = data[offset:offset + chunk_size]
            if first_chunk_type is None:
                first_chunk_type = chunk_type
                try:
                    gltf_json = json.loads(chunk_data.decode("utf-8").rstrip(" \t\r\n"))
                except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                    raise HTTPException(status_code=422, detail="GLB JSON chunk is invalid") from exc
                asset = gltf_json.get("asset") if isinstance(gltf_json, dict) else None
                if chunk_type != b"JSON" or not isinstance(asset, dict) or asset.get("version") != "2.0":
                    raise HTTPException(status_code=422, detail="GLB must contain a glTF 2.0 JSON chunk")
            offset += chunk_size
        if offset != len(data) or first_chunk_type is None:
            raise HTTPException(status_code=422, detail="GLB chunks are invalid")
    elif category == "Guide":
        if extension == ".pdf" and (not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]):
            raise HTTPException(status_code=422, detail="PDF file signature is invalid")
        if extension == ".doc" and not data.startswith(bytes.fromhex("D0CF11E0A1B11AE1")):
            raise HTTPException(status_code=422, detail="DOC file signature is invalid")
        if extension == ".docx":
            members = _zip_members(data, "DOCX")
            if "word/document.xml" not in members:
                raise HTTPException(status_code=422, detail="DOCX document content is missing")
    elif category == "BOM":
        if extension == ".csv":
            try:
                content = data.decode("utf-8-sig")
                if not content.strip():
                    raise ValueError("empty")
                next(csv.reader(io.StringIO(content)))
            except (UnicodeDecodeError, csv.Error, StopIteration, ValueError) as exc:
                raise HTTPException(status_code=422, detail="CSV must be a non-empty UTF-8 file") from exc
        else:
            members = _zip_members(data, "XLSX")
            if "[content_types].xml" not in members or "xl/workbook.xml" not in members:
                raise HTTPException(status_code=422, detail="XLSX workbook content is missing")
    elif category == "Gerber":
        members = _zip_members(data, "Gerber")
        gerber_exts = (".gbr", ".gtl", ".gbl", ".gts", ".gbs", ".gto", ".gbo", ".gko", ".drl", ".ger")
        if not any(name.endswith(gerber_exts) for name in members):
            raise HTTPException(status_code=422, detail="Gerber ZIP must contain a Gerber or drill file")
    elif category == "Images":
        signatures = {
            ".png": data.startswith(b"\x89PNG\r\n\x1a\n"),
            ".jpg": data.startswith(b"\xff\xd8\xff"),
            ".jpeg": data.startswith(b"\xff\xd8\xff"),
            ".gif": data.startswith((b"GIF87a", b"GIF89a")),
            ".webp": len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP",
            ".bmp": data.startswith(b"BM"),
        }
        if not signatures[extension]:
            raise HTTPException(status_code=422, detail="Image file signature is invalid")


async def _read_and_validate_uploads(files: List[UploadFile], file_types: List[str]):
    if len(files) != len(file_types):
        raise HTTPException(status_code=422, detail="Each file must have exactly one corresponding file_type")
    total = 0
    prepared = []
    for upload, raw_category in zip(files, file_types):
        category = raw_category.strip()
        category = {"Image": "Images"}.get(category, category)
        if category not in FILE_CATEGORIES:
            raise HTTPException(status_code=422, detail=f"Unsupported file_type: {raw_category}")
        filename = _clean_filename(upload.filename)
        data = await upload.read(MAX_FILE_SIZE - total + 1)
        total += len(data)
        if total > MAX_FILE_SIZE:
            raise HTTPException(status_code=413, detail="Product upload exceeds 100 MB total")
        _validate_file_content(category, filename, data)
        prepared.append((category, filename, data))
    return prepared


def _persist_files(product: models.Product, prepared, db: Session):
    root = _upload_root()
    product_dir = root / product.id
    saved_paths = []
    created_records = []
    try:
        product_dir.mkdir(parents=True, exist_ok=True)
        for category, filename, data in prepared:
            stored_name = f"{uuid.uuid4().hex}_{filename}"
            full_path = product_dir / stored_name
            with full_path.open("xb") as target:
                target.write(data)
            saved_paths.append(full_path)
            record = models.ProductFile(
                product_id=product.id,
                file_type=category,
                file_path=str(full_path),
            )
            db.add(record)
            created_records.append(record)
        db.flush()
        return saved_paths, created_records
    except Exception:
        db.rollback()
        for path in saved_paths:
            path.unlink(missing_ok=True)
        raise


@app.post("/products/upload", response_model=schemas.Product)
async def upload_product(
    name: str = Form(...),
    description: Optional[str] = Form(None),
    product_id: Optional[str] = Form(None),
    files: List[UploadFile] = File(default=[]),
    file_types: List[str] = Form(default=[]),
    db: Session = Depends(get_db),
):
    clean_name = name.strip()
    if not clean_name or len(clean_name) > 200:
        raise HTTPException(status_code=422, detail="Product name must contain 1-200 characters")
    prepared = await _read_and_validate_uploads(files, file_types)
    product = None
    if product_id:
        _validate_id(product_id, "product_id")
        product = db.query(models.Product).filter_by(id=product_id).first()
        if product is None:
            raise HTTPException(status_code=404, detail="Product not found")
    else:
        product_id = f"PROD-{uuid.uuid4().hex}"
    saved_paths = []
    try:
        if product is None:
            product = models.Product(id=product_id, name=clean_name, description=description)
            db.add(product)
            db.flush()
        else:
            product.name = clean_name
            if description is not None:
                product.description = description
        saved_paths, _ = _persist_files(product, prepared, db)
        db.commit()
        db.refresh(product)
    except HTTPException:
        db.rollback()
        for path in saved_paths:
            path.unlink(missing_ok=True)
        raise
    except Exception as exc:
        db.rollback()
        for path in saved_paths:
            path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Product upload could not be saved") from exc
    return product


@app.post("/products/{product_id}/files", response_model=schemas.ProductFile)
async def upload_product_file(
    product_id: str,
    file_type: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    _validate_id(product_id, "product_id")
    product = db.query(models.Product).filter_by(id=product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    prepared = await _read_and_validate_uploads([file], [file_type])
    saved_paths = []
    try:
        saved_paths, records = _persist_files(product, prepared, db)
        db.commit()
        db.refresh(records[0])
        return records[0]
    except Exception as exc:
        db.rollback()
        for path in saved_paths:
            path.unlink(missing_ok=True)
        if isinstance(exc, HTTPException):
            raise
        raise HTTPException(status_code=500, detail="Product file could not be saved") from exc


@app.get("/products/{product_id}/files/{file_id}")
def download_product_file(product_id: str, file_id: int, db: Session = Depends(get_db)):
    _validate_id(product_id, "product_id")
    record = db.query(models.ProductFile).filter_by(id=file_id, product_id=product_id).first()
    if not record or not os.path.isfile(record.file_path):
        raise HTTPException(status_code=404, detail="Product file not found")
    expected_dir = (_upload_root() / product_id).resolve()
    if Path(record.file_path).resolve().parent != expected_dir:
        raise HTTPException(status_code=404, detail="Product file not found")
    filename = schemas.ProductFile.model_validate(record).filename or Path(record.file_path).name
    return FileResponse(record.file_path, filename=filename)


@app.post("/rfq/send")
def send_rfq_endpoint(rfq_in: schemas.RFQCreate, db: Session = Depends(get_db)):
    return rfq.create_rfq_bundle(
        db=db,
        vendor_id=rfq_in.vendor_id,
        product_name=rfq_in.product_name,
        product_id=rfq_in.product_id,
        parts=[part.model_dump() for part in rfq_in.parts or []],
        notes=rfq_in.notes,
        target_delivery_date=rfq_in.target_delivery_date,
        batch_quantity=rfq_in.batch_quantity,
    )


@app.get("/rfq/download/{rfq_id}")
def download_rfq_package_endpoint(rfq_id: str, db: Session = Depends(get_db)):
    rfq_record = db.query(models.RFQRecord).filter(models.RFQRecord.rfq_id == rfq_id).first()
    if not rfq_record or not os.path.isfile(rfq_record.zip_path):
        raise HTTPException(status_code=404, detail="RFQ package not found or expired")
    return FileResponse(rfq_record.zip_path, media_type="application/zip", filename=rfq_record.zip_filename)


@app.get("/rfq/records")
def get_rfq_records_endpoint(db: Session = Depends(get_db)):
    records = db.query(models.RFQRecord).order_by(models.RFQRecord.created_at.desc()).all()
    results = []
    for record in records:
        vendor = db.query(models.Vendor).filter_by(vendor_id=record.vendor_id).first()
        results.append({
            "rfq_id": record.rfq_id,
            "vendor_id": record.vendor_id,
            "vendor_name": vendor.company_name if vendor else record.vendor_id,
            "vendor_email": vendor.email if vendor else None,
            "product_name": record.product_name,
            "parts_count": record.parts_count,
            "status": record.status,
            "delivery_status": "Not sent",
            "zip_filename": record.zip_filename,
            "download_url": f"/rfq/download/{record.rfq_id}",
            "included_files": record.included_files,
            "created_at": record.created_at.isoformat() if record.created_at else None,
            "notes": record.notes,
        })
    return results
