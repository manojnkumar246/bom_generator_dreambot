# SAM Builder - Integrated BOM & Procurement

One React application and one FastAPI backend combine the existing SAM Builder
with Manoj's STEP-to-BOM, supplier pricing and procurement workbook workflow.
The application uses a persistent local SQLite database. Docker and MySQL are
not required.

## What was integrated

- **Main / Bhavesh:** existing scalability matrix, classification and assignment,
  vendor registration/directory, product-file uploads and RFQ package workflows.
- **Manoj:** versioned machine designs, STEP assembly extraction, multi-level
  quantities, materials, supplier CSV imports, cheapest-active-supplier matching,
  alternative quotes, component drill-down, where-used information, manual BOM
  additions, cost roll-ups and six-sheet Excel export.
- **Shared data:** vendors registered in either workspace appear in the other.
  The BOM API uses the existing backend and vendor records rather than a second
  Node/MySQL application. Main's existing database tables are retained; new BOM
  tables are created alongside them.

The fetched `main` and `bhavesh-work` branches both point to commit `1662663`.
There is no distinct Bhavesh change set in those snapshots. Neither snapshot
contains an engine renderer, model rotation controls or model animations.
This integration does not claim to restore a viewer that is absent from the
provided source. Existing main UI transitions are preserved.

## Run on Windows

Prerequisites: Python 3.14 and Node.js 22.12+ (Node.js 26 was used for validation).
Run commands from the repository root.

### First-time setup

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
Set-Location frontend
npm ci
```

### Terminal 1 - API

From the repository root:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

### Terminal 2 - frontend

```powershell
Set-Location frontend
npm run dev -- --port 5173 --strictPort
```

Open **http://127.0.0.1:5173**. Select **BOM Generator** in the sidebar for the
integrated STEP workflow. The original matrix remains under **Part Scalability**.
API documentation: **http://127.0.0.1:8000/docs**.
Health check: **http://127.0.0.1:8000/api/health**.

The header's **System status** checks the live API/database. **Workspace
information** describes the current local workspace; it does not pretend a user
has signed in.

The Vite development server proxies API requests to port 8000, including product
uploads and RFQ downloads. To use a different backend, set `API_PROXY_TARGET`
before starting Vite. For a separately hosted frontend build, set `VITE_API_URL`
at build time to the backend origin. `npm run preview` only previews the static
build; it does not provide the development API proxy.

## Scaler, vendors, products and RFQs

- **Part Scalability** supports previous/next pages, search, model/category filters,
  reset, page selection, cross-page selection, manual additions and Excel export.
  Additions and assignments are saved through the parts API and survive reloads.
  The original 73-line starting BOM is initialized only when the parts table is
  empty; existing records are never overwritten by that initialization.
- **Vendors > Import CSV** imports a vendor directory, separately from BOM supplier
  price lists. Required column: `company_name` (`vendor_name`/`name` also accepted).
  Optional: `vendor_id,email,whatsapp_number,cin,gst_number,address,services`.
  Separate services with semicolons. Invalid rows reject the entire import.
  Existing vendor IDs/names are updated without creating duplicates. Limits:
  UTF-8 CSV, 2 MB, 20,000 rows. Registered contacts are not replaced with invented
  addresses, ratings or lead times. New databases are not seeded with demo vendors.
- **Products & Data** lists saved products and offers **Edit / add files** and
  attachment downloads. Creating/updating a product with attachments is atomic:
  invalid files do not create a partial product or discard existing files. Supported
  uploads: GLB, PDF/DOC/DOCX, CSV/XLSX, Gerber ZIP and PNG/JPEG/GIF/WebP/BMP.
  Maximum combined upload: 100 MB. File types and basic format signatures are
  checked; the application does not certify the engineering correctness of uploads.
- **Prepare RFQ Package** works from selected scaler parts or a specific saved
  product's attachments. It packages real uploaded files, a generated BOM when
  parts are selected, a manifest and a factual cover letter. Missing attachments
  are listed, never replaced with fabricated CAD/PCB files, images or tolerances.
  IDs are unique, and batch quantity and notes are recorded.
- RFQ records say **Prepared - not sent**. Download the ZIP, then use **Open email
  draft** or **Open WhatsApp draft** and attach the downloaded ZIP manually.
  Draft links appear only when real usable vendor contacts exist. No automatic
  delivery, fake contact details or successful-dispatch claim is made.

## Try the complete engine workflow

1. Open **BOM Generator > Supplier Pricing**.
2. Import [engine-vendor-pricelist.csv](sample-data/engine-vendor-pricelist.csv).
   It contains **80 quotes from 11 vendors**.
3. Open **Design Machine BOM**, enter a design name/version, and create it.
4. Upload [engine-i4-1600.step](sample-data/engine-i4-1600.step).
5. The result is **78 BOM lines**, **13 assemblies**, **65 priced purchased
   lines**, four hierarchy levels, and **INR 180,884** material cost per unit.
6. Expand/collapse the hierarchy, search by part/name/vendor/material, and select
   a component to inspect its location, quantities, materials and sourcing.
7. For `ENG-101`, switching from Ganga Foundry Works to Shakti Castings increases
   the engine cost by **INR 1,300**.
8. Add unmodelled consumables manually and add/update supplier quotes in the
   component panel. Missing prices remain visible; totals are incomplete until
   all purchased parts have prices.
9. **Export Excel** downloads Summary, Multi-Level BOM (with outline grouping),
   Purchase List, POs by Vendor, Sourcing Options, and Vendor Directory sheets.

The [SAM assembly](SAM_v3.step) from Manoj's branch is also included. STEP files
must preserve assembly relationships; a merged single-body export cannot supply
a complete assembly BOM. Vendors and prices come from quotes, never from guessed
CAD metadata. CSV requires `vendor_name,part_number,unit_price`; optional columns
are `vendor_category,contact_name,email,phone,whatsapp_number,currency,lead_time_days,moq`.
Part numbers must match. Invalid CSV rows reject the entire import with row
errors so partial imports are not reported as complete.

Re-uploading STEP replaces its previous CAD structure. Manually added items are
retained; manual items below replaced CAD assemblies move to the top level.
Supplier overrides on replaced CAD items reset to the cheapest eligible quotes;
manual items and their supplier selections are retained.
Invalid, cyclic, over-depth or oversized revisions leave the previous BOM intact.
Limits: STEP 100 MB / 5,000 nodes / 50 parent levels; CSV 2 MB / 20,000 rows.
Designs default to INR. Quotes in other currencies are not silently converted or
compared with INR prices. Inactive suppliers are not auto-selected.

### Optional solid dimensions

Assembly parsing and costing use pure Python and work without native CAD tools.
For Open Cascade solid bounding-box measurements, install optional CadQuery
dependencies in a Python environment supported by their available wheels:

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-geometry.txt
```

Without CadQuery, the UI explicitly reports that solid dimensions are unavailable;
it does not invent dimensions. Structure-only sample STEP files may have no
measurable solid geometry even with CadQuery installed.

## Persistence

Start the backend from the same directory each time. By default, its database is
`scaler_tool.db` and uploaded files are under `uploads`. Keep both to retain your
data. Optional environment variables:

- `DATABASE_URL`: SQLAlchemy database URL, default `sqlite:///./scaler_tool.db`.
- `BOM_UPLOAD_DIR`: STEP storage directory, default `uploads/bom`.
- `PRODUCT_UPLOAD_DIR`: product attachment directory, default `uploads`.
- `RFQ_DIR`: generated package directory, default `<PRODUCT_UPLOAD_DIR>/rfqs`.
- `CORS_ALLOWED_ORIGINS`: optional comma-separated explicit frontend origins.
  By default browser API access is allowed only from loopback origins, not `*`.

**Production release blocker:** customer authentication/authorization has not
been selected or implemented. This remains a local-only application, not an
authenticated public service. Bind it to loopback as shown above. Passing workflow
tests is not permission to expose it publicly. Real delivery remains a manual action.

## Validation

From the repository root:

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-test.txt
.\.venv\Scripts\python.exe -m unittest discover -s backend\tests -t . -v
Set-Location frontend
npm run build
npm run lint
npx playwright install chromium
npm run test:e2e
```

API tests use isolated SQLite databases and temporary uploads. Browser tests
start their own API/frontend on ports **18080/18173** and use ignored
`frontend\test-results` data, not your working database. They exercise supplier
imports, engine upload, tree/search, supplier changes, manual parts/quotes,
Excel downloads, reload persistence, invalid revisions, every scaler category,
paging/selection, directory CSV imports, product updates/downloads, actual RFQ
contents, header controls and visible failure recovery. They never contact real
suppliers. Negative tests deliberately submit invalid input and assert a clean
rejection; those expected rejections are passing tests, not hidden failures.

Optional native solid measurement and engine animation are not covered by the
browser suite. The frontend bundle-size warning and TestClient dependency
deprecation are reported rather than silently suppressed.
## SAM Sizer (from `sam-builder-new-version`)

The **SAM Sizer** tab sizes the SAM chassis for a required payload and runtime
(`alpha = (payload / 10 kg)^(1/3)`; height grows 15% per runtime hour above 2 h),
estimates mass and inertia, shows a rotatable 3D bounding envelope, and exports a
URDF link or JSON. API: `GET /api/v1/baseline`, `POST /api/v1/build-sam`
(numbers or a plain-text prompt such as "carry 35 kg for 5 hours").
`sample-data/SAM_v3.step` imports through the BOM Generator like any STEP assembly.
The branch's Gemini-based prompt parser, duplicate standalone server and duplicate
RFQ-records page were not carried over (regex parsing is used; RFQ history already
exists under Vendors).
