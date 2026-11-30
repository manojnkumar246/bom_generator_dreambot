# B2B Procurement & Assembly System

Upload a CAD assembly (STEP file), get its complete multi-level Bill of Materials, see which vendor supplies every part and at what price, and export a costed, purchase-ready Excel workbook.
It uses React (Vite), Node.js/Express, MySQL, and a Python STEP-file analysis worker.

## What it does
- **STEP assembly import:** reads the product structure stored in the STEP file (assemblies, sub-assemblies, parts, quantities, part numbers, materials) and builds the full BOM tree automatically.
- **Vendor price lists:** import a CSV of vendor quotes. Every BOM part is matched by part number and the cheapest active vendor is selected automatically.
- **Interactive BOM:** expand the hierarchy, search, and click any component to see where it sits in the assembly, its sub-components, all vendor quotes (price, lead time, MOQ, contact) and its cost. Switch vendors with one click; costs roll up through every assembly level.
- **Excel export:** Summary, Multi-Level BOM (collapsible Excel grouping), Purchase List, POs by Vendor, Sourcing Options and Vendor Directory sheets.
- Docker Compose starts MySQL, API, CAD worker, and frontend.

## Requirements
Install Docker Desktop and ensure its engine is running. You do not need to install Node.js or Python locally when using Docker.

## Run on Windows PowerShell
Docker Desktop must be open before running these commands.

1. Open PowerShell in the project folder:
   ```powershell
   cd C:\Users\sandakag\Downloads\b2b-procurement-system
   ```
2. Confirm the local configuration file exists. If it does not, create it:
   ```powershell
   Copy-Item .env.example .env
   ```
   The provided `.env` uses API port `3001` because port `3000` is commonly used by Grafana.
3. Build and start all containers in the background:
   ```powershell
   docker compose up -d --build
   ```
   The first build can take several minutes because it downloads MySQL, Node.js, Python, and CAD dependencies.
4. Check that every service is running:
   ```powershell
   docker compose ps
   ```
5. Open the application in your browser:
   **http://localhost:5173**

Use the frontend URL above for normal work. Do not use the API or CAD worker URL as the application UI.

## Verify the services

Run these checks from the project folder:

```powershell
curl.exe http://localhost:3001/api/health
curl.exe http://localhost:8001/health
```

The API response should include `"database":"connected"`. MySQL is ready when `docker compose ps` shows `healthy` for the `mysql` service.

Service URLs:

| Service | Address | Purpose |
|---|---|---|
| Web application | http://localhost:5173 | Use this in your browser |
| REST API | http://localhost:3001 | API endpoint list |
| API health | http://localhost:3001/api/health | API and MySQL check |
| CAD worker docs | http://localhost:8001/docs | CAD service diagnostics |
| MySQL | localhost:3306 | Internal application database |

## Use case: costing and sourcing a car engine

The `sample-data` folder contains a complete worked example:

| File | What it represents |
|---|---|
| `engine-i4-1600.step` | CAD export of a 4-cylinder 1.6L petrol engine: 78 BOM lines, 13 assemblies, 4 levels (engine → piston & con-rod assembly ×4 → piston ring set → rings) |
| `engine-vendor-pricelist.csv` | Quotes from 11 suppliers (castings, forgings, fasteners, seals, pistons, valvetrain, plastics, pumps, electricals) with price, lead time and MOQ. Several parts have competing quotes. |

A STEP file describes *what the product is made of*. It never contains vendors or prices — those come from supplier quotes. The application joins the two by **part number**.

### Step 1 — Load supplier prices (buyer)
1. Open **http://localhost:5173** → **Vendor Directory**.
2. Under **Import vendor price list**, choose `sample-data\engine-vendor-pricelist.csv` → **Import**.
3. Result: *Imported 80 prices from 11 vendors*. Click any vendor to see the parts and prices they quote.

### Step 2 — Upload the engine design (engineer)
1. Open **Design Machine BOM**.
2. Create a design: name `I4 1.6L Petrol Engine`, version `v1` → **Create design**.
3. Choose `sample-data\engine-i4-1600.step` → **Upload & Analyze**.
4. Result: *78 BOM nodes extracted; 65 of 65 purchased lines matched to vendor prices.* The summary cards show material cost per engine (≈ ₹1,80,884), BOM lines, purchased parts, vendors used and missing prices.

### Step 3 — Explore the hierarchy
- Click **Expand all**. Each row shows item number (e.g. `1.3.2.1`), part number, quantity per parent, **total quantity per engine**, selected vendor, unit cost and extended cost.
- Assemblies show the rolled-up cost of all their children. Example: *Piston and Connecting Rod Assembly* is ₹4,854 each × 4 = ₹19,416.
- Use the search box to find a part by number, name, vendor or material.

### Step 4 — Click a component to see where it comes from
Click **Cylinder Block** (`ENG-101`). The right panel shows:
- Its location: *I4 1.6L Petrol Engine Assembly › Cylinder Block Assembly › Cylinder Block* (click any level to go up).
- Material, quantity per parent, total quantity per engine, unit price, extended cost.
- **Sourcing**: every vendor that quotes this part, with contact, price, lead time and MOQ. Ganga Foundry Works (₹17,200, 45 days) is selected as cheapest; Shakti Castings quotes ₹18,500 with 30 days.
- Click **Use** on Shakti if you need the shorter lead time. The engine cost updates immediately (+₹1,300).
- For an assembly (e.g. *Cylinder Block Assembly*), the panel lists its components; click any component to drill down.
- If a part has no quote, add one directly in the panel (vendor, price, lead time, MOQ).

### Step 5 — Export the costed BOM
Click **Export Excel**. The workbook contains:

| Sheet | Use it for |
|---|---|
| Summary | Design info, line counts, total material cost, missing-price warning |
| Multi-Level BOM | Full indented hierarchy with Excel +/− grouping, quantities, materials, vendors, unit and extended cost, lead time |
| Purchase List | One row per part to buy, total quantity, vendor, price, line cost, MOQ, grand total |
| POs by Vendor | Lines grouped per supplier with contact details and subtotal — ready to raise purchase orders |
| Sourcing Options | All quotes side by side, marking the selected and the cheapest vendor |
| Vendor Directory | All suppliers with number of parts and order value for this design |

### Adding items the CAD file does not contain
Use **Add a missing BOM item manually** (below the BOM) only for things not modelled in CAD — e.g. engine oil, adhesives, labels. Choose the parent assembly; if you give it a part number that exists in a price list, the vendor and price are matched automatically.

### Using your own files
- **STEP:** export from your CAD system (SolidWorks, CATIA, NX, Creo, Inventor, Fusion) as STEP AP203/AP214/AP242 **as an assembly** (not a single merged body). Part numbers come from the product ID; quantities from repeated instances.
- **Price list CSV:** required columns `vendor_name, part_number, unit_price`; optional `vendor_category, contact_name, email, phone, currency, lead_time_days, moq`. Part numbers must match those in the STEP file.
- Uploading a new STEP revision to the same design replaces the CAD-generated structure.

`sample-data\generate_engine_step.py` shows how the engine STEP was produced and can be edited to create other test assemblies.

## Stop / restart

```powershell
# Stop containers but keep database records and uploaded files
docker compose down

# Start again without rebuilding
docker compose up -d

# Rebuild after changing source code or Dockerfiles
docker compose up -d --build

# Delete all local database records and uploaded files
# WARNING: this cannot be undone.
docker compose down -v
```

If a container is running but the browser shows an old version, use:
```powershell
docker compose up -d --build --force-recreate
```

To inspect problems:
```powershell
docker compose logs -f api
docker compose logs -f cad-worker
docker compose logs -f mysql
```

## Important CAD limitation
STEP is a CAD exchange format, not a guaranteed BOM. If a STEP file was exported as a single merged body, it has no assembly structure and the app reports *No assembly links found*. Re-export it from CAD with assembly structure preserved. Material is read only when the CAD system writes it into the STEP file; missing data is shown as blank, never guessed. Overall model dimensions are calculated with CadQuery/Open Cascade when the file contains solid geometry.

## Default local configuration

Values are for local development only. Change them before any deployment beyond your own machine. The current local `.env` should contain:

```text
API_PORT=3001
VITE_API_URL=http://localhost:3001
```

Do not change `VITE_API_URL` to `localhost:3000` while Grafana is using port 3000.
