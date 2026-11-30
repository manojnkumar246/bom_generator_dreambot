from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter


def workbook(design: dict, data: dict, vendors: list, quotes: list) -> Workbook:
    wb = Workbook()
    wb.remove(wb.active)
    wb.properties.creator = "SAM Builder"
    items, summary = data["items"], data["summary"]
    currency = summary["currency"]

    def append(ws, values):
        ws.append(values)
        for cell in ws[ws.max_row]:
            if isinstance(cell.value, str):
                cell.data_type = "s"
            elif isinstance(cell.value, (float, Decimal)):
                cell.number_format = "#,##0.00"

    def sheet(name, headers):
        ws = wb.create_sheet(name)
        append(ws, headers)
        for cell in ws[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="2457A7")
        ws.freeze_panes = "A2"
        return ws

    s = sheet("Summary", ["Design BOM & Procurement Summary", "Value"])
    for label, value in [
        ("Design", design["name"]), ("Version", design["version"]), ("Description", design["description"]),
        ("STEP file", design["original_filename"]), ("Analysis status", design["analysis_status"]),
        ("CAD units", (design["analysis"] or {}).get("units_detected")),
        ("Total BOM lines", summary["bom_lines"]), ("Assemblies / sub-assemblies", summary["assemblies"]),
        ("Hierarchy depth (levels)", summary["max_depth"] + 1 if items else 0),
        ("Purchased part lines", summary["purchased_lines"]), ("Unique part numbers", summary["unique_part_numbers"]),
        ("Lines with vendor price", summary["priced_lines"]), ("Lines missing vendor price", summary["unpriced_lines"]),
        ("Vendors used", summary["vendors_used"]), (f"Total material cost per unit ({currency})", summary["total_cost"]),
        ("Generated (UTC)", datetime.now(timezone.utc).isoformat()),
    ]:
        append(s, [label, value])
    if summary["unpriced_lines"]:
        append(s, ["Action needed", "Incomplete total: some purchased parts have NO PRICE."])

    m = sheet("Multi-Level BOM", [
        "Item No", "Level", "Part Number", "Description", "Type", "Qty per Parent", "Total Qty",
        "Material", "Vendor", "Unit Cost", "Currency", "Extended Cost", "Lead Time (days)", "Status",
    ])
    m.sheet_properties.outlinePr.summaryBelow = False
    for i in items:
        append(m, [
            i["item_no"], i["level"], i["part_number"], i["name"], i["item_type"], i["quantity"],
            i["total_qty"], i["material"], "(roll-up of children)" if i["child_count"] else i["vendor_name"],
            i["unit_cost"], currency, i["extended_cost"], i["lead_time_days"],
            ("Incomplete cost" if i["missing_price"] else "Costed") if i["child_count"]
            else ("NO PRICE" if i["unit_price"] is None else "Sourced"),
        ])
        m.row_dimensions[m.max_row].outlineLevel = min(i["level"], 7)
        m.cell(m.max_row, 4).alignment = Alignment(indent=min(i["level"] * 2, 15))
        if i["child_count"]:
            for cell in m[m.max_row]:
                cell.font = Font(bold=True)
                cell.fill = PatternFill("solid", fgColor="D9E2F3")

    purchase = {}
    for i in items:
        if i["child_count"]:
            continue
        key = (i["part_number"] or i["name"], i["selected_vendor_id"])
        if key not in purchase:
            purchase[key] = {**i, "order_quantity": Decimal(0)}
        purchase[key]["order_quantity"] += Decimal(str(i["total_qty"]))
    lines = sorted(purchase.values(), key=lambda i: i["part_number"] or i["name"])
    for i in lines:
        i["order_cost"] = None if i["unit_price"] is None else float(
            (Decimal(str(i["unit_price"])) * i["order_quantity"]).quantize(Decimal("0.01"))
        )

    p = sheet("Purchase List", [
        "Part Number", "Description", "Material", "Total Qty per Unit", "Vendor", "Unit Price",
        "Currency", "Line Cost", "Lead Time (days)", "MOQ", "Alternative Quotes", "Status",
    ])
    by_vendor = defaultdict(list)
    for i in lines:
        append(p, [
            i["part_number"], i["name"], i["material"], float(i["order_quantity"]), i["vendor_name"],
            i["unit_price"], currency, i["order_cost"], i["lead_time_days"], i["moq"],
            max(0, i["quote_count"] - (i["unit_price"] is not None)),
            "NO PRICE" if i["unit_price"] is None else "Sourced",
        ])
        by_vendor[i["selected_vendor_id"]].append(i)
    append(p, [None, "TOTAL", None, None, None, None, currency, summary["total_cost"]])

    po = sheet("POs by Vendor", [
        "Vendor / Part Number", "Description", "Qty", "Unit Price", "Currency", "Line Total", "Lead Time (days)", "Contact",
    ])
    vendor_by_id = {v["id"]: v for v in vendors}
    for vendor_id, group in by_vendor.items():
        vendor = vendor_by_id.get(vendor_id)
        contact = " | ".join(vendor[k] for k in ("contact_name", "email", "phone") if vendor.get(k)) if vendor else ""
        append(po, [vendor["name"] if vendor else "NO VENDOR ASSIGNED", None, None, None, currency, None, None, contact])
        for i in group:
            append(po, [i["part_number"], i["name"], float(i["order_quantity"]), i["unit_price"],
                        currency, i["order_cost"], i["lead_time_days"]])
        append(po, [None, "Vendor subtotal", None, None, currency, sum(i["order_cost"] or 0 for i in group)])
        append(po, [])

    q = sheet("Sourcing Options", [
        "Part Number", "Description", "Vendor", "Unit Price", "Currency", "Lead Time (days)", "MOQ", "Selected", "Cheapest", "Active",
    ])
    names = {i["part_number"]: i["name"] for i in items}
    selected = {(i["part_number"], i["selected_vendor_id"]) for i in items}
    cheapest = {}
    for quote in quotes:
        if quote["is_active"]:
            key = (quote["part_number"], quote["currency"])
            cheapest[key] = min(cheapest.get(key, quote["unit_price"]), quote["unit_price"])
    for quote in quotes:
        append(q, [
            quote["part_number"], names[quote["part_number"]], quote["vendor_name"], quote["unit_price"],
            quote["currency"], quote["lead_time_days"], quote["moq"],
            "YES" if (quote["part_number"], quote["vendor_id"]) in selected else "",
            "YES" if quote["is_active"] and quote["unit_price"] == cheapest.get((quote["part_number"], quote["currency"])) else "",
            "Yes" if quote["is_active"] else "No",
        ])

    vd = sheet("Vendor Directory", [
        "Vendor", "Category", "Contact", "Email", "Phone", "WhatsApp", "Parts in this BOM", "Order value", "Active",
    ])
    for vendor in vendors:
        group = by_vendor[vendor["id"]]
        append(vd, [
            vendor["name"], vendor["category"], vendor["contact_name"], vendor["email"], vendor["phone"],
            vendor["whatsapp_number"], len(group), sum(i["order_cost"] or 0 for i in group),
            "Yes" if vendor["is_active"] else "No",
        ])
    for ws in wb:
        ws.auto_filter.ref = ws.dimensions
        for col in ws.columns:
            letter = get_column_letter(col[0].column)
            ws.column_dimensions[letter].width = min(55, max(12, max(len(str(c.value or "")) for c in col) + 2))
    return wb
