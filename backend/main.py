from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Form
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from typing import List
import os
import shutil

from . import models, schemas, rfq
from .database import engine, get_db
from .bom import router as bom_router

from fastapi.middleware.cors import CORSMiddleware

models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="Scaler Tool API")
app.include_router(bom_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/parts", response_model=List[schemas.Part])
def get_parts(db: Session = Depends(get_db)):
    parts = db.query(models.Part).all()
    return parts

@app.get("/parts/{part_id}", response_model=schemas.Part)
def get_part(part_id: str, db: Session = Depends(get_db)):
    part = db.query(models.Part).filter(models.Part.part_id == part_id).first()
    if not part:
        raise HTTPException(status_code=404, detail="Part not found")
    return part

@app.post("/parts", response_model=schemas.Part)
def create_part(part: schemas.PartCreate, db: Session = Depends(get_db)):
    db_part = models.Part(**part.dict(exclude={'products'}))
    db.add(db_part)
    db.commit()
    db.refresh(db_part)
    
    for prod in part.products:
        db_usage = models.PartUsage(part_id=db_part.part_id, product_name=prod)
        db.add(db_usage)
    
    db.commit()
    db.refresh(db_part)
    return db_part

@app.put("/parts/{part_id}", response_model=schemas.Part)
def update_part(part_id: str, part: schemas.PartBase, db: Session = Depends(get_db)):
    db_part = db.query(models.Part).filter(models.Part.part_id == part_id).first()
    if not db_part:
        raise HTTPException(status_code=404, detail="Part not found")
    
    for key, value in part.dict(exclude_unset=True).items():
        setattr(db_part, key, value)
    
    db.commit()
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

@app.post("/vendors", response_model=schemas.Vendor)
def create_vendor(vendor: schemas.VendorCreate, db: Session = Depends(get_db)):
    db_vendor = models.Vendor(**vendor.dict(exclude={'services'}))
    
    for s_id in vendor.services:
        db_service = db.query(models.Service).filter(models.Service.service_id == s_id).first()
        if db_service:
            db_vendor.services.append(db_service)
            
    db.add(db_vendor)
    db.commit()
    db.refresh(db_vendor)
    return db_vendor

@app.get("/services", response_model=List[schemas.Service])
def get_services(db: Session = Depends(get_db)):
    return db.query(models.Service).all()

@app.post("/services", response_model=schemas.Service)
def create_service(service: schemas.ServiceCreate, db: Session = Depends(get_db)):
    db_service = models.Service(**service.dict())
    db.add(db_service)
    db.commit()
    db.refresh(db_service)
    return db_service

@app.post("/import/bom")
def import_bom():
    # Implementation for parsing BOM will go here
    return {"message": "BOM import endpoint"}

@app.post("/import/vendors")
def import_vendors():
    # Implementation for vendor import
    return {"message": "Vendor import endpoint"}

@app.put("/vendors/{vendor_id}", response_model=schemas.Vendor)
def update_vendor(vendor_id: str, vendor: schemas.VendorBase, db: Session = Depends(get_db)):
    db_vendor = db.query(models.Vendor).filter(models.Vendor.vendor_id == vendor_id).first()
    if not db_vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")
    
    for key, value in vendor.dict(exclude_unset=True).items():
        setattr(db_vendor, key, value)
        
    db.commit()
    db.refresh(db_vendor)
    return db_vendor

@app.get("/products", response_model=List[schemas.Product])
def get_products(db: Session = Depends(get_db)):
    return db.query(models.Product).all()

@app.post("/products", response_model=schemas.Product)
def create_product(product: schemas.ProductCreate, db: Session = Depends(get_db)):
    db_product = models.Product(**product.dict())
    db.add(db_product)
    db.commit()
    db.refresh(db_product)
    return db_product

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

@app.post("/products/{product_id}/files", response_model=schemas.ProductFile)
def upload_product_file(
    product_id: str, 
    file_type: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db)
):
    product = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
        
    product_dir = os.path.join(UPLOAD_DIR, product_id)
    os.makedirs(product_dir, exist_ok=True)
    
    file_path = os.path.join(product_dir, file.filename)
    
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    db_file = models.ProductFile(
        product_id=product_id,
        file_type=file_type,
        file_path=file_path
    )
    db.add(db_file)
    db.commit()
    db.refresh(db_file)
    return db_file


# ==========================================
# RFQ PACKAGE & VENDOR DISPATCH ENDPOINTS
# ==========================================

@app.post("/rfq/send")
def send_rfq_endpoint(rfq_in: schemas.RFQCreate, db: Session = Depends(get_db)):
    """
    Creates an RFQ ZIP bundle containing GLB, Gerber, PDF, BOM, Images, Manifest & Cover letter,
    stores the RFQ dispatch record in the database, and prepares WhatsApp & Email delivery payloads.
    """
    parts_dicts = [p.dict() for p in rfq_in.parts] if rfq_in.parts else []
    result = rfq.create_rfq_bundle(
        db=db,
        vendor_id=rfq_in.vendor_id,
        product_name=rfq_in.product_name,
        parts=parts_dicts,
        notes=rfq_in.notes,
        target_delivery_date=rfq_in.target_delivery_date
    )
    return result


@app.get("/rfq/download/{rfq_id}")
def download_rfq_package_endpoint(rfq_id: str, db: Session = Depends(get_db)):
    """
    Downloads the consolidated ZIP file for the specified RFQ ID.
    """
    rfq_record = db.query(models.RFQRecord).filter(models.RFQRecord.rfq_id == rfq_id).first()
    if not rfq_record or not os.path.exists(rfq_record.zip_path):
        raise HTTPException(status_code=404, detail="RFQ package not found or expired")
    
    return FileResponse(
        rfq_record.zip_path,
        media_type="application/zip",
        filename=rfq_record.zip_filename
    )


@app.get("/rfq/records")
def get_rfq_records_endpoint(db: Session = Depends(get_db)):
    """
    Retrieves all dispatched RFQ records and their statuses.
    """
    records = db.query(models.RFQRecord).order_by(models.RFQRecord.created_at.desc()).all()
    results = []
    for r in records:
        vendor = db.query(models.Vendor).filter(models.Vendor.vendor_id == r.vendor_id).first()
        results.append({
            "rfq_id": r.rfq_id,
            "vendor_id": r.vendor_id,
            "vendor_name": vendor.company_name if vendor else r.vendor_id,
            "vendor_email": vendor.email if vendor else None,
            "product_name": r.product_name,
            "parts_count": r.parts_count,
            "status": r.status,
            "zip_filename": r.zip_filename,
            "download_url": f"/rfq/download/{r.rfq_id}",
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "notes": r.notes
        })
    return results


@app.on_event("startup")
def startup_seed_data():
    """Seeds default vendors into DB if empty"""
    db = next(get_db())
    try:
        count = db.query(models.Vendor).count()
        if count == 0:
            v1 = models.Vendor(
                vendor_id="VEN-001",
                company_name="ABC Engineering Pvt Ltd",
                cin="U29299PN2000PTC015",
                gst_number="27AADCA1234B1Z5",
                address="Pune, Maharashtra",
                email="procurement@abcengineering.com",
                whatsapp_number="+919876543210",
                status="Active"
            )
            v2 = models.Vendor(
                vendor_id="VEN-002",
                company_name="MechTech Solutions",
                cin="U45200MH1998PTC115",
                gst_number="27ABZCM3456F2Z9",
                address="Mumbai, Maharashtra",
                email="orders@mechtechsolutions.in",
                whatsapp_number="+919812345678",
                status="Active"
            )
            v3 = models.Vendor(
                vendor_id="VEN-003",
                company_name="Precision PCB & Sourcing",
                cin="U72900KA2015PTC082",
                gst_number="29AAACP1234E1Z3",
                address="Bengaluru, Karnataka",
                email="quotes@precisionpcb.in",
                whatsapp_number="+919845012345",
                status="Active"
            )
            db.add_all([v1, v2, v3])
            db.commit()
    except Exception as e:
        print("Error during startup seed:", e)
    finally:
        db.close()

