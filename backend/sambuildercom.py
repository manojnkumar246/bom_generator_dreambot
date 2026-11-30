from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Form, status
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field
import os
import shutil
import json

# Safe imports supporting both relative and standalone execution
try:
    from . import models, schemas, rfq
    from .database import engine, get_db
except ImportError:
    import models, schemas, rfq
    from database import engine, get_db

try:
    from .engine.sizing import BaselineSizingEngine
    from .engine.parser import PromptParser
except ImportError:
    try:
        from engine.sizing import BaselineSizingEngine
        from engine.parser import PromptParser
    except ImportError:
        BaselineSizingEngine = None
        PromptParser = None

try:
    from .step_parser import parse_step_structure
except ImportError:
    try:
        from step_parser import parse_step_structure
    except ImportError:
        parse_step_structure = None

from fastapi.middleware.cors import CORSMiddleware

models.Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Dreambot SAM Builder & Scaler Platform API",
    description="Unified API combining SAM Robot Sizing Engine, CAD STEP Multi-Level BOM Extraction, Scaler Tool, and RFQ Dispatch System.",
    version="2.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Directories
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
STATIC_DIR = os.path.join(BASE_DIR, "static")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# Mount static files if directory exists
if os.path.exists(STATIC_DIR):
    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

@app.get("/standalone-sizer", summary="Dreambot Standalone Sizer Canvas UI")
def serve_standalone_sizer():
    index_path = os.path.join(STATIC_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return HTMLResponse("<h3>Static SAM Builder visualizer not found</h3>")


# ==========================================
# HEALTH & METRICS
# ==========================================

@app.get("/api/health")
def api_health():
    return {
        "status": "healthy",
        "service": "Dreambot SAM Builder & Scaler Unified API",
        "version": "2.0.0",
        "capabilities": [
            "SAM Sizing Engine & URDF Generator",
            "STEP CAD Hierarchy Parser",
            "Scaler Tool & Parts Customization",
            "RFQ ZIP Bundling & Vendor Dispatch",
            "Product 5-Data-Type Management"
        ]
    }


# ==========================================
# SAM SIZING ENGINE & URDF GENERATION
# ==========================================

class BuildSamRequest(BaseModel):
    payload_kg: Optional[float] = Field(None, description="Target carrying payload in kilograms")
    runtime_hrs: Optional[float] = Field(None, description="Required autonomous mission runtime in hours")
    baseline_payload_kg: Optional[float] = Field(10.0, description="Baseline payload capacity (default 10kg)")
    baseline_runtime_hrs: Optional[float] = Field(2.0, description="Baseline mission runtime (default 2hrs)")
    scale_height_with_payload: Optional[bool] = Field(False, description="Whether height couples with volumetric footprint")
    prompt: Optional[str] = Field(None, description="Natural language prompt, e.g., 'Build SAM carrying 35kg for 5 hours'")

@app.get("/api/v1/baseline")
def get_baseline_specs():
    """Returns Dreambot SAM platform baseline technical specifications."""
    return {
        "platform": "Dreambot SAM (Scalable Autonomous Mobile)",
        "baseline_payload_kg": 10.0,
        "baseline_runtime_hrs": 2.0,
        "baseline_chassis": {
            "length_m": 0.50,
            "width_m": 0.40,
            "height_m": 0.30
        },
        "baseline_chassis_mass_kg": 25.0,
        "battery_extension_rate_per_hr": 0.15,
        "scaling_law": "alpha = (payload / baseline_payload)**(1/3)",
        "height_law": "H = H0 * (1 + 0.15 * delta_E)"
    }

@app.post("/api/v1/build-sam")
def build_sam(req: BuildSamRequest):
    """
    Computes scaled chassis dimensions, scaling factors, inertia tensor, and URDF bounding data.
    Accepts structured numbers or free-form natural language prompts.
    """
    if BaselineSizingEngine is None:
        raise HTTPException(status_code=500, detail="Sizing engine module not available")

    payload = req.payload_kg
    runtime = req.runtime_hrs
    parsed_info = None

    if (payload is None or runtime is None) and req.prompt:
        if PromptParser:
            parsed = PromptParser.parse(req.prompt)
            parsed_info = parsed.to_dict()
            if payload is None and parsed.payload_kg is not None:
                payload = parsed.payload_kg
            if runtime is None and parsed.runtime_hrs is not None:
                runtime = parsed.runtime_hrs

    if payload is None or runtime is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Missing payload_kg or runtime_hrs. Provide directly or in 'prompt'."
        )

    try:
        engine_inst = BaselineSizingEngine(
            baseline_payload_kg=req.baseline_payload_kg or 10.0,
            baseline_runtime_hrs=req.baseline_runtime_hrs or 2.0
        )
        result = engine_inst.size_robot(
            payload_kg=payload,
            runtime_hrs=runtime,
            scale_height_with_payload=bool(req.scale_height_with_payload)
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    return {
        "status": "success",
        "message": "SAM specifications and URDF bounding computed successfully.",
        "input_requirements": {
            "payload_kg": payload,
            "runtime_hrs": runtime,
            "baseline_payload_kg": engine_inst.m0,
            "baseline_runtime_hrs": engine_inst.e0,
            "scale_height_with_payload": bool(req.scale_height_with_payload),
            "raw_prompt": req.prompt
        },
        "parsed_from_prompt": parsed_info,
        "scaled_dimensions": {
            "length_m": round(result.length_m, 4),
            "width_m": round(result.width_m, 4),
            "height_m": round(result.height_m, 4),
            "height_with_volumetric_payload_m": round(result.height_with_volumetric_payload_m, 4),
            "volume_m3": round(result.volume_m3, 6)
        },
        "scale_factors": {
            "alpha": round(result.alpha, 4),
            "alpha_cubed": round(result.alpha ** 3, 4),
            "delta_energy_runtime_hrs": round(result.delta_energy_runtime_hrs, 4),
            "battery_height_multiplier": round(result.battery_height_multiplier, 4)
        },
        "urdf_bounding": result.urdf_bounding.to_dict()
    }


# ==========================================
# STEP CAD FILE ANALYSIS & BOM EXTRACTION
# ==========================================

@app.post("/api/cad/analyze")
async def analyze_step_file(file: UploadFile = File(...)):
    """
    Upload and parse a STEP CAD file (.step, .stp) into a multi-level product BOM structure.
    """
    if parse_step_structure is None:
        raise HTTPException(status_code=500, detail="STEP parser module not loaded")

    if not file.filename.lower().endswith((".step", ".stp")):
        raise HTTPException(status_code=400, detail="File must be a .step or .stp CAD file")

    temp_path = os.path.join(UPLOAD_DIR, f"temp_{file.filename}")
    try:
        with open(temp_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        text = open(temp_path, errors="ignore").read()
        structure = parse_step_structure(text)
        
        return {
            "status": "ok",
            "file_name": file.filename,
            "node_count": structure.get("node_count", 0),
            "unique_products": structure.get("unique_products", 0),
            "assembly_links": structure.get("assembly_links", 0),
            "tree": structure.get("tree", [])
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to analyze STEP file: {str(exc)}")
    finally:
        if os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception:
                pass


@app.get("/api/cad/sample-sam")
def get_sample_sam_structure():
    """
    Parses and returns the BOM hierarchy for the built-in SAM_v3.step CAD model.
    """
    if parse_step_structure is None:
        raise HTTPException(status_code=500, detail="STEP parser module not loaded")

    # Look for SAM_v3.step in multiple known locations
    candidate_paths = [
        os.path.join(UPLOAD_DIR, "SAM_v3.step"),
        os.path.join(BASE_DIR, "..", "sample-data", "SAM_v3.step"),
        os.path.join(BASE_DIR, "uploads", "sample-data", "SAM_v3.step"),
        "/Users/vyas/Downloads/b2b-procurement-system/SAM_v3.step"
    ]

    found_path = None
    for p in candidate_paths:
        if os.path.exists(p):
            found_path = p
            break

    if not found_path:
        raise HTTPException(status_code=404, detail="SAM_v3.step file not found")

    text = open(found_path, errors="ignore").read()
    structure = parse_step_structure(text)
    
    return {
        "status": "ok",
        "file_name": "SAM_v3.step",
        "node_count": structure.get("node_count", 0),
        "unique_products": structure.get("unique_products", 0),
        "assembly_links": structure.get("assembly_links", 0),
        "tree": structure.get("tree", [])
    }


# ==========================================
# SCALER TOOL & BOM PARTS
# ==========================================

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


# ==========================================
# VENDORS & SERVICES
# ==========================================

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


# ==========================================
# PRODUCTS & DATA UPLOADS
# ==========================================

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
            "download_url": f"http://localhost:8000/rfq/download/{r.rfq_id}",
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "notes": r.notes
        })
    return results


# ==========================================
# STARTUP SEED DATA
# ==========================================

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
