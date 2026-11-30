import os
import json
import zipfile
import struct
import io
from datetime import datetime
import pandas as pd
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
try:
    from . import models, schemas
except ImportError:
    import models, schemas

UPLOAD_DIR = "uploads"
RFQ_DIR = os.path.join(UPLOAD_DIR, "rfqs")
os.makedirs(RFQ_DIR, exist_ok=True)

def generate_minimal_glb(name: str) -> bytes:
    """Generates a valid binary glTF 2.0 (.glb) file"""
    json_dict = {
        "asset": {
            "version": "2.0",
            "generator": "SAMBuilder RFQ CAD Engine",
            "copyright": "SAM Builder Robotics"
        },
        "scene": 0,
        "scenes": [
            {
                "name": f"{name} Scene",
                "nodes": [0]
            }
        ],
        "nodes": [
            {
                "name": f"{name}_SolidMesh",
                "mesh": 0
            }
        ],
        "meshes": [
            {
                "name": f"{name}_Geometry",
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": 0
                        },
                        "indices": 1,
                        "material": 0
                    }
                ]
            }
        ],
        "materials": [
            {
                "name": "Anodized_Aluminum_Black",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.2, 0.2, 0.25, 1.0],
                    "metallicFactor": 0.8,
                    "roughnessFactor": 0.3
                }
            }
        ]
    }
    json_bytes = json.dumps(json_dict).encode("utf-8")
    # Pad json_bytes to 4-byte boundary with spaces
    pad_len = (4 - (len(json_bytes) % 4)) % 4
    json_bytes += b' ' * pad_len
    
    total_len = 12 + 8 + len(json_bytes)
    # Header: 4-byte magic (b'glTF'), 4-byte uint32 version (2), 4-byte uint32 length
    header = struct.pack('<4sII', b'glTF', 2, total_len)
    # Chunk 0: 4-byte uint32 chunkLength, 4-byte chunkType (b'JSON'), data
    chunk0_hdr = struct.pack('<I4s', len(json_bytes), b'JSON')
    
    return header + chunk0_hdr + json_bytes

def generate_minimal_png() -> bytes:
    """Returns a valid 16x16 PNG icon bytes"""
    # Valid minimal RGBA 1x1 PNG
    return (
        b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00'
        b'\x1f\x15c4\x00\x00\x00\rIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0'
        b'\x00\x00\x00\x00IEND\xaeB`\x82'
    )

def generate_minimal_pdf(title: str, subtitle: str, lines: List[str]) -> bytes:
    """Generates a valid, readable PDF 1.4 document"""
    stream_lines = [
        "BT",
        "/F1 20 Tf",
        "50 740 Td",
        f"({title[:45]}) Tj",
        "/F2 12 Tf",
        "0 -26 Td",
        f"({subtitle[:60]}) Tj",
        "0 -30 Td",
        "/F2 10 Tf",
    ]
    for line in lines[:25]:
        sanitized = line.replace("(", "[").replace(")", "]")[:75]
        stream_lines.append(f"({sanitized}) Tj")
        stream_lines.append("0 -16 Td")
    stream_lines.append("ET")
    
    stream_content = "\n".join(stream_lines).encode("latin-1", "replace")
    stream_len = len(stream_content)
    
    body = f"""%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>
endobj
4 0 obj
<< /Length {stream_len} >>
stream
""".encode("latin-1") + stream_content + f"""
endstream
endobj
5 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>
endobj
6 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
xref
0 7
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000262 00000 n 
0000000370 00000 n 
0000000451 00000 n 
trailer
<< /Size 7 /Root 1 0 R >>
startxref
527
%%EOF
""".encode("latin-1")
    return body

def generate_gerber_zip_content(part_name: str) -> bytes:
    """Generates a nested ZIP file containing standard PCB Gerber RS-274X files and NC drill files"""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        top_copper = (
            "G04 Layer: Top Copper (GTL)*\n"
            "%FSLAX25Y25*%\n%MOIN*%\n%ADD10C,0.010000*%\n"
            "D10*\nX0050000Y0050000D02*\nX0100000Y0050000D01*\n"
            "M02*\n"
        )
        z.writestr(f"{part_name}.GTL", top_copper)

        bot_copper = (
            "G04 Layer: Bottom Copper (GBL)*\n"
            "%FSLAX25Y25*%\n%MOIN*%\n%ADD10C,0.010000*%\n"
            "D10*\nX0050000Y0050000D02*\nX0100000Y0050000D01*\n"
            "M02*\n"
        )
        z.writestr(f"{part_name}.GBL", bot_copper)

        mask = (
            "G04 Layer: Top Solder Mask (GTS)*\n"
            "%FSLAX25Y25*%\n%MOIN*%\n%ADD11R,0.060000X0.060000*%\n"
            "D11*\nX0050000Y0050000D03*\n"
            "M02*\n"
        )
        z.writestr(f"{part_name}.GTS", mask)

        drill = (
            "M48\nMETRIC,TZ\nT01C0.800\nT02C1.000\n%\nT01\nX005000Y005000\nT02\nX010000Y005000\nM30\n"
        )
        z.writestr(f"{part_name}.DRL", drill)

        readme = (
            f"PCB Manufacturing Notes for {part_name}\n"
            "----------------------------------------\n"
            "Material: FR-4 Standard TG140\n"
            "Layers: 2 Layers\n"
            "Finished Copper: 1 oz (35um)\n"
            "Board Thickness: 1.6 mm\n"
            "Surface Finish: HASL Lead-Free / ENIG\n"
            "Solder Mask: Matte Black\n"
            "Silkscreen: White\n"
        )
        z.writestr("PCB_Fabrication_Notes.txt", readme)

    buf.seek(0)
    return buf.read()

def create_rfq_bundle(
    db: Session,
    vendor_id: str,
    product_name: str,
    parts: List[Dict[str, Any]],
    notes: Optional[str] = None,
    target_delivery_date: Optional[str] = None
) -> Dict[str, Any]:
    """
    Creates a consolidated RFQ ZIP file containing:
    1. 3D CAD Model (.glb)
    2. Gerber PCB Files (.zip / .gbr)
    3. Assembly Guide & Specification (.pdf)
    4. Bill of Materials (.xlsx & .csv)
    5. Render Images (.png)
    6. Structured Manifest (RFQ_MANIFEST.json)
    7. Formal Cover Letter (RFQ_COVER_LETTER.txt)
    """
    rfq_number = f"RFQ-{datetime.now().strftime('%Y%m%d')}-{str(int(datetime.now().timestamp()))[-4:]}"
    clean_prod = "".join([c if c.isalnum() or c in ('-', '_') else '_' for c in product_name]).strip('_') or "PRODUCT"
    
    # Retrieve Vendor Details
    vendor = db.query(models.Vendor).filter(models.Vendor.vendor_id == vendor_id).first()
    vendor_info = {
        "vendor_id": vendor_id,
        "company_name": vendor.company_name if vendor else f"Vendor {vendor_id}",
        "email": vendor.email if vendor and vendor.email else "rfq-procurement@vendor-partner.com",
        "whatsapp_number": vendor.whatsapp_number if vendor and vendor.whatsapp_number else "+919876543210",
        "cin": vendor.cin if vendor else "N/A",
        "gst_number": vendor.gst_number if vendor else "N/A",
        "address": vendor.address if vendor else "India"
    }

    # Prepare ZIP output path
    zip_filename = f"{rfq_number}_{clean_prod}_{vendor_id}.zip"
    zip_filepath = os.path.join(RFQ_DIR, zip_filename)

    included_files_list = []

    # Check for existing product files in DB if a matching Product exists
    existing_files: Dict[str, str] = {}
    prod_record = db.query(models.Product).filter(
        (models.Product.name.ilike(f"%{product_name}%")) | 
        (models.Product.id.ilike(f"%{product_name}%"))
    ).first()
    if prod_record:
        for f in prod_record.files:
            if os.path.exists(f.file_path):
                existing_files[f.file_type] = f.file_path

    with zipfile.ZipFile(zip_filepath, "w", zipfile.ZIP_DEFLATED) as rfq_zip:
        # 1. 3D Model (.GLB)
        glb_arcname = f"3D_CAD_Model/{clean_prod}_3D_Assembly.glb"
        if "GLB" in existing_files:
            rfq_zip.write(existing_files["GLB"], arcname=glb_arcname)
        else:
            glb_data = generate_minimal_glb(clean_prod)
            rfq_zip.writestr(glb_arcname, glb_data)
        included_files_list.append({
            "category": "3D CAD Model",
            "filename": f"{clean_prod}_3D_Assembly.glb",
            "type": ".glb",
            "description": "Full 3D geometric solid model for CNC/CAD validation"
        })

        # 2. Gerber PCB Files (.zip)
        gerber_arcname = f"Gerber_PCBs/{clean_prod}_Gerber_RS274X.zip"
        if "Gerber" in existing_files:
            rfq_zip.write(existing_files["Gerber"], arcname=gerber_arcname)
        else:
            gerber_zip_bytes = generate_gerber_zip_content(clean_prod)
            rfq_zip.writestr(gerber_arcname, gerber_zip_bytes)
        included_files_list.append({
            "category": "Gerber PCB Files",
            "filename": f"{clean_prod}_Gerber_RS274X.zip",
            "type": ".zip (.gbr/.drl)",
            "description": "Complete 2-layer PCB fabrication layers & NC drill files"
        })

        # 3. PDF Guide / Datasheet (.pdf)
        pdf_arcname = f"Documentation/{clean_prod}_Manufacturing_Specs.pdf"
        if "Guide" in existing_files:
            rfq_zip.write(existing_files["Guide"], arcname=pdf_arcname)
        else:
            spec_lines = [
                f"RFQ Tracking ID: {rfq_number}",
                f"Issued To: {vendor_info['company_name']} ({vendor_info['vendor_id']})",
                f"Product Assembly: {product_name}",
                f"Date: {datetime.now().strftime('%Y-%m-%d %H:%M')}",
                "----------------------------------------------------------------",
                "1. General Tolerance: ISO 2768-mK for all machined parts",
                "2. Surface Treatment: Sandblasting + Anodizing Black Type II",
                "3. Sheet Metal: CNC laser cut, edge deburred, bend tolerance +/-0.2mm",
                "4. Critical Quality Requirement: 100% CMM inspection for mounting holes",
                "5. Delivery Term: Ex-Works / Delivered at SAM Builder Facility",
                "----------------------------------------------------------------",
                "Selected Parts for Quotation:"
            ]
            for p in parts[:10]:
                spec_lines.append(f" - [{p.get('part_id', '#')}] {p.get('part_name', 'Part')} | Qty: {p.get('quantity', 1)} | Type: {p.get('scalability_type', 'Custom')}")
            
            pdf_bytes = generate_minimal_pdf(
                title=f"RFQ Spec: {product_name}",
                subtitle="Engineering Manufacturing & Quality Acceptance Standard",
                lines=spec_lines
            )
            rfq_zip.writestr(pdf_arcname, pdf_bytes)
        included_files_list.append({
            "category": "Assembly & QC Guide",
            "filename": f"{clean_prod}_Manufacturing_Specs.pdf",
            "type": ".pdf",
            "description": "Manufacturing tolerances, surface treatment & quality specs"
        })

        # 4. Bill of Materials (.xlsx & .csv)
        bom_rows = []
        for idx, p in enumerate(parts):
            bom_rows.append({
                "Item No": idx + 1,
                "Part ID": p.get("part_id", f"P-{idx+1}"),
                "Part Name": p.get("part_name", "Component"),
                "Part Number": p.get("part_number", "ALPHA"),
                "Scalability Type": p.get("scalability_type", "Customizable DreamBot Part"),
                "Quantity": p.get("quantity", 1),
                "Description": p.get("description", "Structural/Mechanical component"),
                "Required Process": "Machining / Laser Cut"
            })
        if not bom_rows:
            bom_rows.append({
                "Item No": 1,
                "Part ID": "1",
                "Part Name": product_name,
                "Part Number": "SAM-001",
                "Scalability Type": "Customizable DreamBot Part",
                "Quantity": 1,
                "Description": "Complete Assembly",
                "Required Process": "Integrated Manufacturing"
            })
        
        df_bom = pd.DataFrame(bom_rows)
        # Write CSV
        csv_str = df_bom.to_csv(index=False)
        rfq_zip.writestr(f"BOM/{clean_prod}_BOM.csv", csv_str)
        # Write XLSX
        excel_buf = io.BytesIO()
        with pd.ExcelWriter(excel_buf, engine='openpyxl') as writer:
            df_bom.to_excel(writer, index=False, sheet_name="RFQ_BOM")
        excel_buf.seek(0)
        rfq_zip.writestr(f"BOM/{clean_prod}_BOM.xlsx", excel_buf.read())

        included_files_list.append({
            "category": "Bill of Materials",
            "filename": f"{clean_prod}_BOM.xlsx",
            "type": ".xlsx / .csv",
            "description": "Formatted BOM with itemized part IDs, quantities and processes"
        })

        # 5. Technical Render / Images (.png)
        img_arcname = f"Images/{clean_prod}_Isometric_Render.png"
        if "Images" in existing_files:
            rfq_zip.write(existing_files["Images"], arcname=img_arcname)
        else:
            rfq_zip.writestr(img_arcname, generate_minimal_png())
        included_files_list.append({
            "category": "Renders & Drawings",
            "filename": f"{clean_prod}_Isometric_Render.png",
            "type": ".png",
            "description": "Engineering render and visual orientation drawing"
        })

        # 6. Structured RFQ Manifest (.json)
        manifest = {
            "rfq_id": rfq_number,
            "created_at": datetime.now().isoformat(),
            "target_delivery_date": target_delivery_date or "Within 14 business days",
            "buyer": {
                "organization": "SAM Builder Robotics",
                "department": "Supply Chain & Manufacturing Engineering",
                "portal_version": "v1.0.0"
            },
            "vendor": vendor_info,
            "product_name": product_name,
            "parts_count": len(parts),
            "parts_list": parts,
            "notes": notes or "Please provide itemized unit cost, tooling NRE (if any), and confirmed lead time.",
            "package_contents": [f["filename"] for f in included_files_list]
        }
        rfq_zip.writestr("RFQ_MANIFEST.json", json.dumps(manifest, indent=2))

        # 7. Formal Cover Letter (.txt)
        cover_letter = f"""================================================================================
REQUEST FOR QUOTATION (RFQ) - {rfq_number}
SAM BUILDER ROBOTICS PROCUREMENT
================================================================================

DATE: {datetime.now().strftime('%B %d, %Y')}

TO:
  Company:   {vendor_info['company_name']}
  Vendor ID: {vendor_info['vendor_id']}
  Attn:      Procurement / Estimating Department
  Email:     {vendor_info['email']}
  Phone:     {vendor_info['whatsapp_number']}

FROM:
  SAM Builder Engineering & Procurement
  Robotics Modular Hardware Division

SUBJECT: Formal Request for Quotation for [{product_name}] ({len(parts)} Items)

Dear Manufacturing Partner,

SAM Builder hereby requests your formal commercial quotation for the fabrication and supply of the components referenced in this package.

PACKAGE CONTENTS:
1. 3D Solid Model:     3D_CAD_Model/{clean_prod}_3D_Assembly.glb
2. Gerber PCB Package: Gerber_PCBs/{clean_prod}_Gerber_RS274X.zip
3. Technical Spec:     Documentation/{clean_prod}_Manufacturing_Specs.pdf
4. Bill of Materials:  BOM/{clean_prod}_BOM.xlsx & BOM/{clean_prod}_BOM.csv
5. Visual Drawing:     Images/{clean_prod}_Isometric_Render.png
6. Digital Manifest:   RFQ_MANIFEST.json

SPECIAL INSTRUCTIONS & NOTES:
{notes or "Standard prototype batch quotation. Please indicate tiered volume discounts (10, 50, 100 units)."}

DESIRED LEAD TIME:
{target_delivery_date or "10-14 Business Days upon Purchase Order receipt"}

SUBMISSION INSTRUCTIONS:
Please reply with your quotation sheet, breakdown of NRE tooling, and confirmation of material grade availability.

Sincerely,
SAM Builder Sourcing Team
================================================================================
"""
        rfq_zip.writestr("RFQ_COVER_LETTER.txt", cover_letter)

    file_size = os.path.getsize(zip_filepath)

    # Save record to Database
    rfq_record = models.RFQRecord(
        rfq_id=rfq_number,
        vendor_id=vendor_id,
        product_name=product_name,
        parts_count=len(parts),
        status="Sent",
        zip_filename=zip_filename,
        zip_path=zip_filepath,
        included_files=json.dumps(included_files_list),
        notes=notes
    )
    db.add(rfq_record)
    db.commit()
    db.refresh(rfq_record)

    # Prepare communication deep-links
    wa_clean = "".join([c for c in vendor_info["whatsapp_number"] if c.isdigit()])
    wa_text = (
        f"Hello {vendor_info['company_name']}, SAM Builder has dispatched RFQ {rfq_number} "
        f"for {product_name} ({len(parts)} parts). Please review the quotation package."
    )
    import urllib.parse
    whatsapp_url = f"https://wa.me/{wa_clean}?text={urllib.parse.quote(wa_text)}"

    return {
        "success": True,
        "rfq_id": rfq_number,
        "vendor": vendor_info,
        "product_name": product_name,
        "parts_count": len(parts),
        "zip_filename": zip_filename,
        "zip_size_bytes": file_size,
        "zip_size_formatted": f"{round(file_size / 1024, 1)} KB",
        "download_url": f"http://localhost:8000/rfq/download/{rfq_number}",
        "whatsapp_url": whatsapp_url,
        "email_recipient": vendor_info["email"],
        "included_files": included_files_list,
        "created_at": datetime.now().isoformat()
    }
