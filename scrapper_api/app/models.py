"""Response models. FastAPI turns these into the OpenAPI contract."""
from datetime import datetime
from pydantic import BaseModel


class Overview(BaseModel):
    ticker: str
    name: str
    exchange: str | None = None
    price: float
    change_1d_pct: float | None = None
    change_1w_pct: float | None = None
    market_cap: int | None = None
    pe_ratio: float | None = None
    eps: float | None = None
    revenue_growth_pct: float | None = None
    industry: str | None = None
    logo: str | None = None
    website: str | None = None
    open_price: float | None = None
    day_high: float | None = None
    day_low: float | None = None
    week_52_high: float | None = None
    week_52_low: float | None = None
    beta: float | None = None
    dividend_yield_pct: float | None = None
    gross_margin_pct: float | None = None
    net_margin_pct: float | None = None
    roe_pct: float | None = None
    debt_to_equity: float | None = None
    last_updated: datetime


class PricePoint(BaseModel):
    date: str
    close: float


class PricesResponse(BaseModel):
    ticker: str
    range: str
    points: list[PricePoint]
    last_updated: datetime


class Article(BaseModel):
    headline: str
    publisher: str | None = None
    published_at: datetime | None = None
    url: str
    summary: str | None = None


class NewsResponse(BaseModel):
    ticker: str
    articles: list[Article]
    last_updated: datetime


class AnalystConsensus(BaseModel):
    period: str
    strong_buy: int
    buy: int
    hold: int
    sell: int
    strong_sell: int


class EarningsQuarter(BaseModel):
    period: str
    quarter: int | None = None
    year: int | None = None
    actual: float | None = None
    estimate: float | None = None
    surprise_pct: float | None = None


class CompanyInsightsResponse(BaseModel):
    ticker: str
    peers: list[str]
    recommendations: AnalystConsensus | None = None
    earnings: list[EarningsQuarter]
    last_updated: datetime