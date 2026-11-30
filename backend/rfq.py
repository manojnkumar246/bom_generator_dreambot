import csv
import io
import json
import os
import re
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import quote

from fastapi import HTTPException
from openpyxl import Workbook
from sqlalchemy.orm import Session

from . import models

UPLOAD_DIR = os.environ.get("PRODUCT_UPLOAD_DIR", os.environ.get("UPLOAD_DIR", "uploads"))
RFQ_DIR = os.environ.get("RFQ_DIR", os.path.join(UPLOAD_DIR, "rfqs"))


def _safe_text(value: Any) -> str:
    text = "" if value is None else str(value)
    if text.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + text
    return text


def _original_filename(file_path: str) -> str:
    stored_name = Path(file_path).name
    return stored_name[33:] if re.match(r"^[0-9a-f]{32}_", stored_name) else stored_name


def _resolve_product_file(file_record: models.ProductFile, product_id: str) -> Path:
    path = Path(file_record.file_path).resolve()
    root = Path(UPLOAD_DIR).resolve()
    product_root = (root / product_id).resolve()
    try:
        if os.path.commonpath((str(product_root), str(path))) != str(product_root) or path.parent != product_root:
            raise HTTPException(status_code=422, detail="A selected product file is outside its product directory")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="A selected product file has an invalid path") from exc
    if not path.is_file():
        raise HTTPException(status_code=422, detail=f"Selected product file is missing: {_original_filename(file_record.file_path)}")
    return path


def _build_bom(parts: List[Dict[str, Any]]) -> tuple[bytes, bytes]:
    headers = ["Item No", "Part ID", "Part Name", "Part Number", "Quantity", "Description", "Scalability Type"]
    csv_buffer = io.StringIO(newline="")
    csv_writer = csv.writer(csv_buffer)
    csv_writer.writerow(headers)
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "RFQ_BOM"
    worksheet.append(headers)
    for cell in worksheet[1]:
        cell.data_type = "s"
    for index, part in enumerate(parts, start=1):
        row = [
            index,
            _safe_text(part.get("part_id")),
            _safe_text(part.get("part_name")),
            _safe_text(part.get("part_number")),
            part["quantity"],
            _safe_text(part.get("description")),
            _safe_text(part.get("scalability_type")),
        ]
        csv_writer.writerow(row)
        worksheet.append(row)
        for column, value in enumerate(row, start=1):
            if isinstance(value, str):
                worksheet.cell(row=worksheet.max_row, column=column).data_type = "s"
    xlsx_buffer = io.BytesIO()
    workbook.save(xlsx_buffer)
    return csv_buffer.getvalue().encode("utf-8-sig"), xlsx_buffer.getvalue()


def _selected_parts(db: Session, requested_parts: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    result = []
    seen = set()
    for requested in requested_parts:
        part_id = requested.get("part_id")
        quantity = requested.get("quantity")
        if not isinstance(part_id, str) or not part_id.strip():
            raise HTTPException(status_code=422, detail="Each selected RFQ part must have a part_id")
        if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity <= 0:
            raise HTTPException(status_code=422, detail="Part quantities must be positive integers")
        if part_id in seen:
            raise HTTPException(status_code=422, detail=f"Duplicate selected part_id: {part_id}")
        seen.add(part_id)
        part = db.query(models.Part).filter_by(part_id=part_id).first()
        if part is None:
            raise HTTPException(status_code=404, detail=f"Selected part not found: {part_id}")
        result.append({
            "part_id": part.part_id,
            "part_name": part.part_name,
            "part_number": part.part_number,
            "description": part.description,
            "scalability_type": part.scalability_type,
            "quantity": quantity,
        })
    return result


def create_rfq_bundle(
    db: Session,
    vendor_id: str,
    product_name: Optional[str],
    parts: List[Dict[str, Any]],
    notes: Optional[str] = None,
    target_delivery_date: Optional[str] = None,
    product_id: Optional[str] = None,
    batch_quantity: int = 1,
) -> Dict[str, Any]:
    vendor = db.query(models.Vendor).filter_by(vendor_id=vendor_id).first()
    if vendor is None:
        raise HTTPException(status_code=404, detail="Vendor not found")
    if (vendor.status or "").strip().casefold() != "active":
        raise HTTPException(status_code=422, detail="RFQ vendor must be active")

    selected_parts = _selected_parts(db, parts or [])
    product = None
    product_files = []
    if product_id:
        product = db.query(models.Product).filter_by(id=product_id).first()
        if product is None:
            raise HTTPException(status_code=404, detail="Product not found")
        product_files = list(product.files)
        for file_record in product_files:
            _resolve_product_file(file_record, product.id)

    title = (product_name or "").strip() or (product.name if product is not None else "")
    if not title:
        raise HTTPException(status_code=422, detail="A nonblank product title is required")
    if not selected_parts and not product_files:
        raise HTTPException(status_code=422, detail="Select existing parts or a product with uploaded files")

    created = datetime.now(timezone.utc)
    rfq_id = f"RFQ-{created.strftime('%Y%m%d')}-{uuid.uuid4().hex[:12].upper()}"
    clean_title = re.sub(r"[^A-Za-z0-9_-]+", "_", title).strip("_")[:80] or "PRODUCT"
    zip_filename = f"{rfq_id}_{clean_title}.zip"
    output_dir = Path(RFQ_DIR)
    output_dir.mkdir(parents=True, exist_ok=True)
    final_path = output_dir / zip_filename
    temp_path = output_dir / f".{rfq_id}.tmp"

    vendor_info = {
        "vendor_id": vendor.vendor_id,
        "company_name": vendor.company_name,
        "email": vendor.email,
        "whatsapp_number": vendor.whatsapp_number,
        "cin": vendor.cin,
        "gst_number": vendor.gst_number,
        "address": vendor.address,
        "status": vendor.status,
    }

    included_files = []
    present_categories = set()
    try:
        with zipfile.ZipFile(temp_path, "w", zipfile.ZIP_DEFLATED) as bundle:
            for index, file_record in enumerate(product_files, start=1):
                source_path = _resolve_product_file(file_record, product.id)
                filename = _original_filename(file_record.file_path)
                category = file_record.file_type
                archive_path = f"Product_Files/{category}/{index:03d}_{filename}"
                bundle.write(source_path, arcname=archive_path)
                present_categories.add(category)
                included_files.append({
                    "category": category,
                    "filename": filename,
                    "archive_path": archive_path,
                    "source": "uploaded",
                })

            if selected_parts:
                csv_bytes, xlsx_bytes = _build_bom(selected_parts)
                for filename, data in ((f"{clean_title}_BOM.csv", csv_bytes), (f"{clean_title}_BOM.xlsx", xlsx_bytes)):
                    archive_path = f"BOM/{filename}"
                    bundle.writestr(archive_path, data)
                    included_files.append({
                        "category": "BOM",
                        "filename": filename,
                        "archive_path": archive_path,
                        "source": "generated from selected parts",
                    })
                present_categories.add("BOM")

            missing_files = sorted({"GLB", "Guide", "BOM", "Gerber", "Images"} - present_categories)
            package_files = included_files + [
                {"category": "Manifest", "filename": "RFQ_MANIFEST.json", "archive_path": "RFQ_MANIFEST.json", "source": "generated"},
                {"category": "Cover letter", "filename": "RFQ_COVER_LETTER.txt", "archive_path": "RFQ_COVER_LETTER.txt", "source": "generated"},
            ]
            manifest = {
                "rfq_id": rfq_id,
                "created_at": created.isoformat(),
                "vendor": vendor_info,
                "product_id": product.id if product else None,
                "product_name": title,
                "parts_count": len(selected_parts),
                "batch_quantity": batch_quantity,
                "parts": selected_parts,
                "notes": notes,
                "target_delivery_date": target_delivery_date,
                "included_files": package_files,
                "missing_optional_categories": missing_files,
            }
            bundle.writestr("RFQ_MANIFEST.json", json.dumps(manifest, indent=2, ensure_ascii=False))

            content_lines = [
                f"RFQ {rfq_id}",
                f"Prepared: {created.isoformat()}",
                f"Vendor: {vendor.company_name} ({vendor.vendor_id})",
                f"Product: {title}",
                f"Selected part lines: {len(selected_parts)}",
                f"Production batch quantity: {batch_quantity}",
                "",
                "Included files:",
            ]
            content_lines.extend(f"- {item['archive_path']}" for item in package_files)
            content_lines.extend([
                "",
                "Missing optional categories: " + (", ".join(missing_files) if missing_files else "None"),
                "",
                "This RFQ package is prepared for manual delivery. No message was sent.",
                "Attach the downloaded ZIP to your email or WhatsApp draft before sending.",
            ])
            if notes:
                content_lines.extend(["", "Notes supplied:", notes])
            if target_delivery_date:
                content_lines.extend(["", f"Requested delivery date: {target_delivery_date}"])
            bundle.writestr("RFQ_COVER_LETTER.txt", "\n".join(content_lines) + "\n")

        os.replace(temp_path, final_path)
        record = models.RFQRecord(
            rfq_id=rfq_id,
            vendor_id=vendor.vendor_id,
            product_name=title,
            parts_count=len(selected_parts),
            status="Prepared",
            zip_filename=zip_filename,
            zip_path=str(final_path.resolve()),
            included_files=json.dumps(package_files, ensure_ascii=False),
            notes=notes,
            created_at=created,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
    except HTTPException:
        db.rollback()
        temp_path.unlink(missing_ok=True)
        final_path.unlink(missing_ok=True)
        raise
    except Exception as exc:
        db.rollback()
        temp_path.unlink(missing_ok=True)
        final_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="RFQ package could not be prepared") from exc

    email_url = None
    if vendor.email and re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", vendor.email.strip()):
        subject = f"RFQ {rfq_id} - {title}"
        body = f"Please review RFQ {rfq_id} for {title}. Download and attach the prepared ZIP package before sending."
        email_url = f"mailto:{quote(vendor.email.strip(), safe='@')}?subject={quote(subject)}&body={quote(body)}"
    whatsapp_url = None
    phone = (vendor.whatsapp_number or "").strip()
    digits = re.sub(r"\D", "", phone)
    if re.fullmatch(r"\+?[0-9\s().-]+", phone) and digits.startswith(tuple("123456789")) and 8 <= len(digits) <= 15:
        message = f"RFQ {rfq_id} for {title} is prepared. Please attach the downloaded ZIP before sending."
        whatsapp_url = f"https://wa.me/{digits}?text={quote(message)}"

    size_bytes = final_path.stat().st_size
    return {
        "success": True,
        "rfq_id": rfq_id,
        "vendor": vendor_info,
        "product_id": product.id if product else None,
        "product_name": title,
        "parts_count": len(selected_parts),
        "status": "Prepared",
        "delivery_status": "Not sent",
        "zip_filename": zip_filename,
        "zip_size_bytes": size_bytes,
        "zip_size_formatted": f"{round(size_bytes / 1024, 1)} KB",
        "download_url": f"/rfq/download/{rfq_id}",
        "email_url": email_url,
        "whatsapp_url": whatsapp_url,
        "email_recipient": vendor.email,
        "included_files": package_files,
        "missing_files": missing_files,
        "created_at": created.isoformat(),
    }
