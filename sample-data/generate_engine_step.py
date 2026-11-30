"""Generate sample-data/engine-i4-1600.step: a 4-cylinder engine assembly in STEP AP214 product-structure form.

Run: python generate_engine_step.py > engine-i4-1600.step
"""

# (part_number, name, material or None, [(child, qty), ...])
ENGINE = ("ENG-1600", "I4 1.6L Petrol Engine Assembly", None, [
    (("ENG-100", "Cylinder Block Assembly", None, [
        (("ENG-101", "Cylinder Block", "Grey cast iron EN-GJL-250", []), 1),
        (("ENG-102", "Cylinder Liner", "Centrifugal cast iron", []), 4),
        (("ENG-103", "Main Bearing Cap", "Nodular cast iron", []), 5),
        (("ENG-104", "Main Bearing Cap Bolt M10x1.25", "Steel 10.9", []), 10),
        (("ENG-105", "Core Plug 35mm", "Brass", []), 6),
    ]), 1),
    (("ENG-200", "Crankshaft Assembly", None, [
        (("ENG-201", "Crankshaft", "Forged steel 42CrMo4", []), 1),
        (("ENG-202", "Main Bearing Shell", "Steel-backed AlSn", []), 10),
        (("ENG-203", "Thrust Washer", "Steel-backed AlSn", []), 2),
        (("ENG-204", "Crankshaft Pulley", "Cast iron", []), 1),
        (("ENG-205", "Flywheel", "Cast iron", []), 1),
        (("ENG-206", "Flywheel Bolt M10x1.25", "Steel 12.9", []), 6),
        (("ENG-207", "Rear Main Oil Seal", "FKM", []), 1),
    ]), 1),
    (("ENG-300", "Piston and Connecting Rod Assembly", None, [
        (("ENG-301", "Piston 78mm", "Aluminium alloy 4032", []), 1),
        (("ENG-310", "Piston Ring Set", None, [
            (("ENG-311", "Top Compression Ring", "Nitrided steel", []), 1),
            (("ENG-312", "Second Compression Ring", "Cast iron", []), 1),
            (("ENG-313", "Oil Control Ring", "Steel", []), 1),
        ]), 1),
        (("ENG-302", "Gudgeon Pin", "Case-hardened steel", []), 1),
        (("ENG-303", "Gudgeon Pin Circlip", "Spring steel", []), 2),
        (("ENG-304", "Connecting Rod", "Forged steel C70S6", []), 1),
        (("ENG-305", "Connecting Rod Bearing Shell", "Steel-backed AlSn", []), 2),
        (("ENG-306", "Connecting Rod Bolt M8", "Steel 12.9", []), 2),
    ]), 4),
    (("ENG-400", "Cylinder Head Assembly", None, [
        (("ENG-401", "Cylinder Head", "Aluminium alloy A356-T6", []), 1),
        (("ENG-402", "Intake Valve", "Stainless steel 21-4N", []), 8),
        (("ENG-403", "Exhaust Valve", "Inconel 751", []), 8),
        (("ENG-404", "Valve Spring", "Chrome silicon steel", []), 16),
        (("ENG-405", "Valve Stem Seal", "FKM", []), 16),
        (("ENG-406", "Valve Spring Retainer", "Steel", []), 16),
        (("ENG-407", "Hydraulic Lash Adjuster", "Steel", []), 16),
        (("ENG-408", "Cylinder Head Bolt M11", "Steel 10.9", []), 10),
        (("ENG-409", "Cylinder Head Gasket MLS", "Multi-layer steel", []), 1),
        (("ENG-450", "Camshaft Assembly", None, [
            (("ENG-451", "Camshaft", "Chilled cast iron", []), 1),
            (("ENG-452", "Camshaft Bearing Cap", "Aluminium alloy", []), 5),
            (("ENG-453", "Camshaft Sprocket", "Sintered steel", []), 1),
            (("ENG-454", "Camshaft Oil Seal", "FKM", []), 1),
        ]), 2),
        (("ENG-460", "Valve Cover", "Glass-filled PA66", []), 1),
        (("ENG-461", "Valve Cover Gasket", "Silicone rubber", []), 1),
    ]), 1),
    (("ENG-500", "Timing Drive Assembly", None, [
        (("ENG-501", "Timing Chain", "Alloy steel", []), 1),
        (("ENG-502", "Hydraulic Chain Tensioner", "Steel", []), 1),
        (("ENG-503", "Timing Chain Guide", "PA46 on steel", []), 2),
        (("ENG-504", "Crankshaft Sprocket", "Sintered steel", []), 1),
        (("ENG-505", "Timing Cover", "Die-cast aluminium", []), 1),
        (("ENG-506", "Front Crankshaft Oil Seal", "FKM", []), 1),
    ]), 1),
    (("ENG-600", "Lubrication System", None, [
        (("ENG-601", "Oil Pump", "Sintered steel / aluminium", []), 1),
        (("ENG-602", "Oil Pickup Tube", "Steel", []), 1),
        (("ENG-603", "Oil Pan", "Pressed steel", []), 1),
        (("ENG-604", "Oil Filter", "Purchased", []), 1),
        (("ENG-605", "Oil Drain Plug M14", "Steel", []), 1),
        (("ENG-606", "Oil Pressure Switch", "Purchased", []), 1),
    ]), 1),
    (("ENG-700", "Intake and Fuel System", None, [
        (("ENG-701", "Intake Manifold", "Glass-filled PA6", []), 1),
        (("ENG-702", "Electronic Throttle Body 52mm", "Purchased", []), 1),
        (("ENG-703", "Fuel Rail", "Stainless steel", []), 1),
        (("ENG-704", "Fuel Injector", "Purchased", []), 4),
        (("ENG-705", "Intake Manifold Gasket", "FKM", []), 1),
    ]), 1),
    (("ENG-800", "Exhaust Manifold Assembly", None, [
        (("ENG-801", "Exhaust Manifold", "Cast stainless steel", []), 1),
        (("ENG-802", "Exhaust Manifold Gasket", "Multi-layer steel", []), 1),
        (("ENG-803", "Exhaust Manifold Stud M8", "Steel 8.8", []), 8),
        (("ENG-804", "Heat Shield", "Aluminised steel", []), 1),
    ]), 1),
    (("ENG-900", "Ignition System", None, [
        (("ENG-901", "Spark Plug", "Purchased", []), 4),
        (("ENG-902", "Ignition Coil", "Purchased", []), 4),
        (("ENG-903", "Crankshaft Position Sensor", "Purchased", []), 1),
        (("ENG-904", "Camshaft Position Sensor", "Purchased", []), 2),
    ]), 1),
    (("ENG-950", "Cooling System", None, [
        (("ENG-951", "Water Pump", "Purchased", []), 1),
        (("ENG-952", "Thermostat 88C", "Purchased", []), 1),
        (("ENG-953", "Thermostat Housing", "Glass-filled PA66", []), 1),
        (("ENG-954", "Coolant Temperature Sensor", "Purchased", []), 1),
    ]), 1),
])


def main():
    out, n = [], [100]

    def nid():
        n[0] += 1
        return f"#{n[0]}"

    defs = {}

    def declare(node):
        pn, name, material, children = node
        if pn in defs:
            return
        prod, form, pd, shape = nid(), nid(), nid(), nid()
        out.append(f"{prod}=PRODUCT('{pn}','{name}','',(#11));")
        out.append(f"{form}=PRODUCT_DEFINITION_FORMATION('1','',{prod});")
        out.append(f"{pd}=PRODUCT_DEFINITION('design','',{form},#14);")
        out.append(f"{shape}=PRODUCT_DEFINITION_SHAPE('','',{pd});")
        out.append(f"{nid()}=PRODUCT_RELATED_PRODUCT_CATEGORY('{'assembly' if children else 'part'}',$,({prod}));")
        if material:
            out.append(f"{nid()}=MATERIAL_DESIGNATION('{material}',({shape}));")
        defs[pn] = pd
        for child, _ in children:
            declare(child)

    declare(ENGINE)
    linked = set()

    def link_once(node):
        if node[0] in linked:
            return
        linked.add(node[0])
        for child, qty in node[3]:
            for i in range(qty):
                out.append(f"{nid()}=NEXT_ASSEMBLY_USAGE_OCCURRENCE('{child[0]}-{i + 1}','{child[1]}','',"
                           f"{defs[node[0]]},{defs[child[0]]},$);")
            link_once(child)

    link_once(ENGINE)

    print("ISO-10303-21;")
    print("HEADER;")
    print("FILE_DESCRIPTION(('I4 1.6L petrol engine - product structure sample'),'2;1');")
    print("FILE_NAME('engine-i4-1600.step','2026-10-11T00:00:00',('Design Engineering'),('B2B Procurement Demo'),"
          "'STEP AP214 generator','B2B Procurement','');")
    print("FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 3 1 1 }'));")
    print("ENDSEC;")
    print("DATA;")
    print("#10=APPLICATION_CONTEXT('automotive design');")
    print("#11=PRODUCT_CONTEXT('',#10,'mechanical');")
    print("#12=APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2010,#10);")
    print("#14=PRODUCT_DEFINITION_CONTEXT('part definition',#10,'design');")
    print("#15=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));")
    print("#16=(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.));")
    print("#17=(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT());")
    for line in out:
        print(line)
    print("ENDSEC;")
    print("END-ISO-10303-21;")


if __name__ == "__main__":
    main()
