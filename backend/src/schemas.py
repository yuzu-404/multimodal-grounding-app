from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator

Coordinate = Annotated[int, Field(strict=True, ge=0, le=1000)]


class GroundedBox(BaseModel):
    label: str
    box_2d: tuple[Coordinate, Coordinate, Coordinate, Coordinate]
    severity: Literal["LOW", "MED", "HIGH"]

    @field_validator("box_2d")
    @classmethod
    def validate_box_order(cls, box):
        ymin, xmin, ymax, xmax = box
        if ymin >= ymax or xmin >= xmax:
            raise ValueError("Box must have a positive width and height.")
        return box