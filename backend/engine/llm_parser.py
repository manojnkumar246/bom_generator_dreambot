"""
LLM Prompt Parser using Google Gemini API for Dreambot SAM Builder.
Extracts payload, runtime, and dimensional constraints (feet/meters) from natural language prompts.
Includes resilient fallback heuristic parser when API key is unconfigured or offline.
"""
from dataclasses import dataclass
from typing import Optional, Dict, Any
import os
import re
import json
from pydantic import BaseModel, Field

# 1 foot = 0.3048 meters
FEET_TO_METERS = 0.3048
METERS_TO_FEET = 1.0 / 0.3048


class ParsedRobotSpecs(BaseModel):
    """Pydantic model for structured Gemini LLM parsing."""
    payload_kg: Optional[float] = Field(
        default=None,
        description="Target carrying payload in kilograms (kg)"
    )
    runtime_hrs: Optional[float] = Field(
        default=None,
        description="Required autonomous operational runtime in hours"
    )
    length_feet: Optional[float] = Field(
        default=None,
        description="Chassis length in feet (e.g. 3.0)"
    )
    width_feet: Optional[float] = Field(
        default=None,
        description="Chassis width in feet (e.g. 4.0)"
    )
    height_feet: Optional[float] = Field(
        default=None,
        description="Chassis height in feet (e.g. 6.0)"
    )
    robot_type: Optional[str] = Field(
        default=None,
        description="Identified robot application or role (e.g. warehouse delivery robot)"
    )
    notes: Optional[str] = Field(
        default=None,
        description="Additional context or constraints noted in prompt"
    )


@dataclass
class LLMParseResult:
    """Consolidated parse output with metric and imperial units."""
    payload_kg: Optional[float]
    runtime_hrs: Optional[float]
    length_feet: Optional[float]
    width_feet: Optional[float]
    height_feet: Optional[float]
    length_m: Optional[float]
    width_m: Optional[float]
    height_m: Optional[float]
    robot_type: Optional[str]
    parser_source: str
    confidence: float
    raw_prompt: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "payload_kg": self.payload_kg,
            "runtime_hrs": self.runtime_hrs,
            "length_feet": f"{self.length_feet} ft" if self.length_feet is not None else None,
            "width_feet": f"{self.width_feet} ft" if self.width_feet is not None else None,
            "height_feet": f"{self.height_feet} ft" if self.height_feet is not None else None,
            "numeric_dimensions_feet": {
                "length": self.length_feet,
                "width": self.width_feet,
                "height": self.height_feet
            },
            "converted_dimensions_meters": {
                "length_m": round(self.length_m, 4) if self.length_m is not None else None,
                "width_m": round(self.width_m, 4) if self.width_m is not None else None,
                "height_m": round(self.height_m, 4) if self.height_m is not None else None
            },
            "robot_type": self.robot_type,
            "parser_source": self.parser_source,
            "confidence": round(self.confidence, 2),
            "raw_prompt": self.raw_prompt
        }


class GeminiPromptParser:
    """
    Parses robotics requirements from free-form user text using Gemini API
    with fallback heuristics for offline and pre-configured environments.
    """

    MODEL_NAME = "gemini-2.5-flash"

    @classmethod
    def parse(
        cls,
        prompt: str,
        api_key: Optional[str] = None
    ) -> LLMParseResult:
        """
        Parses free-form user prompt into payload_kg, runtime_hrs, and dimensions in feet and meters.
        Attempts Gemini API first; falls back to robust regex heuristics if key is absent or API errors.
        """
        if not prompt or not prompt.strip():
            return LLMParseResult(
                payload_kg=None,
                runtime_hrs=None,
                length_feet=None,
                width_feet=None,
                height_feet=None,
                length_m=None,
                width_m=None,
                height_m=None,
                robot_type=None,
                parser_source="none",
                confidence=0.0,
                raw_prompt=prompt
            )

        text = prompt.strip()
        key = api_key or os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")

        if key:
            try:
                return cls._parse_with_gemini(text, key)
            except Exception as e:
                # Log or note error, then use fallback
                return cls._parse_with_heuristics(text, parser_source=f"heuristic_fallback (Gemini API error: {str(e)[:50]})")
        else:
            return cls._parse_with_heuristics(text, parser_source="heuristic_parser (Set GEMINI_API_KEY for LLM mode)")

    @classmethod
    def _parse_with_gemini(cls, prompt: str, api_key: str) -> LLMParseResult:
        """Invokes Google GenAI SDK with structured schema output."""
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        system_prompt = (
            "You are an expert robotics specification parser for Dreambot's SAM robot platform. "
            "Extract the requested parameters: payload_kg, runtime_hrs, length_feet, width_feet, height_feet. "
            "Carefully handle typos such as 'lenght', 'feett', 'widht', 'heigth'. "
            "If dimensions are in feet, extract the numeric value into length_feet, width_feet, height_feet. "
            "If payload is in lbs, convert to kg (1 lb = 0.453592 kg). "
            "If runtime is in minutes, convert to hours (e.g. 120 mins = 2 hrs)."
        )

        response = client.models.generate_content(
            model=cls.MODEL_NAME,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ParsedRobotSpecs,
                system_instruction=system_prompt,
                temperature=0.1
            )
        )

        # Parse JSON output from Gemini
        data = json.loads(response.text)
        payload_kg = data.get("payload_kg")
        runtime_hrs = data.get("runtime_hrs")
        length_ft = data.get("length_feet")
        width_ft = data.get("width_feet")
        height_ft = data.get("height_feet")
        robot_type = data.get("robot_type")

        # Metric conversions
        length_m = length_ft * FEET_TO_METERS if length_ft is not None else None
        width_m = width_ft * FEET_TO_METERS if width_ft is not None else None
        height_m = height_ft * FEET_TO_METERS if height_ft is not None else None

        return LLMParseResult(
            payload_kg=payload_kg,
            runtime_hrs=runtime_hrs,
            length_feet=length_ft,
            width_feet=width_ft,
            height_feet=height_ft,
            length_m=length_m,
            width_m=width_m,
            height_m=height_m,
            robot_type=robot_type,
            parser_source=f"gemini_api ({cls.MODEL_NAME})",
            confidence=1.0,
            raw_prompt=prompt
        )

    @classmethod
    def _parse_with_heuristics(cls, text: str, parser_source: str) -> LLMParseResult:
        """
        Regex heuristic parser capable of extracting payload, runtime,
        and misspelled feet dimensions (e.g. 'lenght of 3 feet', 'width of 4 feett').
        """
        # 1. Payload regex
        payload_match = re.search(
            r'(?:payload|capacity|load|carrying|carry(?:ing)?|carries)?\s*(?:[:=]|\s+of|\s+is)?\s*(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilograms?|kilos?)\b',
            text,
            re.IGNORECASE
        )
        if not payload_match:
            payload_match = re.search(r'(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilograms?)\b', text, re.IGNORECASE)

        payload_kg = float(payload_match.group(1)) if payload_match else None

        # 2. Runtime regex
        runtime_match = re.search(
            r'(?:runtime|battery|autonomy|duration|for|running|run)?\s*(?:[:=]|\s+of|\s+is)?\s*(\d+(?:\.\d+)?)\s*(?:hrs?|hours?|h\b)',
            text,
            re.IGNORECASE
        )
        runtime_hrs = float(runtime_match.group(1)) if runtime_match else None

        # 3. Length in feet regex (supports 'lenght', 'length', 'feett', 'feet', 'ft', 'foot')
        length_match = re.search(
            r'(?:lenght|length)\s*(?:[:=]|\s+of|\s+is)?\s*(\d+(?:\.\d+)?)\s*(?:feett?|feet|foot|ft)\b',
            text,
            re.IGNORECASE
        )
        if not length_match:
            length_match = re.search(r'(\d+(?:\.\d+)?)\s*(?:feett?|feet|foot|ft)\s*(?:long|in\s*lenght|in\s*length)', text, re.IGNORECASE)

        length_ft = float(length_match.group(1)) if length_match else None

        # 4. Width in feet regex (supports 'widht', 'width', 'feett', 'feet', 'ft', 'foot')
        width_match = re.search(
            r'(?:widht|width)\s*(?:[:=]|\s+of|\s+is)?\s*(\d+(?:\.\d+)?)\s*(?:feett?|feet|foot|ft)\b',
            text,
            re.IGNORECASE
        )
        if not width_match:
            width_match = re.search(r'(\d+(?:\.\d+)?)\s*(?:feett?|feet|foot|ft)\s*(?:wide|in\s*widht|in\s*width)', text, re.IGNORECASE)

        width_ft = float(width_match.group(1)) if width_match else None

        # 5. Height in feet regex (supports 'heigth', 'height', 'feett', 'feet', 'ft', 'foot')
        height_match = re.search(
            r'(?:heigth|height|tall|tallness)\s*(?:[:=]|\s+of|\s+is)?\s*(\d+(?:\.\d+)?)\s*(?:feett?|feet|foot|ft)\b',
            text,
            re.IGNORECASE
        )
        if not height_match:
            height_match = re.search(r'(\d+(?:\.\d+)?)\s*(?:feett?|feet|foot|ft)\s*(?:tall|high|in\s*height)', text, re.IGNORECASE)

        height_ft = float(height_match.group(1)) if height_match else None

        # 6. Robot role / application
        robot_type = None
        role_match = re.search(r'(?:a|an)\s+([a-zA-Z\s]+(?:robot|agv|amr|courier|vehicle|mover|carrier))', text, re.IGNORECASE)
        if role_match:
            robot_type = role_match.group(1).strip()

        # Conversions
        length_m = length_ft * FEET_TO_METERS if length_ft is not None else None
        width_m = width_ft * FEET_TO_METERS if width_ft is not None else None
        height_m = height_ft * FEET_TO_METERS if height_ft is not None else None

        # Confidence computation
        found_count = sum(1 for x in [payload_kg, runtime_hrs, length_ft, width_ft, height_ft] if x is not None)
        confidence = min(1.0, found_count / 5.0 + 0.2) if found_count > 0 else 0.0

        return LLMParseResult(
            payload_kg=payload_kg,
            runtime_hrs=runtime_hrs,
            length_feet=length_ft,
            width_feet=width_ft,
            height_feet=height_ft,
            length_m=length_m,
            width_m=width_m,
            height_m=height_m,
            robot_type=robot_type,
            parser_source=parser_source,
            confidence=confidence,
            raw_prompt=text
        )
