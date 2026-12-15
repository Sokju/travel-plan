import json
import os
import re
import sqlite3
from contextlib import asynccontextmanager, closing
from datetime import date as Date
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import urlsplit
from uuid import uuid4

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse, HTMLResponse
from pydantic import BaseModel, Field, StrictBool, field_validator

ROOT = Path(__file__).parent
DB = Path(os.getenv("TRAVEL_DB", ROOT / "data/plan.db"))
Time = Annotated[str, Field(pattern=r"^(([01]\d|2[0-3]):[0-5]\d)?$")]
Title = Annotated[str, Field(min_length=1, max_length=90, pattern=r"\S")]


class Item(BaseModel):
    time: Time
    name: Title
    url: str = Field(max_length=8192)
    memo: str = Field(max_length=4000)
    tag: Literal["", "선택"]
    done: StrictBool

    @field_validator("url")
    @classmethod
    def check_url(cls, value):
        if not value:
            return value
        url = urlsplit(value)
        host = url.netloc.lower()
        if url.scheme == "https" and "\\" not in value and (
            (host == "maps.app.goo.gl" and len(url.path) > 1)
            or (host == "goo.gl" and url.path.startswith("/maps/"))
            or re.fullmatch(r"maps\.google\.(com|com\.au|co\.kr)", host)
            or (re.fullmatch(r"(www\.)?google\.(com|com\.au|co\.kr)", host)
                and re.match(r"^/maps(/|$)", url.path))
        ):
            return value
        raise ValueError("Google Maps 링크를 확인하세요.")


class Day(BaseModel):
    date: Date
    title: Title
    rain: str = Field(max_length=4000)
    sunset: Time
    moonrise: Time
    items: list[Item] = Field(max_length=200)


class Plan(BaseModel):
    version: str
    days: list[Day] = Field(min_length=6, max_length=6)

    @field_validator("days")
    @classmethod
    def chronological(cls, days):
        if any(a.date >= b.date for a, b in zip(days, days[1:])):
            raise ValueError("날짜 순서를 확인하세요.")
        return days


@asynccontextmanager
async def lifespan(app):
    DB.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS plan (id INTEGER PRIMARY KEY, version TEXT, body TEXT)")
        seed = (ROOT / "itinerary.js").read_text().removeprefix("const seed = ")
        plan = Plan(version=uuid4().hex, days=json.loads(seed))
        db.execute("INSERT OR IGNORE INTO plan VALUES (1, ?, ?)", (plan.version, plan.model_dump_json()))
    yield


app = FastAPI(lifespan=lifespan, openapi_url=None)


@app.get("/api/plan")
def read():
    with closing(sqlite3.connect(DB)) as db:
        return json.loads(db.execute("SELECT body FROM plan WHERE id=1").fetchone()[0])


@app.put("/api/plan")
def save(plan: Plan, x_travel_edit: str = Header()):
    # 브라우저의 다른 출처에서는 CORS 사전 요청 없이 이 헤더를 보낼 수 없다.
    if x_travel_edit != "1":
        raise HTTPException(403)
    previous = plan.version
    plan.version = uuid4().hex
    with closing(sqlite3.connect(DB)) as db, db:
        result = db.execute("UPDATE plan SET version=?, body=? WHERE id=1 AND version=?",
                            (plan.version, plan.model_dump_json(), previous))
        if not result.rowcount:
            raise HTTPException(409)
    return {"version": plan.version}


@app.get("/")
@app.get("/index.html")
def index():
    return HTMLResponse((ROOT / "index.html").read_text().replace("<html lang=ko>", "<html lang=ko data-server>"))


@app.get("/{asset}")
def static_file(asset: str):
    if asset not in {"app.js", "sw.js", "icon.png", "manifest.webmanifest", "itinerary.js"}:
        raise HTTPException(404)
    return FileResponse(ROOT / asset)
