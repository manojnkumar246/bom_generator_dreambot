"""Parse product structure (assembly tree) from STEP AP203/AP214/AP242 files."""
import re
from collections import OrderedDict

_STATEMENT = re.compile(r"#(\d+)\s*=\s*([A-Z_][A-Z0-9_]*)\s*(\(.*)", re.S)
_X2 = re.compile(r"\\X2\\([0-9A-F]+)\\X0\\")


def _decode(s):
    s = s.replace("''", "'")
    return _X2.sub(lambda m: "".join(chr(int(m.group(1)[i:i + 4], 16)) for i in range(0, len(m.group(1)), 4)), s)


def _statements(text):
    """Yield (id, entity_name, raw_args) for simple entity instances in the DATA section."""
    start = text.upper().find("DATA;")
    body = text[start + 5:] if start >= 0 else text
    buf, in_str = [], False
    for ch in body:
        if ch == "'":
            in_str = not in_str
        if ch == ";" and not in_str:
            stmt = "".join(buf).strip()
            buf = []
            m = _STATEMENT.match(stmt)
            if m:
                yield int(m.group(1)), m.group(2).upper(), m.group(3)
            continue
        buf.append(ch)


def _parse_args(s, i=0):
    """Parse a parenthesised STEP parameter list starting at s[i] == '('."""
    items, i = [], i + 1
    n = len(s)
    while i < n:
        c = s[i]
        if c in " \r\n\t,":
            i += 1
        elif c == ")":
            return items, i + 1
        elif c == "'":
            j = i + 1
            while j < n:
                if s[j] == "'":
                    if j + 1 < n and s[j + 1] == "'":
                        j += 2
                        continue
                    break
                j += 1
            items.append(_decode(s[i + 1:j]))
            i = j + 1
        elif c == "#":
            j = i + 1
            while j < n and s[j].isdigit():
                j += 1
            items.append(("ref", int(s[i + 1:j])))
            i = j
        elif c == "(":
            sub, i = _parse_args(s, i)
            items.append(sub)
        elif c in "$*":
            items.append(None)
            i += 1
        elif c == ".":
            j = s.index(".", i + 1)
            items.append(s[i:j + 1])
            i = j + 1
        else:
            j = i
            while j < n and s[j] not in ",()":
                j += 1
            token = s[i:j].strip()
            if j < n and s[j] == "(":  # typed value e.g. LENGTH_MEASURE(1.0)
                sub, j = _parse_args(s, j)
                items.append(sub[0] if sub else None)
            else:
                items.append(token)
            i = j
    return items, i


def _ref(v):
    return v[1] if isinstance(v, tuple) and v and v[0] == "ref" else None


def parse_step_structure(text, max_nodes=5000):
    if max_nodes < 1:
        raise ValueError("max_nodes must be positive")
    products, formations, definitions, def_shapes = {}, {}, {}, {}
    nauo, materials = [], {}
    material_links = []

    for eid, name, raw in _statements(text):
        if name not in ("PRODUCT", "PRODUCT_DEFINITION", "PRODUCT_DEFINITION_SHAPE",
                        "NEXT_ASSEMBLY_USAGE_OCCURRENCE", "MATERIAL_DESIGNATION") \
                and not name.startswith("PRODUCT_DEFINITION_FORMATION") \
                and not name.startswith("PRODUCT_DEFINITION_WITH"):
            continue
        try:
            args, _ = _parse_args(raw)
        except (ValueError, IndexError) as exc:
            raise ValueError(f"Malformed {name} entity #{eid}") from exc
        if name == "PRODUCT" and len(args) >= 3:
            products[eid] = {"part_number": args[0] or None, "name": args[1] or args[0] or f"Product #{eid}",
                             "description": args[2] or None}
        elif name.startswith("PRODUCT_DEFINITION_FORMATION") and len(args) >= 3:
            formations[eid] = _ref(args[2])
        elif (name == "PRODUCT_DEFINITION" or name.startswith("PRODUCT_DEFINITION_WITH")) and len(args) >= 3:
            definitions[eid] = _ref(args[2])
        elif name == "PRODUCT_DEFINITION_SHAPE" and len(args) >= 3:
            def_shapes[eid] = _ref(args[2])
        elif name == "NEXT_ASSEMBLY_USAGE_OCCURRENCE" and len(args) >= 5:
            parent, child = _ref(args[3]), _ref(args[4])
            if parent and child:
                nauo.append((parent, child))
        elif name == "MATERIAL_DESIGNATION" and len(args) >= 2:
            targets = args[1] if isinstance(args[1], list) else [args[1]]
            for t in targets:
                if _ref(t):
                    material_links.append((_ref(t), args[0]))

    def product_of(pd):
        return products.get(formations.get(definitions.get(pd)))

    for target, mat in material_links:
        pd = target if target in definitions else def_shapes.get(target)
        if pd:
            materials[pd] = mat

    children = OrderedDict()
    child_set = set()
    for parent, child in nauo:
        if parent not in definitions or child not in definitions:
            raise ValueError("Assembly link references a missing product definition")
        children.setdefault(parent, OrderedDict())
        children[parent][child] = children[parent].get(child, 0) + 1
        child_set.add(child)

    roots = [pd for pd in definitions if pd not in child_set and (pd in children or not nauo)]
    count = 0
    visited = set()

    def build(pd, qty, path):
        nonlocal count
        if pd in path:
            raise ValueError("STEP assembly contains a cycle")
        if len(path) > 50:
            raise ValueError("STEP assembly exceeds 50 hierarchy levels")
        if count >= max_nodes:
            raise ValueError(f"STEP assembly exceeds the {max_nodes}-node limit")
        count += 1
        visited.add(pd)
        p = product_of(pd) or {"part_number": None, "name": f"Definition #{pd}", "description": None}
        kids = []
        for c, q in children.get(pd, {}).items():
            kids.append(build(c, q, path | {pd}))
        return {**p, "quantity": qty, "material": materials.get(pd),
                "item_type": "assembly" if kids else "part", "children": kids}

    tree = [build(r, 1, frozenset()) for r in roots]
    if any(pd not in visited for pd in children):
        raise ValueError("STEP assembly contains a disconnected cycle")
    unique_parts = len({id(product_of(pd)) for pd in definitions if product_of(pd)})
    return {
        "tree": tree,
        "unique_products": unique_parts,
        "assembly_links": len(nauo),
        "node_count": count,
        "truncated": False,
    }
