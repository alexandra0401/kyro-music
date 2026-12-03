from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class GeneroBase(BaseModel):
    nombre: str = Field(..., min_length=2, max_length=60, examples=["Salsa"])
    color: str = Field("#39a900", pattern=r"^#[0-9A-Fa-f]{6}$", description="Color en hexadecimal", examples=["#e91e63"])


class GeneroCreate(GeneroBase):
    pass


class GeneroUpdate(BaseModel):
    nombre: Optional[str] = Field(None, min_length=2, max_length=60, examples=["Salsa"])
    color: Optional[str] = Field(None, pattern=r"^#[0-9A-Fa-f]{6}$", examples=["#e91e63"])


class GeneroOut(BaseModel):
    id: int
    nombre: str
    color: str

    model_config = ConfigDict(from_attributes=True)
