import unittest

from cad_processor.step_parser import parse_step_structure
from .support import SAMPLES


class StepParserTests(unittest.TestCase):
    def test_exact_limit_is_complete_and_excess_does_not_silently_truncate(self):
        text = (SAMPLES / "engine-i4-1600.step").read_text()
        result = parse_step_structure(text, max_nodes=78)
        self.assertEqual(result["node_count"], 78)
        self.assertFalse(result["truncated"])
        with self.assertRaisesRegex(ValueError, "77-node limit"):
            parse_step_structure(text, max_nodes=77)

    def test_disconnected_cycles_are_rejected_instead_of_omitting_parts(self):
        text = """ISO-10303-21; DATA;
        #1=PRODUCT('P1','One','',());
        #2=PRODUCT_DEFINITION_FORMATION('','',#1);
        #3=PRODUCT_DEFINITION('','',#2,$);
        #4=PRODUCT('P2','Two','',());
        #5=PRODUCT_DEFINITION_FORMATION('','',#4);
        #6=PRODUCT_DEFINITION('','',#5,$);
        #7=NEXT_ASSEMBLY_USAGE_OCCURRENCE('','','',#3,#6,$);
        #8=NEXT_ASSEMBLY_USAGE_OCCURRENCE('','','',#6,#3,$);
        ENDSEC; END-ISO-10303-21;"""
        with self.assertRaisesRegex(ValueError, "cycle"):
            parse_step_structure(text)
