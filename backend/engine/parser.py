"""
Prompt parser for extracting SAM robot specification requirements from natural language.
"""
from dataclasses import dataclass
from typing import Optional, Dict, Any, List
import re


@dataclass
class ParsedRequirements:
    """Extracted payload and runtime requirements from free-form text."""
    payload_kg: Optional[float]
    runtime_hrs: Optional[float]
    raw_prompt: str
    matched_patterns: List[str]
    confidence: float

    def to_dict(self) -> Dict[str, Any]:
        return {
            "payload_kg": self.payload_kg,
            "runtime_hrs": self.runtime_hrs,
            "raw_prompt": self.raw_prompt,
            "matched_patterns": self.matched_patterns,
            "confidence": round(self.confidence, 2)
        }


class PromptParser:
    """
    Regex and heuristic parser for extracting payload_kg and runtime_hrs from
    user prompts and natural language specifications.
    """

    PAYLOAD_PATTERNS = [
        # e.g., "payload: 25 kg", "payload = 25.5kg", "payload of 30 kg"
        (re.compile(r'(?:payload|capacity|carrying capacity|load)\s*(?:[:=]|\s+of|\s+is)?\s*(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilograms?|kilos?)?', re.IGNORECASE), "payload_keyword_with_value"),
        # e.g., "carry 20kg", "carries 20 kg", "carrying 15.5 kg"
        (re.compile(r'carry(?:ing|ies)?\s*(?:up to\s*)?(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilograms?|kilos?)?', re.IGNORECASE), "carry_verb"),
        # e.g., "25kg", "25.5 kg", "20 kilograms"
        (re.compile(r'(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilograms|kilos)\b', re.IGNORECASE), "unit_kg"),
    ]

    RUNTIME_PATTERNS = [
        # e.g., "runtime: 4 hrs", "runtime of 6 hours", "runtime = 5h"
        (re.compile(r'(?:runtime|battery life|endurance|duration|autonomy)\s*(?:[:=]|\s+of|\s+is)?\s*(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)?', re.IGNORECASE), "runtime_keyword_with_value"),
        # e.g., "run for 5 hours", "running 4 hrs"
        (re.compile(r'run(?:ning)?\s*(?:for\s*)?(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)', re.IGNORECASE), "run_verb"),
        # e.g., "4 hours", "3.5 hrs", "8 hr"
        (re.compile(r'(\d+(?:\.\d+)?)\s*(?:hours|hrs|hr)\b', re.IGNORECASE), "unit_hours"),
    ]

    @classmethod
    def parse(cls, prompt: str) -> ParsedRequirements:
        """
        Parses free-form text prompt to extract payload_kg and runtime_hrs.
        """
        if not prompt or not prompt.strip():
            return ParsedRequirements(
                payload_kg=None,
                runtime_hrs=None,
                raw_prompt="",
                matched_patterns=[],
                confidence=0.0
            )

        text = prompt.strip()
        found_payload: Optional[float] = None
        found_runtime: Optional[float] = None
        matched_patterns: List[str] = []

        # Parse payload
        for pattern, pattern_name in cls.PAYLOAD_PATTERNS:
            match = pattern.search(text)
            if match:
                try:
                    val = float(match.group(1))
                    found_payload = val
                    matched_patterns.append(f"payload:{pattern_name}")
                    break
                except (ValueError, IndexError):
                    continue

        # Parse runtime
        for pattern, pattern_name in cls.RUNTIME_PATTERNS:
            match = pattern.search(text)
            if match:
                try:
                    val = float(match.group(1))
                    found_runtime = val
                    matched_patterns.append(f"runtime:{pattern_name}")
                    break
                except (ValueError, IndexError):
                    continue

        # Calculate confidence score
        confidence = 0.0
        if found_payload is not None and found_runtime is not None:
            confidence = 1.0
        elif found_payload is not None or found_runtime is not None:
            confidence = 0.5

        return ParsedRequirements(
            payload_kg=found_payload,
            runtime_hrs=found_runtime,
            raw_prompt=text,
            matched_patterns=matched_patterns,
            confidence=confidence
        )
