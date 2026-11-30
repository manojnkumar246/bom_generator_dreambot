"""
Baseline Sizing Engine for Dreambot's Scalable Autonomous Mobile (SAM) Robot.

Implements volumetric payload exponent scaling and battery height extension logic,
and computes bounding data for URDF generator integration.
"""
from dataclasses import dataclass, field
from typing import Dict, Any, Optional
import math


@dataclass(frozen=True)
class URDFBounding:
    """Bounding representation optimized for URDF robot generators."""
    box_size: list[float]
    origin_xyz: list[float]
    origin_rpy: list[float]
    footprint_min: list[float]
    footprint_max: list[float]
    estimated_total_mass_kg: float
    inertia_tensor: Dict[str, float]
    collision_geometry: Dict[str, Any]
    visual_geometry: Dict[str, Any]
    urdf_xml_snippet: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "box_size": self.box_size,
            "origin_xyz": self.origin_xyz,
            "origin_rpy": self.origin_rpy,
            "footprint": {
                "min": self.footprint_min,
                "max": self.footprint_max
            },
            "estimated_total_mass_kg": self.estimated_total_mass_kg,
            "inertia_tensor": self.inertia_tensor,
            "collision": self.collision_geometry,
            "visual": self.visual_geometry,
            "urdf_xml_snippet": self.urdf_xml_snippet
        }


@dataclass(frozen=True)
class SizingResult:
    """Complete sizing metrics, dimensions, scale factors, and URDF bounding."""
    payload_kg: float
    runtime_hrs: float
    length_m: float
    width_m: float
    height_m: float
    height_with_volumetric_payload_m: float
    volume_m3: float
    alpha: float
    delta_energy_runtime_hrs: float
    battery_height_multiplier: float
    urdf_bounding: URDFBounding

    def to_dict(self) -> Dict[str, Any]:
        return {
            "input_requirements": {
                "payload_kg": self.payload_kg,
                "runtime_hrs": self.runtime_hrs
            },
            "scaled_dimensions": {
                "length_m": round(self.length_m, 4),
                "width_m": round(self.width_m, 4),
                "height_m": round(self.height_m, 4),
                "height_with_volumetric_payload_m": round(self.height_with_volumetric_payload_m, 4),
                "volume_m3": round(self.volume_m3, 6)
            },
            "scale_factors": {
                "alpha": round(self.alpha, 4),
                "delta_energy_runtime_hrs": round(self.delta_energy_runtime_hrs, 4),
                "battery_height_multiplier": round(self.battery_height_multiplier, 4),
                "volumetric_scale_factor": round(self.alpha ** 3, 4)
            },
            "urdf_bounding": self.urdf_bounding.to_dict()
        }


class BaselineSizingEngine:
    """
    Sizing engine for SAM (Scalable Autonomous Mobile) robot base.

    Baseline specifications:
      - Baseline Length (L_0) = 0.5 m
      - Baseline Width  (W_0) = 0.4 m
      - Baseline Height (H_0) = 0.3 m
      - Baseline Payload (M_0) = 10.0 kg
      - Baseline Runtime (E_0) = 2.0 hrs
      - Baseline Chassis Mass = 15.0 kg

    Formulas:
      - Volumetric payload scaling factor:
          alpha = (M / M_0) ** (1/3)
      - Chassis length & width:
          L = L_0 * alpha
          W = W_0 * alpha
      - Battery runtime differential:
          delta_E = max(0.0, runtime_hrs - E_0)
      - Battery height extension:
          H = H_0 * (1 + 0.15 * delta_E)
      - Optional volumetric height scaling:
          H_coupled = (H_0 * alpha) * (1 + 0.15 * delta_E)
    """

    BASELINE_LENGTH: float = 0.5
    BASELINE_WIDTH: float = 0.4
    BASELINE_HEIGHT: float = 0.3
    BASELINE_PAYLOAD_KG: float = 10.0
    BASELINE_RUNTIME_HRS: float = 2.0
    BASELINE_CHASSIS_MASS_KG: float = 15.0
    BATTERY_EXTENSION_COEFFICIENT: float = 0.15

    def __init__(
        self,
        baseline_length: float = BASELINE_LENGTH,
        baseline_width: float = BASELINE_WIDTH,
        baseline_height: float = BASELINE_HEIGHT,
        baseline_payload_kg: float = BASELINE_PAYLOAD_KG,
        baseline_runtime_hrs: float = BASELINE_RUNTIME_HRS,
        baseline_chassis_mass_kg: float = BASELINE_CHASSIS_MASS_KG,
        battery_extension_coeff: float = BATTERY_EXTENSION_COEFFICIENT,
        clamp_negative_delta_e: bool = True
    ):
        if baseline_length <= 0 or baseline_width <= 0 or baseline_height <= 0:
            raise ValueError("Baseline dimensions (length, width, height) must be strictly positive.")
        if baseline_payload_kg <= 0:
            raise ValueError("Baseline payload must be strictly positive.")
        if baseline_runtime_hrs < 0:
            raise ValueError("Baseline runtime cannot be negative.")

        self.l0 = baseline_length
        self.w0 = baseline_width
        self.h0 = baseline_height
        self.m0 = baseline_payload_kg
        self.e0 = baseline_runtime_hrs
        self.chassis_mass_0 = baseline_chassis_mass_kg
        self.coeff = battery_extension_coeff
        self.clamp_negative_delta_e = clamp_negative_delta_e

    def compute_alpha(self, payload_kg: float) -> float:
        """Computes volumetric exponent scaling factor: alpha = (M / M_0)**(1/3)."""
        if payload_kg < 0:
            raise ValueError(f"Payload ({payload_kg} kg) cannot be negative.")
        if payload_kg == 0:
            return 0.0
        return (payload_kg / self.m0) ** (1.0 / 3.0)

    def compute_delta_energy(self, runtime_hrs: float) -> float:
        """Computes delta E relative to baseline runtime."""
        if runtime_hrs < 0:
            raise ValueError(f"Runtime ({runtime_hrs} hrs) cannot be negative.")
        diff = runtime_hrs - self.e0
        if self.clamp_negative_delta_e:
            return max(0.0, diff)
        return diff

    def compute_battery_height(self, delta_e: float, alpha: Optional[float] = None) -> float:
        """
        Computes height with battery extension:
          H = H_0 * (1 + 0.15 * delta_E)
        If alpha is provided and > 0, returns the coupled height:
          H_coupled = H_0 * alpha * (1 + 0.15 * delta_E)
        """
        multiplier = 1.0 + (self.coeff * delta_e)
        if alpha is not None:
            return self.h0 * alpha * multiplier
        return self.h0 * multiplier

    def size_robot(
        self,
        payload_kg: float,
        runtime_hrs: float,
        scale_height_with_payload: bool = False,
        custom_length_m: Optional[float] = None,
        custom_width_m: Optional[float] = None,
        custom_height_m: Optional[float] = None
    ) -> SizingResult:
        """
        Executes sizing logic for SAM given required payload and runtime.

        Parameters:
          - payload_kg: Required carrying capacity in kilograms.
          - runtime_hrs: Required autonomous mission runtime in hours.
          - scale_height_with_payload: If False (default), scales height using
            H = H_0 * (1 + 0.15 * delta_E). If True, also applies volumetric factor alpha.
          - custom_length_m: Optional custom base length in meters (overrides L_0).
          - custom_width_m: Optional custom base width in meters (overrides W_0).
          - custom_height_m: Optional custom base height in meters (overrides H_0).

        Returns:
          SizingResult object containing scaled dimensions, scale factors, and URDF bounding data.
        """
        if payload_kg < 0:
            raise ValueError("Payload cannot be negative.")
        if runtime_hrs < 0:
            raise ValueError("Runtime cannot be negative.")

        alpha = self.compute_alpha(payload_kg)
        delta_e = self.compute_delta_energy(runtime_hrs)
        battery_multiplier = 1.0 + (self.coeff * delta_e)

        base_l = custom_length_m if (custom_length_m is not None and custom_length_m > 0) else self.l0
        base_w = custom_width_m if (custom_width_m is not None and custom_width_m > 0) else self.w0
        base_h = custom_height_m if (custom_height_m is not None and custom_height_m > 0) else self.h0

        # Scaled length and width based on volumetric alpha
        length = base_l * alpha
        width = base_w * alpha

        # Standard battery height extension: H = H_0 * (1 + 0.15 * delta_E)
        height_standard = base_h * battery_multiplier

        # Height with volumetric alpha coupled
        height_coupled = base_h * alpha * battery_multiplier

        chosen_height = height_coupled if scale_height_with_payload else height_standard

        volume = length * width * chosen_height

        urdf_bounding = self._build_urdf_bounding(
            length=length,
            width=width,
            height=chosen_height,
            payload_kg=payload_kg,
            delta_e=delta_e,
            alpha=alpha
        )

        return SizingResult(
            payload_kg=payload_kg,
            runtime_hrs=runtime_hrs,
            length_m=length,
            width_m=width,
            height_m=chosen_height,
            height_with_volumetric_payload_m=height_coupled,
            volume_m3=volume,
            alpha=alpha,
            delta_energy_runtime_hrs=delta_e,
            battery_height_multiplier=battery_multiplier,
            urdf_bounding=urdf_bounding
        )

    def _build_urdf_bounding(
        self,
        length: float,
        width: float,
        height: float,
        payload_kg: float,
        delta_e: float,
        alpha: float
    ) -> URDFBounding:
        """Constructs URDF bounding geometries, inertia tensors, and XML snippet."""
        # Estimate total robot mass: scaled chassis structure + battery cells + payload
        battery_mass_extra = delta_e * 2.5  # ~2.5 kg per extra operating hour of LiFePO4 cells
        scaled_chassis_mass = self.chassis_mass_0 * (alpha ** 3 if alpha > 0 else 1.0)
        total_mass = round(scaled_chassis_mass + payload_kg + battery_mass_extra, 3)

        # Origin for base_link: bottom rests on ground plane (Z = 0), center at Z = height / 2
        origin_xyz = [0.0, 0.0, round(height / 2.0, 4)]
        origin_rpy = [0.0, 0.0, 0.0]
        box_size = [round(length, 4), round(width, 4), round(height, 4)]

        # Principal moments of inertia for a homogeneous cuboid:
        # Ixx = (1/12) * m * (w^2 + h^2)
        # Iyy = (1/12) * m * (l^2 + h^2)
        # Izz = (1/12) * m * (l^2 + w^2)
        ixx = round((1.0 / 12.0) * total_mass * (width ** 2 + height ** 2), 6)
        iyy = round((1.0 / 12.0) * total_mass * (length ** 2 + height ** 2), 6)
        izz = round((1.0 / 12.0) * total_mass * (length ** 2 + width ** 2), 6)

        inertia_tensor = {
            "ixx": ixx,
            "iyy": iyy,
            "izz": izz,
            "ixy": 0.0,
            "ixz": 0.0,
            "iyz": 0.0
        }

        footprint_min = [round(-length / 2.0, 4), round(-width / 2.0, 4), 0.0]
        footprint_max = [round(length / 2.0, 4), round(width / 2.0, 4), round(height, 4)]

        collision_geometry = {
            "type": "box",
            "size": box_size,
            "origin_xyz": origin_xyz,
            "origin_rpy": origin_rpy
        }

        visual_geometry = {
            "type": "box",
            "size": box_size,
            "origin_xyz": origin_xyz,
            "origin_rpy": origin_rpy,
            "material": {
                "name": "dreambot_cyan",
                "color_rgba": [0.0, 0.75, 1.0, 0.9]
            }
        }

        urdf_xml = (
            f'<link name="base_link">\n'
            f'  <inertial>\n'
            f'    <origin xyz="{origin_xyz[0]} {origin_xyz[1]} {origin_xyz[2]}" rpy="0 0 0"/>\n'
            f'    <mass value="{total_mass}"/>\n'
            f'    <inertia ixx="{ixx}" ixy="0.0" ixz="0.0" iyy="{iyy}" iyz="0.0" izz="{izz}"/>\n'
            f'  </inertial>\n'
            f'  <visual>\n'
            f'    <origin xyz="{origin_xyz[0]} {origin_xyz[1]} {origin_xyz[2]}" rpy="0 0 0"/>\n'
            f'    <geometry>\n'
            f'      <box size="{box_size[0]} {box_size[1]} {box_size[2]}"/>\n'
            f'    </geometry>\n'
            f'    <material name="dreambot_cyan">\n'
            f'      <color rgba="0.0 0.75 1.0 0.9"/>\n'
            f'    </material>\n'
            f'  </visual>\n'
            f'  <collision>\n'
            f'    <origin xyz="{origin_xyz[0]} {origin_xyz[1]} {origin_xyz[2]}" rpy="0 0 0"/>\n'
            f'    <geometry>\n'
            f'      <box size="{box_size[0]} {box_size[1]} {box_size[2]}"/>\n'
            f'    </geometry>\n'
            f'  </collision>\n'
            f'</link>'
        )

        return URDFBounding(
            box_size=box_size,
            origin_xyz=origin_xyz,
            origin_rpy=origin_rpy,
            footprint_min=footprint_min,
            footprint_max=footprint_max,
            estimated_total_mass_kg=total_mass,
            inertia_tensor=inertia_tensor,
            collision_geometry=collision_geometry,
            visual_geometry=visual_geometry,
            urdf_xml_snippet=urdf_xml
        )
