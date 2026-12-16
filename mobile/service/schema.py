"""Allowlisted wire records. HealthKit samples, GPS, raw FIT and account IDs stay off this API."""

from datetime import date
import re
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, AfterValidator, model_validator


def day_ok(s: str) -> str:
    date.fromisoformat(s[:10])
    return s


def clean(s: str) -> str:
    if not s.strip() or any(ord(c) < 32 for c in s):
        raise ValueError("bad text")
    return s


class Wire(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


Day = Annotated[str, Field(pattern=r"^(19|20|21)\d\d-\d\d-\d\d$"), AfterValidator(day_ok)]
Clock = Annotated[
    str,
    Field(pattern=r"^\d{4}-\d\d-\d\d[ T]([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,6})?)?(Z|[+-]\d\d:\d\d)?$"),
    AfterValidator(day_ok),
]
Id = Annotated[str, Field(pattern=r"^[A-Za-z0-9_.:-]{1,160}$")]
Text = Annotated[str, Field(max_length=80), AfterValidator(clean)]
Number = Annotated[float, Field(ge=0, le=1e7)]
Rate = Annotated[float, Field(gt=0, le=400)]
Minutes = Annotated[float, Field(ge=0, le=1440)]
Percent = Annotated[float, Field(ge=0, le=100)]
Count = Annotated[int, Field(ge=0, le=1000)]
FoodName = Annotated[str, Field(max_length=60), AfterValidator(clean)]
Load = Annotated[float, Field(ge=0, le=2000)]
Code = Annotated[int, Field(ge=0, le=65535)] | Annotated[str, Field(pattern=r"^[a-zA-Z0-9_]{1,90}$")]
Codes = Code | Annotated[list[Code | None], Field(max_length=12)]


class Pair(Wire):
    code: Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{16,128}$")]
    client: Literal["ios", "wechat"]


class Food(Wire):
    name: FoodName
    amount: float | None = Field(default=None, ge=0.01, le=10000)
    kcal: float | None = Field(default=None, ge=0, le=1000)
    protein: Percent | None = None
    carbs: Percent | None = None
    fat: Percent | None = None
    fiber: Percent | None = None


class Meal(Wire):
    id: Id
    date: Day
    slot: int = Field(ge=0, le=3)
    items: list[Food] = Field(min_length=1, max_length=40)
    net: float | None = Field(default=None, ge=1, le=10000)
    sample: bool = False

    @model_validator(mode="after")
    def real(self):
        if self.sample:
            raise ValueError("no demonstration meals")
        return self


class Lift(Wire):
    move: Annotated[str, Field(pattern=r"^[a-z_]{1,60}$")] | None
    specific: str = Field(max_length=80)
    sets: int = Field(ge=1, le=100)
    reps: int | None = Field(default=None, ge=1, le=1000)
    kg: Load | None = None
    bw: bool
    edited: bool
    indexes: list[Annotated[int, Field(ge=0, lt=1000)]] = Field(max_length=1000)

    @model_validator(mode="after")
    def logic(self):
        if self.bw and self.kg is not None or self.move is None and (self.edited or self.sets != 1):
            raise ValueError("invalid load or movement")
        return self


class Edit(Wire):
    id: Id
    base: str = Field(min_length=1, max_length=250000)
    rows: list[Lift] = Field(max_length=1100)


class Notes(Wire):
    meals: list[Meal] = Field(max_length=3000)
    edits: list[Edit] = Field(max_length=1500)

    @model_validator(mode="after")
    def unique(self):
        for part in (self.meals, self.edits):
            if len({r.id for r in part}) != len(part):
                raise ValueError("duplicate")
        return self


class Sleep(Wire):
    date: Day
    start: Clock | None = None
    end: Clock | None = None
    total_min: Minutes | None = None
    deep_min: Minutes | None = None
    light_min: Minutes | None = None
    rem_min: Minutes | None = None
    awake_min: Minutes | None = None
    score: Percent | None = None


class Daily(Wire):
    date: Day
    steps: Number | None = None
    resting_hr: Rate | None = None
    min_hr: Rate | None = None
    max_hr: Rate | None = None
    stress_avg: Percent | None = None


class Correction(Wire):
    duration_sec: Number
    reason: Text


class Machine(Wire):
    duration_sec: Number | None = None
    distance_m: Number | None = None


class WorkSet(Wire):
    set_type: Literal["active"]
    category: Codes | None = None
    category_subtype: Codes | None = None
    start_time: Clock | None = None
    duration: Number | None = None
    repetitions: Count | None = None
    weight: Load | None = None


class Fit(Wire):
    set_mesgs: list[WorkSet] = Field(max_length=1000)


class DTO(Wire):
    activeSets: Count | None = None


class Summary(Wire):
    summaryDTO: DTO


class Garmin(Wire):
    fit: Fit
    summary: Summary


class Activity(Wire):
    id: Id | None = None
    type: Text
    start_local: Clock | Day
    start_gmt: Clock | None = None
    start_precision: Literal["date"] | None = None
    duration_sec: Number | None = None
    elapsed_sec: Number | None = None
    distance_m: Number | None = None
    avg_hr: Rate | None = None
    max_hr: Rate | None = None
    correction: Correction | None = None
    manual_activity: Machine | None = None
    garmin: Garmin | None = None


class Coverage(Wire):
    activities: list[Day] = Field(max_length=190)
    partial: list[Day] = Field(default_factory=list, max_length=190)


class Archive(Wire):
    as_of: Day
    provider: Literal["apple", "garmin", "local"]
    sleep: list[Sleep] = Field(max_length=190)
    daily: list[Daily] = Field(max_length=190)
    activities: list[Activity] = Field(max_length=2500)
    coverage: Coverage

    @model_validator(mode="after")
    def horizon(self):
        dates = [r.date for r in self.sleep + self.daily]
        dates.extend(a.start_local[:10] for a in self.activities)
        dates.extend(self.coverage.activities + self.coverage.partial)
        if self.provider == "local" and dates or self.provider == "apple" and self.coverage.activities:
            raise ValueError("provider")
        end = date.fromisoformat(self.as_of)
        if any(not 0 <= (end - date.fromisoformat(s)).days < 190 for s in dates):
            raise ValueError("too much history")
        ids = [row.id for row in self.activities if row.id is not None]
        if len(set(ids)) != len(ids) or any(re.match(r"^demo-", i) for i in ids):
            raise ValueError("sample or duplicate")
        return self


class Update(Wire):
    revision: int = Field(ge=0, le=2**53 - 1)
    archive: Archive | None = None
    notes: Notes
