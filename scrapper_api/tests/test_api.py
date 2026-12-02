"""Offline tests: no network, no API keys. Run from scrapper_api:  python -m pytest tests/test_api.py -v"""
from datetime import date, datetime, timedelta, timezone
import threading
import time
import httpx
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from app import main as main_module
from app.abstract_classes import InsightsProvider, MarketDataProvider, NewsProvider
from app.combined import CombinedProvider
from app.errors import ProviderError, TickerNotFound
from app.finnhub import FinnhubProvider, _exchange_name, _http_url, _publisher_from_url
from app.main import app, get_insights_provider, get_market_provider, get_news_provider, normalize_ticker
from app.models import Article, PricePoint
from app.news_links import MAX_HOPS, LinkResolver
from app.yahoo import YahooPriceProvider, _weekly


# ======================= helpers =======================

class StubProvider(MarketDataProvider, NewsProvider, InsightsProvider):
    """Fake provider for the API tests. Raises `error` from every method if given."""

    def __init__(self, error=None):
        self.error, self.seen = error, []

    def _check(self, ticker):
        self.seen.append(ticker)
        if self.error:
            raise self.error

    def get_overview(self, ticker):
        self._check(ticker)
        return {"ticker": ticker, "name": "Apple Inc.", "exchange": "NASDAQ", "price": 231.45}

    def get_prices(self, ticker, range_):
        self._check(ticker)
        return [PricePoint(date="2026-10-01", close=230.0), PricePoint(date="2026-10-02", close=231.45)]

    def get_news(self, ticker, limit):
        self._check(ticker)
        return [Article(headline="h", publisher="Reuters", url="https://x.test/a",
                        published_at=datetime(2026, 9, 16, tzinfo=timezone.utc))]

    def get_insights(self, ticker):
        self._check(ticker)
        return {
            "peers": ["MSFT", "GOOGL"],
            "recommendations": {
                "period": "2026-10-01",
                "strong_buy": 15,
                "buy": 20,
                "hold": 8,
                "sell": 1,
                "strong_sell": 0,
            },
            "earnings": [
                {
                    "period": "2026-09-30",
                    "quarter": 3,
                    "year": 2026,
                    "actual": 1.85,
                    "estimate": 1.77,
                    "surprise_pct": 4.52,
                }
            ],
        }


@pytest.fixture
def use_provider():
    def _use(provider):
        app.dependency_overrides[get_market_provider] = lambda: provider
        app.dependency_overrides[get_news_provider] = lambda: provider
        app.dependency_overrides[get_insights_provider] = lambda: provider
        return TestClient(app)
    yield _use
    app.dependency_overrides.clear()


# ======================= ticker normalization =======================

@pytest.mark.parametrize(("raw", "expected"), [
    (" $aapl ", "AAPL"), ("AAPL", "AAPL"), ("$ nke ", "NKE"), ("brk.b", "BRK-B"), ("BRK-B", "BRK-B"),
])
def test_normalize_ticker(raw, expected):
    assert normalize_ticker(raw) == expected


# ======================= API endpoints (stub provider) =======================

def test_health(use_provider):
    assert use_provider(StubProvider()).get("/health").json() == {"status": "ok"}


def test_overview_endpoint_normalizes_ticker(use_provider):
    provider = StubProvider()
    r = use_provider(provider).get("/companies/$aapl/overview")
    assert r.status_code == 200 and r.json()["ticker"] == "AAPL" and "last_updated" in r.json()
    assert provider.seen == ["AAPL"]


def test_prices_endpoint_defaults_to_one_month(use_provider):
    body = use_provider(StubProvider()).get("/companies/AAPL/prices").json()
    assert body["range"] == "1M" and body["ticker"] == "AAPL" and len(body["points"]) == 2


@pytest.mark.parametrize("range_", ["1W", "1M", "1Y", "5Y"])
def test_prices_endpoint_accepts_every_range(use_provider, range_):
    assert use_provider(StubProvider()).get(f"/companies/AAPL/prices?range={range_}").json()["range"] == range_


def test_news_endpoint(use_provider):
    r = use_provider(StubProvider()).get("/companies/AAPL/news")
    assert r.status_code == 200 and r.json()["articles"][0]["publisher"] == "Reuters"


def test_insights_endpoint_normalizes_ticker(use_provider):
    provider = StubProvider()
    r = use_provider(provider).get("/companies/$aapl/insights")
    assert r.status_code == 200
    body = r.json()
    assert body["ticker"] == "AAPL"
    assert body["peers"] == ["MSFT", "GOOGL"]
    assert body["recommendations"]["strong_buy"] == 15
    assert body["earnings"][0]["period"] == "2026-09-30"
    assert "last_updated" in body
    assert provider.seen == ["AAPL"]


@pytest.mark.parametrize("url", [
    "/companies/AAPL/prices?range=9Y", "/companies/AAPL/prices?range=1w",
    "/companies/AAPL/news?limit=0", "/companies/AAPL/news?limit=21", "/companies/AAPL/news?limit=abc",
])
def test_invalid_query_parameters_return_422(use_provider, url):
    assert use_provider(StubProvider()).get(url).status_code == 422


@pytest.mark.parametrize("limit", [1, 20])
def test_news_limit_boundaries_are_accepted(use_provider, limit):
    assert use_provider(StubProvider()).get(f"/companies/AAPL/news?limit={limit}").status_code == 200


@pytest.mark.parametrize(("error", "status"), [(TickerNotFound("ZZZZ"), 404), (ProviderError("down"), 502)])
@pytest.mark.parametrize("path", ["overview", "prices", "news", "insights"])
def test_provider_errors_map_to_http_status(use_provider, error, status, path):
    r = use_provider(StubProvider(error)).get(f"/companies/AAPL/{path}")
    assert r.status_code == status and "detail" in r.json()


@pytest.mark.parametrize("path", ["overview", "prices", "news", "insights"])
def test_missing_key_returns_503(monkeypatch, path):
    monkeypatch.setattr(main_module, "_provider", None)
    app.dependency_overrides.clear()
    r = TestClient(app).get(f"/companies/AAPL/{path}")
    assert r.status_code == 503 and "FINNHUB_API_KEY" in r.json()["detail"]


def test_openapi_lists_every_endpoint(use_provider):
    paths = use_provider(StubProvider()).get("/openapi.json").json()["paths"]
    for p in [
        "/health",
        "/companies/{ticker}/overview",
        "/companies/{ticker}/prices",
        "/companies/{ticker}/news",
        "/companies/{ticker}/insights",
    ]:
        assert p in paths


def test_main_needs_only_the_finnhub_key(monkeypatch):
    monkeypatch.delenv("FINNHUB_API_KEY", raising=False)
    assert main_module._build_provider() is None
    monkeypatch.setenv("FINNHUB_API_KEY", "abc")
    assert isinstance(main_module._build_provider(), CombinedProvider)


def test_combined_provider_routes_to_the_right_source():
    fundamentals, prices = StubProvider(), StubProvider()
    combined = CombinedProvider(fundamentals=fundamentals, prices=prices)
    combined.get_overview("AAPL")
    combined.get_prices("NKE", "1Y")
    combined.get_news("SBUX", 5)
    combined.get_insights("MSFT")
    assert fundamentals.seen == ["AAPL", "SBUX", "MSFT"] and prices.seen == ["NKE"]


# ======================= Finnhub adapter =======================

PROFILE = {"name": "Apple Inc", "exchange": "NASDAQ NMS - GLOBAL MARKET", "marketCapitalization": 3_400_000.0}
METRICS = {"metric": {"peBasicExclExtraTTM": 34.8, "epsBasicExclExtraItemsTTM": 6.65,
                      "revenueGrowthTTMYoy": 6.1, "5DayPriceReturnDaily": -0.844}}
QUOTE = {"c": 231.45, "dp": 1.2043}


class FakeLinks:
    """Stands in for LinkResolver in the FinnhubProvider tests; LinkResolver has its own tests."""

    def __init__(self, redirects=None):
        self.redirects, self.asked = redirects or {}, []

    def resolve(self, urls, deadline):
        self.asked.append(list(urls))
        return {u: self.redirects[u] for u in urls if u in self.redirects}


def finnhub_with(monkeypatch, responder, redirects=None):
    provider = FinnhubProvider("secret-key", links=FakeLinks(redirects))
    monkeypatch.setattr(provider, "_http_get", responder)
    return provider


def overview_router(profile=PROFILE, metrics=METRICS, quote=QUOTE):
    return lambda path, params: {"/stock/profile2": profile, "/stock/metric": metrics, "/quote": quote}[path]


def test_finnhub_overview_parsing(monkeypatch):
    o = finnhub_with(monkeypatch, overview_router()).get_overview("AAPL")
    assert (o["name"], o["exchange"], o["price"]) == ("Apple Inc", "NASDAQ", 231.45)
    assert (o["change_1d_pct"], o["change_1w_pct"]) == (1.2, -0.84)
    assert o["market_cap"] == 3_400_000_000_000  # Finnhub reports millions
    assert (o["pe_ratio"], o["eps"], o["revenue_growth_pct"]) == (34.8, 6.65, 6.1)


def test_finnhub_asks_for_share_classes_with_a_dot(monkeypatch):
    symbols = []

    def responder(path, params):
        symbols.append(params["symbol"])
        return overview_router()(path, params)

    o = finnhub_with(monkeypatch, responder).get_overview("BRK-B")
    assert symbols == ["BRK.B", "BRK.B", "BRK.B"]
    assert o["ticker"] == "BRK-B"  # the rest of TickerLens keeps the dash


def test_finnhub_metric_name_fallbacks(monkeypatch):
    metrics = {"metric": {"peTTM": 20.0, "epsTTM": 5.0, "revenueGrowthQuarterlyYoy": 3.3}}
    o = finnhub_with(monkeypatch, overview_router(metrics=metrics)).get_overview("AAPL")
    assert (o["pe_ratio"], o["eps"], o["revenue_growth_pct"]) == (20.0, 5.0, 3.3)


def test_finnhub_missing_figures_become_none(monkeypatch):
    o = finnhub_with(monkeypatch, overview_router(profile={"name": "Loss Co"}, metrics={}, quote={"c": 10.0})).get_overview("LOSS")
    assert o["price"] == 10.0
    assert all(o[k] is None for k in (
        "pe_ratio", "eps", "revenue_growth_pct", "market_cap", "exchange",
        "change_1d_pct", "change_1w_pct", "industry", "logo", "website",
        "open_price", "day_high", "day_low", "week_52_high", "week_52_low",
        "beta", "dividend_yield_pct", "gross_margin_pct", "net_margin_pct",
        "roe_pct", "debt_to_equity",
    ))


def test_finnhub_overview_extended_fields_use_no_extra_calls(monkeypatch):
    paths = []
    profile = {
        **PROFILE,
        "finnhubIndustry": "  Technology  ",
        "logo": " https://static2.finnhub.io/file/logo/AAPL.png ",
        "weburl": "https://www.apple.com/",
    }
    metrics = {"metric": {
        **METRICS["metric"],
        "52WeekHigh": 260.1,
        "52WeekLow": 164.08,
        "beta": 1.24,
        "dividendYieldIndicatedAnnual": 0.44,
        "grossMarginTTM": 46.21,
        "netProfitMarginTTM": 24.3,
        "roeTTM": 157.41,
        "totalDebt/totalEquityQuarterly": 1.52,
    }}
    quote = {**QUOTE, "o": 230.1, "h": 233.25, "l": 229.5}

    def responder(path, params):
        paths.append(path)
        return overview_router(profile=profile, metrics=metrics, quote=quote)(path, params)

    o = finnhub_with(monkeypatch, responder).get_overview("AAPL")
    assert paths == ["/stock/profile2", "/stock/metric", "/quote"]
    assert o["industry"] == "Technology"
    assert o["logo"] == "https://static2.finnhub.io/file/logo/AAPL.png"
    assert o["website"] == "https://www.apple.com/"
    assert (o["open_price"], o["day_high"], o["day_low"]) == (230.1, 233.25, 229.5)
    assert (o["week_52_high"], o["week_52_low"], o["beta"]) == (260.1, 164.08, 1.24)
    assert o["dividend_yield_pct"] == 0.44
    assert (o["gross_margin_pct"], o["net_margin_pct"], o["roe_pct"]) == (46.21, 24.3, 157.41)
    assert o["debt_to_equity"] == 1.52


def test_finnhub_overview_extended_metric_fallbacks(monkeypatch):
    metrics = {"metric": {
        "currentDividendYieldTTM": 0.55,
        "grossMarginAnnual": 44.1,
        "netProfitMarginAnnual": 22.8,
        "roeRfy": 140.5,
        "totalDebt/totalEquityAnnual": 1.75,
    }}
    o = finnhub_with(monkeypatch, overview_router(metrics=metrics)).get_overview("AAPL")
    assert o["dividend_yield_pct"] == 0.55
    assert o["gross_margin_pct"] == 44.1
    assert o["net_margin_pct"] == 22.8
    assert o["roe_pct"] == 140.5
    assert o["debt_to_equity"] == 1.75


def test_finnhub_overview_rejects_bad_urls_blank_industry_and_nonpositive_quote_bounds(monkeypatch):
    profile = {
        **PROFILE,
        "finnhubIndustry": "   ",
        "logo": "javascript:alert(1)",
        "weburl": "www.apple.com",
    }
    quote = {"c": 100.0, "o": 0, "h": -5.0, "l": 0.0}
    o = finnhub_with(monkeypatch, overview_router(profile=profile, metrics={}, quote=quote)).get_overview("AAPL")
    assert o["industry"] is None
    assert o["logo"] is None and o["website"] is None
    assert (o["open_price"], o["day_high"], o["day_low"]) == (None, None, None)


@pytest.mark.parametrize(("raw", "expected"), [
    ("https://www.apple.com/", "https://www.apple.com/"),
    ("  http://example.com/logo.png  ", "http://example.com/logo.png"),
    ("javascript:alert(1)", None),
    ("ftp://example.com/logo.png", None),
    ("www.apple.com", None),
    ("https://", None),
    ("https://[bad", None),
    ("https://example.com/a b", None),
    ("", None),
    ("   ", None),
    (None, None),
    (123, None),
])
def test_http_url_validation(raw, expected):
    assert _http_url(raw) == expected


def test_finnhub_unknown_ticker_and_zero_price(monkeypatch):
    with pytest.raises(TickerNotFound):
        finnhub_with(monkeypatch, overview_router(profile={})).get_overview("ZZZZ")
    with pytest.raises(ProviderError):
        finnhub_with(monkeypatch, overview_router(quote={"c": 0})).get_overview("AAPL")


@pytest.mark.parametrize(("raw", "expected"), [
    ("NASDAQ NMS - GLOBAL MARKET", "NASDAQ"), ("NEW YORK STOCK EXCHANGE, INC.", "NYSE"),
    ("NYSE ARCA", "NYSE"), ("TORONTO STOCK EXCHANGE", "TORONTO STOCK EXCHANGE"), ("", None), (None, None),
])
def test_exchange_name(raw, expected):
    assert _exchange_name(raw) == expected


def test_finnhub_news_parsing_and_30_day_window(monkeypatch):
    calls = []

    def responder(path, params):
        calls.append((path, params))
        return [
            {"headline": "Old", "url": "https://x/old", "source": "CNBC", "datetime": 1_000},
            {"headline": "Newest", "url": "https://x/new", "source": "Reuters", "datetime": 1_790_000_000, "summary": "s" * 500},
            {"headline": "", "url": "https://x/b", "source": "WSJ", "datetime": 1_780_000_000},
            {"headline": "No url", "source": "WSJ", "datetime": 1_780_000_000},
            "not a dict",
        ]

    articles = finnhub_with(monkeypatch, responder).get_news("AAPL", 10)
    assert [a.headline for a in articles] == ["Newest", "Old"]
    assert len(articles[0].summary) == 300 and articles[0].published_at.tzinfo is not None
    path, params = calls[0]
    assert path == "/company-news" and (date.fromisoformat(params["to"]) - date.fromisoformat(params["from"])).days == 30


def test_finnhub_news_spread_across_publishers(monkeypatch):
    yahoo = [{"headline": f"Y{i}", "url": f"https://x/y{i}", "source": "Yahoo", "datetime": 1_790_000_000 - i} for i in range(8)]
    cnbc = {"headline": "C", "url": "https://x/c", "source": "CNBC", "datetime": 1_700_000_000}
    arts = finnhub_with(monkeypatch, lambda p, q: yahoo + [cnbc]).get_news("AAPL", 5)
    assert len(arts) == 5 and {a.publisher for a in arts} == {"Yahoo", "CNBC"}  # FR-7
    assert [a.published_at for a in arts] == sorted((a.published_at for a in arts), reverse=True)


def test_finnhub_single_publisher_still_fills_the_limit(monkeypatch):
    yahoo = [{"headline": f"Y{i}", "url": f"https://x/y{i}", "source": "Yahoo", "datetime": 1_790_000_000 - i} for i in range(8)]
    assert len(finnhub_with(monkeypatch, lambda p, q: yahoo).get_news("AAPL", 5)) == 5


def test_finnhub_yahoo_label_replaced_by_the_real_publisher(monkeypatch):
    def item(n, source="Yahoo"):
        return {"headline": f"H{n}", "url": f"https://finnhub.io/api/news?id={n}", "source": source,
                "datetime": 1_790_000_000 - n}

    redirects = {
        "https://finnhub.io/api/news?id=0": "https://www.benzinga.com/markets/story?utm_source=yahooFinance",
        "https://finnhub.io/api/news?id=1": "https://finance.yahoo.com/m/abc/story.html",
        "https://finnhub.io/api/news?id=2": "https://news.example.co.uk/story",
        # id=3: redirect failed, keeps Finnhub's label and link
        "https://finnhub.io/api/news?id=4": "https://cnbc.com/should-not-be-used",  # labelled CNBC already
    }
    data = [item(0), item(1), item(2), item(3), item(4, source="CNBC")]
    arts = finnhub_with(monkeypatch, lambda p, q: data, redirects).get_news("AAPL", 5)
    assert [(a.publisher, a.url) for a in arts] == [
        ("Benzinga", "https://www.benzinga.com/markets/story?utm_source=yahooFinance"),
        ("Yahoo Finance", "https://finance.yahoo.com/m/abc/story.html"),
        ("Example", "https://news.example.co.uk/story"),
        ("Yahoo", "https://finnhub.io/api/news?id=3"),
        ("CNBC", "https://finnhub.io/api/news?id=4"),
    ]


@pytest.mark.parametrize("url, expected", [
    ("https://www.reuters.com/x", "Reuters"), ("https://finance.yahoo.com/x", "Yahoo Finance"),
    ("https://uk.finance.yahoo.com/x", "Yahoo Finance"), ("https://247wallst.com/x", "24/7 Wall St."),
    ("https://www.somenewsite.com/x", "Somenewsite"), ("not a url", None),
])
def test_publisher_from_url(url, expected):
    assert _publisher_from_url(url) == expected


def _news_item(n, source="Yahoo", url=None):
    return {"headline": f"H{n}", "url": url or f"https://finnhub.io/api/news?id={n}", "source": source,
            "datetime": 1_790_000_000 - n}


def test_finnhub_malformed_url_does_not_break_the_news(monkeypatch):
    data = [_news_item(0, url="https://[finnhub.io/api/news?id=0"), _news_item(1), _news_item(2, source="CNBC")]
    redirects = {"https://finnhub.io/api/news?id=1": "https://www.reuters.com/a"}
    arts = finnhub_with(monkeypatch, lambda p, q: data, redirects).get_news("AAPL", 5)
    assert [a.publisher for a in arts] == ["Yahoo", "Reuters", "CNBC"]


def test_finnhub_resolves_a_picked_article_beyond_the_first_batch(monkeypatch):
    # limit 2 resolves ids 0-3 first: all Benzinga, so spreading picks id 4, still labelled Yahoo.
    data = [_news_item(n) for n in range(6)]
    redirects = {f"https://finnhub.io/api/news?id={n}": f"https://www.benzinga.com/{n}" for n in range(4)}
    redirects["https://finnhub.io/api/news?id=4"] = "https://stocktwits.com/4"
    provider = finnhub_with(monkeypatch, lambda p, q: data, redirects)
    arts = provider.get_news("AAPL", 2)
    assert [(a.headline, a.publisher) for a in arts] == [("H0", "Benzinga"), ("H4", "Stocktwits")]
    assert provider._links.asked[1] == ["https://finnhub.io/api/news?id=4"]


def test_finnhub_yahoo_and_yahoo_finance_count_as_one_publisher(monkeypatch):
    data = [_news_item(0), _news_item(1), _news_item(2, source="CNBC")]  # id 1 cannot be resolved
    redirects = {"https://finnhub.io/api/news?id=0": "https://finance.yahoo.com/a"}
    arts = finnhub_with(monkeypatch, lambda p, q: data, redirects).get_news("AAPL", 2)
    assert [a.publisher for a in arts] == ["Yahoo Finance", "CNBC"]


# ---- LinkResolver against mocked HTTP (no network) ----

def link_resolver(routes, **options):
    """routes: url -> httpx.Response, an exception, a function returning one, or a list of
    them used in turn."""
    calls = []

    def handler(request):
        url = str(request.url)
        calls.append(url)
        route = routes[url]
        result = route.pop(0) if isinstance(route, list) else route
        if callable(result):
            result = result()
        if isinstance(result, Exception):
            raise result
        return result

    client = httpx.Client(transport=httpx.MockTransport(handler), follow_redirects=False)
    return LinkResolver(client=client, **options), calls


def redirect(location):
    return httpx.Response(302, headers={"location": location})


def soon():
    return time.monotonic() + 5


def test_link_resolver_absolute_relative_and_protocol_relative_redirects():
    resolver, _ = link_resolver({
        "https://finnhub.io/api/news?id=abs": redirect("https://www.reuters.com/a"),
        "https://finnhub.io/api/news?id=rel": redirect("/api/news/go?id=rel"),
        "https://finnhub.io/api/news/go?id=rel": redirect("https://www.cnbc.com/b"),
        "https://finnhub.io/api/news?id=proto": redirect("//www.wsj.com/c"),
    })
    assert resolver.resolve(["https://finnhub.io/api/news?id=abs", "https://finnhub.io/api/news?id=rel",
                             "https://finnhub.io/api/news?id=proto"], soon()) == {
        "https://finnhub.io/api/news?id=abs": "https://www.reuters.com/a",
        "https://finnhub.io/api/news?id=rel": "https://www.cnbc.com/b",
        "https://finnhub.io/api/news?id=proto": "https://www.wsj.com/c",
    }


def test_link_resolver_rejects_non_article_targets():
    loop = "https://finnhub.io/api/news?id=loop"
    resolver, calls = link_resolver({
        "https://finnhub.io/api/news?id=page": httpx.Response(200),
        "https://finnhub.io/api/news?id=js": redirect("javascript:alert(1)"),
        loop: redirect("/api/news?id=loop"),
    })
    urls = ["https://finnhub.io/api/news?id=page", "https://finnhub.io/api/news?id=js", loop]
    assert resolver.resolve(urls, soon()) == {}
    assert calls.count(loop) == 1 + MAX_HOPS  # the link, then MAX_HOPS redirects, then it stops


def test_link_resolver_follows_up_to_max_hops_on_finnhub():
    link = "https://finnhub.io/api/news?id=far"
    hops = [f"https://finnhub.io/hop{n}" for n in range(1, MAX_HOPS + 1)]
    routes = {link: redirect(hops[0])}
    for here, there in zip(hops, hops[1:] + ["https://www.reuters.com/a"]):
        routes[here] = redirect(there)
    resolver, _ = link_resolver(routes)
    assert resolver.resolve([link], soon()) == {link: "https://www.reuters.com/a"}


def test_link_resolver_retries_429_then_resolves():
    url = "https://finnhub.io/api/news?id=busy"
    resolver, calls = link_resolver({url: [httpx.Response(429), redirect("https://www.reuters.com/a")]})
    assert resolver.resolve([url], soon()) == {url: "https://www.reuters.com/a"}
    assert len(calls) == 2


def test_link_resolver_caches_answers_but_not_network_errors():
    ok, down = "https://finnhub.io/api/news?id=ok", "https://finnhub.io/api/news?id=down"
    resolver, calls = link_resolver({
        ok: redirect("https://www.reuters.com/a"),
        down: [httpx.ConnectError("boom"), redirect("https://www.cnbc.com/b")],
    })
    assert resolver.resolve([ok, down], soon()) == {ok: "https://www.reuters.com/a"}
    assert resolver.resolve([ok, down], soon()) == {ok: "https://www.reuters.com/a", down: "https://www.cnbc.com/b"}
    assert calls.count(ok) == 1 and calls.count(down) == 2


@pytest.mark.parametrize("status", [500, 502, 503, 408])
def test_link_resolver_does_not_cache_server_errors(status):
    url = "https://finnhub.io/api/news?id=flaky"
    resolver, calls = link_resolver({url: [httpx.Response(status), redirect("https://www.reuters.com/a")]})
    assert resolver.resolve([url], soon()) == {}
    assert resolver.resolve([url], soon()) == {url: "https://www.reuters.com/a"}
    assert len(calls) == 2


def test_link_resolver_late_failure_keeps_a_resolved_link():
    url = "https://finnhub.io/api/news?id=raced"
    resolver, _ = link_resolver({})
    resolver._remember(url, "https://www.reuters.com/a")
    resolver._remember(url, None)  # a slower lookup of the same link that got no answer
    assert resolver.resolve([url], soon()) == {url: "https://www.reuters.com/a"}


def test_link_resolver_skips_lookups_when_full():
    release = threading.Event()
    slow = lambda: (release.wait(5), redirect("https://www.reuters.com/a"))[1]
    urls = [f"https://finnhub.io/api/news?id={n}" for n in range(4)]
    resolver, calls = link_resolver({u: slow for u in urls}, workers=1, max_pending=2)
    try:
        assert resolver.resolve(urls, time.monotonic() + 0.2) == {}
    finally:
        release.set()
    time.sleep(0.2)  # let the running lookup finish
    assert set(calls) <= set(urls[:2])  # the two beyond max_pending were never queued
    assert resolver._pending == 0  # finished and cancelled lookups both free their slot


def test_link_resolver_returns_at_the_deadline_while_a_lookup_hangs():
    release = threading.Event()
    url = "https://finnhub.io/api/news?id=hang"
    resolver, calls = link_resolver({url: lambda: (release.wait(5), redirect("https://www.reuters.com/a"))[1]})
    start = time.monotonic()
    try:
        assert resolver.resolve([url], start + 0.3) == {}
        assert time.monotonic() - start < 1.0 and calls == [url]  # it started, and was not waited for
    finally:
        release.set()


def test_link_resolver_makes_no_request_after_the_deadline():
    resolver, calls = link_resolver({})
    assert resolver.resolve(["https://finnhub.io/api/news?id=late"], time.monotonic() - 1) == {}
    assert calls == []


def test_finnhub_empty_and_wrong_news_shape(monkeypatch):
    assert finnhub_with(monkeypatch, lambda p, q: []).get_news("AAPL", 5) == []
    with pytest.raises(ProviderError):
        finnhub_with(monkeypatch, lambda p, q: {"oops": 1}).get_news("AAPL", 5)


def test_finnhub_errors_become_provider_errors_without_leaking_the_key(monkeypatch):
    def status_429(path, params):
        response = httpx.Response(429, request=httpx.Request("GET", "https://finnhub.io/x"))
        raise httpx.HTTPStatusError("too many", request=response.request, response=response)

    def network(path, params):
        raise httpx.ConnectError("failed with token secret-key")

    def bad_json(path, params):
        raise ValueError("Expecting value")

    with pytest.raises(ProviderError, match="429"):
        finnhub_with(monkeypatch, status_429).get_news("AAPL", 5)
    with pytest.raises(ProviderError) as e:
        finnhub_with(monkeypatch, network).get_news("AAPL", 5)
    assert "secret-key" not in str(e.value)
    with pytest.raises(ProviderError):
        finnhub_with(monkeypatch, bad_json).get_news("AAPL", 5)
    with pytest.raises(ProviderError, match="limit"):
        finnhub_with(monkeypatch, lambda p, q: {"error": "API limit reached"}).get_news("AAPL", 5)


def test_finnhub_sends_key_in_header_not_url(monkeypatch):
    seen = {}

    class Response:
        def raise_for_status(self): pass
        def json(self): return []

    def fake_get(url, params=None, headers=None, timeout=None):
        seen.update(url=url, params=params, headers=headers)
        return Response()

    monkeypatch.setattr(httpx, "get", fake_get)
    FinnhubProvider("secret-key").get_news("AAPL", 5)
    assert seen["headers"] == {"X-Finnhub-Token": "secret-key"}
    assert "secret-key" not in seen["url"] and "token" not in seen["params"]


PEERS = ["AAPL", "DELL", "HPQ", "SMCI", "WDC", "NTAP", "PSTG", "HPE"]
RECOMMENDATIONS = [
    {"period": "2026-08-01", "strongBuy": 10, "buy": 18, "hold": 9, "sell": 2, "strongSell": 1},
    {"period": "2026-10-01", "strongBuy": 14, "buy": 21, "hold": 7, "sell": 1, "strongSell": 0},
    {"period": "2026-09-01", "strongBuy": 12, "buy": 19, "hold": 8, "sell": 1, "strongSell": 0},
]
EARNINGS = [
    {"period": "2026-03-31", "quarter": 1, "year": 2026, "actual": 1.53, "estimate": 1.50, "surprisePercent": 2.0},
    {"period": "2026-09-30", "quarter": 3, "year": 2026, "actual": 1.85, "estimate": 1.77, "surprisePercent": 4.52},
    {"period": "2025-12-31", "quarter": 4, "year": 2025, "actual": 2.18, "estimate": 2.10, "surprisePercent": 3.81},
    {"period": "2026-06-30", "quarter": 2, "year": 2026, "actual": 1.40, "estimate": 1.35, "surprisePercent": 3.70},
]


def insights_router(peers=PEERS, recommendations=RECOMMENDATIONS, earnings=EARNINGS):
    def responder(path, params):
        target = {
            "/stock/peers": peers,
            "/stock/recommendation": recommendations,
            "/stock/earnings": earnings,
        }[path]
        if isinstance(target, Exception):
            raise target
        return target
    return responder


def test_finnhub_insights_full_success_and_share_class_symbol(monkeypatch):
    calls = []

    def responder(path, params):
        calls.append((path, dict(params)))
        return insights_router()(path, params)

    data = finnhub_with(monkeypatch, responder).get_insights("BRK-B")
    assert calls == [
        ("/stock/peers", {"symbol": "BRK.B"}),
        ("/stock/recommendation", {"symbol": "BRK.B"}),
        ("/stock/earnings", {"symbol": "BRK.B", "limit": 4}),
    ]
    assert data["peers"] == ["AAPL", "DELL", "HPQ", "SMCI", "WDC", "NTAP"]
    assert data["recommendations"] == {
        "period": "2026-10-01",
        "strong_buy": 14,
        "buy": 21,
        "hold": 7,
        "sell": 1,
        "strong_sell": 0,
    }
    assert [e["period"] for e in data["earnings"]] == [
        "2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"
    ]
    assert data["earnings"][0] == {
        "period": "2026-09-30",
        "quarter": 3,
        "year": 2026,
        "actual": 1.85,
        "estimate": 1.77,
        "surprise_pct": 4.52,
    }


def test_finnhub_insights_peer_normalization_dedup_self_exclusion_and_cap(monkeypatch):
    raw_peers = [
        "BRK.B", " brk-b ", " msft ", "bf.b", "BF-B", "", "   ", None, 42,
        "-BAD", "A B", "TOOLONGTICKER", "GOOGL", "AMZN", "META", "NVDA", "TSLA", "ORCL",
    ]
    data = finnhub_with(monkeypatch, insights_router(peers=raw_peers)).get_insights("BRK-B")
    assert data["peers"] == ["MSFT", "BF-B", "GOOGL", "AMZN", "META", "NVDA"]


def test_finnhub_insights_recommendations_empty_and_invalid(monkeypatch):
    assert finnhub_with(monkeypatch, insights_router(recommendations=[])).get_insights("AAPL")["recommendations"] is None
    bad_recs = [
        "not a dict",
        {"period": "not-a-date", "strongBuy": 1, "buy": 1, "hold": 1, "sell": 0, "strongSell": 0},
        {"period": "2026-10-01", "strongBuy": 1, "buy": None, "hold": 1, "sell": 0, "strongSell": 0},
        {"period": "2026-10-01", "strongBuy": -1, "buy": 2, "hold": 1, "sell": 0, "strongSell": 0},
    ]
    assert finnhub_with(monkeypatch, insights_router(recommendations=bad_recs)).get_insights("AAPL")["recommendations"] is None


def test_finnhub_insights_earnings_nullable_negative_and_capped(monkeypatch):
    raw_earnings = [
        {"period": "2025-09-30", "quarter": 3, "year": 2025, "actual": 1.1, "estimate": 1.0, "surprisePercent": 10.0},
        {"period": "2026-09-30", "actual": -0.42, "estimate": -0.35, "surprisePercent": -20.0},
        {"period": "2026-06-30", "quarter": 2, "year": 2026, "actual": None, "estimate": 1.2, "surprisePercent": None},
        {"period": "2026-03-31", "quarter": 1, "year": 2026, "actual": 1.0, "estimate": 1.0, "surprisePercent": 0.0},
        {"period": "2025-12-31", "quarter": 4, "year": 2025, "actual": 1.5, "estimate": 1.4, "surprisePercent": 7.1},
        {"period": "bad-date", "actual": 9.9},
        "not a dict",
    ]
    earnings = finnhub_with(monkeypatch, insights_router(earnings=raw_earnings)).get_insights("AAPL")["earnings"]
    assert [e["period"] for e in earnings] == ["2026-09-30", "2026-06-30", "2026-03-31", "2025-12-31"]
    assert earnings[0] == {
        "period": "2026-09-30",
        "quarter": None,
        "year": None,
        "actual": -0.42,
        "estimate": -0.35,
        "surprise_pct": -20.0,
    }
    assert earnings[1]["actual"] is None and earnings[1]["surprise_pct"] is None


@pytest.mark.parametrize("failing", [
    {"/stock/peers"},
    {"/stock/recommendation"},
    {"/stock/earnings"},
    {"/stock/peers", "/stock/recommendation"},
    {"/stock/peers", "/stock/earnings"},
    {"/stock/recommendation", "/stock/earnings"},
])
def test_finnhub_insights_partial_failures_return_remaining_sections(monkeypatch, failing):
    def responder(path, params):
        if path in failing:
            raise httpx.ConnectError("upstream hiccup")
        return insights_router()(path, params)

    data = finnhub_with(monkeypatch, responder).get_insights("AAPL")
    if "/stock/peers" in failing:
        assert data["peers"] == []
    else:
        assert data["peers"] == ["DELL", "HPQ", "SMCI", "WDC", "NTAP", "PSTG"]
    if "/stock/recommendation" in failing:
        assert data["recommendations"] is None
    else:
        assert data["recommendations"]["period"] == "2026-10-01"
    if "/stock/earnings" in failing:
        assert data["earnings"] == []
    else:
        assert len(data["earnings"]) == 4


def test_finnhub_insights_all_three_failures_raise_502(monkeypatch, use_provider):
    def all_fail(path, params):
        response = httpx.Response(429, request=httpx.Request("GET", "https://finnhub.io/x"))
        raise httpx.HTTPStatusError("rate limit", request=response.request, response=response)

    provider = finnhub_with(monkeypatch, all_fail)
    with pytest.raises(ProviderError, match="429"):
        provider.get_insights("AAPL")
    r = use_provider(provider).get("/companies/AAPL/insights")
    assert r.status_code == 502 and "detail" in r.json()


# ======================= Yahoo price adapter =======================

def weekdays(n, end=date(2026, 11, 4)):
    days, d = [], end
    while len(days) < n:
        if d.weekday() < 5:
            days.append(d)
        d -= timedelta(days=1)
    return sorted(days)


def fake_closes(n=1300):
    return [(d.isoformat(), round(100 + i * 0.1, 2)) for i, d in enumerate(weekdays(n))]


def yahoo_with(closes=None, error=None):
    p = YahooPriceProvider()
    p.calls = 0

    def download(ticker):
        p.calls += 1
        if error:
            raise error
        return closes
    p._download = download
    return p


def test_yahoo_range_sizes_and_order():
    p = yahoo_with(fake_closes())
    for rng, n in [("1W", 5), ("1M", 21), ("1Y", 52), ("5Y", 260)]:
        pts = p.get_prices("AAPL", rng)
        assert len(pts) == n and [x.date for x in pts] == sorted(x.date for x in pts)
    assert p.get_prices("AAPL", "1W")[-1].date == fake_closes()[-1][0]


def test_yahoo_weekly_keeps_last_trading_day_of_each_week():
    weekly = _weekly(fake_closes(30))
    assert len(weekly) == 7  # 30 weekdays ending Wed Nov 4 touch 7 ISO weeks
    assert all(date.fromisoformat(d).weekday() == 4 for d, _ in weekly[:-1])
    assert weekly[-1][0] == "2026-11-04"


def test_yahoo_one_download_serves_all_ranges():
    p = yahoo_with(fake_closes())
    for rng in ("1W", "1M", "1Y", "5Y"):
        p.get_prices("AAPL", rng)
    assert p.calls == 1


def test_yahoo_stale_copy_served_when_download_fails():
    p = yahoo_with(fake_closes())
    p.get_prices("AAPL", "1W")
    p._cache["AAPL"] = (0, p._cache["AAPL"][1])  # age the cache
    p._download = lambda t: (_ for _ in ()).throw(ProviderError("rate limit"))
    assert len(p.get_prices("AAPL", "1W")) == 5


def test_yahoo_errors_without_cache_propagate():
    with pytest.raises(ProviderError):
        yahoo_with(error=ProviderError("x")).get_prices("AAPL", "1W")
    with pytest.raises(TickerNotFound):
        yahoo_with(error=TickerNotFound("ZZZZ")).get_prices("ZZZZ", "1W")


def test_yahoo_parse_frame():
    frame = pd.DataFrame({"Close": [10.123, None, 12.0]}, index=pd.to_datetime(["2026-11-02", "2026-11-03", "2026-11-04"]))
    assert YahooPriceProvider._parse_frame(frame, "X") == [("2026-11-02", 10.12), ("2026-11-04", 12.0)]


@pytest.mark.parametrize("frame", [None, pd.DataFrame()])
def test_yahoo_empty_frame_is_ticker_not_found(frame):
    with pytest.raises(TickerNotFound):
        YahooPriceProvider._parse_frame(frame, "ZZZZ")


def test_yahoo_bad_frames_are_provider_errors():
    idx = pd.to_datetime(["2026-11-02"])
    with pytest.raises(ProviderError):
        YahooPriceProvider._parse_frame(pd.DataFrame({"Open": [1.0]}, index=idx), "X")
    with pytest.raises(ProviderError):
        YahooPriceProvider._parse_frame(pd.DataFrame({"Close": [None]}, index=idx), "X")


def test_yahoo_library_exceptions_become_provider_errors(monkeypatch):
    import yfinance as yf

    def rate_limited(self, **kw):
        raise yf.exceptions.YFRateLimitError()

    def other(self, **kw):
        raise RuntimeError("secret detail")

    monkeypatch.setattr(yf.Ticker, "history", rate_limited)
    with pytest.raises(ProviderError, match="rate limit"):
        YahooPriceProvider()._download("AAPL")
    monkeypatch.setattr(yf.Ticker, "history", other)
    with pytest.raises(ProviderError) as e:
        YahooPriceProvider()._download("AAPL")
    assert "secret detail" not in str(e.value)
