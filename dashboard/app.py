from __future__ import annotations

import base64
import io
import os
import sqlite3
from pathlib import Path

import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from dash import Dash, Input, Output, State, callback, dash_table, dcc, html, no_update


PRODUCTS = [
    ("Aurora Headphones", "Electronics", 149),
    ("Atlas Standing Desk", "Furniture", 549),
    ("Nimbus Office Chair", "Furniture", 389),
    ("Pulse Smartwatch", "Electronics", 229),
    ("Luma Desk Lamp", "Home", 79),
    ("Terra Backpack", "Accessories", 119),
    ("Slate Mechanical Keyboard", "Electronics", 139),
    ("Drift Water Bottle", "Accessories", 39),
]
REGIONS = ["North America", "Europe", "Asia Pacific", "Latin America"]
CHANNELS = ["Online", "Retail", "Partner"]
COLORS = ["#0f7b5b", "#3984d6", "#dd932e", "#8a67c7", "#df6a79", "#65a7a0"]
ALIASES = {
    "date": ["date", "order date", "sales date", "transaction date"],
    "product": ["product", "product name", "item", "item name"],
    "category": ["category", "product category"],
    "region": ["region", "market", "territory"],
    "units": ["units", "quantity", "qty", "units sold"],
    "revenue": ["revenue", "sales", "total", "amount", "sales amount"],
    "channel": ["channel", "sales channel", "source"],
}


def generate_sample_data() -> pd.DataFrame:
    rng = np.random.default_rng(42)
    count = 420
    product_indices = rng.integers(0, len(PRODUCTS), count)
    units = rng.integers(1, 8, count)
    dates = pd.Timestamp.today().normalize() - pd.to_timedelta(rng.integers(0, 420, count), unit="D")
    rows = []
    for index in range(count):
        product, category, price = PRODUCTS[product_indices[index]]
        rows.append(
            {
                "date": dates[index],
                "product": product,
                "category": category,
                "region": rng.choice(REGIONS),
                "units": int(units[index]),
                "revenue": round(price * units[index] * rng.uniform(0.88, 1.13), 2),
                "channel": rng.choice(CHANNELS),
            }
        )
    return pd.DataFrame(rows).sort_values("date", ascending=False).reset_index(drop=True)


def normalize_data(frame: pd.DataFrame) -> pd.DataFrame:
    lookup = {str(column).strip().lower().replace("_", " ").replace("-", " "): column for column in frame.columns}
    renamed = {}
    for target, aliases in ALIASES.items():
        source = next((lookup[alias] for alias in aliases if alias in lookup), None)
        if source is not None:
            renamed[source] = target
    data = frame.rename(columns=renamed).copy()
    if not {"date", "product", "revenue"}.issubset(data.columns):
        raise ValueError("Data must include date, product, and revenue/sales columns.")
    defaults = {"category": "Uncategorized", "region": "Unspecified", "units": 1, "channel": "Other"}
    for column, default in defaults.items():
        if column not in data:
            data[column] = default
    data["date"] = pd.to_datetime(data["date"], errors="coerce")
    data["revenue"] = pd.to_numeric(
        data["revenue"].astype(str).str.replace(r"[$,]", "", regex=True), errors="coerce"
    )
    data["units"] = pd.to_numeric(data["units"], errors="coerce").fillna(1)
    data = data.dropna(subset=["date", "product", "revenue"])
    if data.empty:
        raise ValueError("No valid sales rows were found in the uploaded file.")
    return data[["date", "product", "category", "region", "units", "revenue", "channel"]].sort_values(
        "date", ascending=False
    )


def dataframe_to_store(frame: pd.DataFrame) -> str:
    return frame.to_json(date_format="iso", orient="split")


def dataframe_from_store(data: str) -> pd.DataFrame:
    return pd.read_json(io.StringIO(data), orient="split")


def parse_upload(contents: str, filename: str) -> pd.DataFrame:
    _, encoded = contents.split(",", 1)
    decoded = base64.b64decode(encoded)
    suffix = Path(filename).suffix.lower()
    if suffix == ".csv":
        frame = pd.read_csv(io.BytesIO(decoded))
    elif suffix in {".xlsx", ".xls"}:
        frame = pd.read_excel(io.BytesIO(decoded))
    elif suffix in {".db", ".sqlite", ".sqlite3"}:
        connection = sqlite3.connect(":memory:")
        try:
            connection.deserialize(decoded)
            table = pd.read_sql_query(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name LIMIT 1",
                connection,
            )
            if table.empty:
                raise ValueError("The SQLite database contains no user-created tables.")
            safe_name = str(table.iloc[0, 0]).replace('"', '""')
            frame = pd.read_sql_query(f'SELECT * FROM "{safe_name}"', connection)
        finally:
            connection.close()
    else:
        raise ValueError("Choose a CSV, Excel, or SQLite database file.")
    return normalize_data(frame)


def money(value: float, compact: bool = False) -> str:
    if compact and abs(value) >= 1_000_000:
        return f"${value / 1_000_000:.1f}M"
    if compact and abs(value) >= 1_000:
        return f"${value / 1_000:.1f}K"
    return f"${value:,.0f}"


def dropdown_options(values) -> list[dict]:
    return [{"label": str(value), "value": str(value)} for value in sorted(values)]


def kpi_card(label: str, value_id: str, note_id: str, icon: str, theme: str = "green") -> html.Article:
    return html.Article(
        [
            html.Div([html.Span(label), html.Span(icon, className=f"kpi-icon {theme}")], className="kpi-top"),
            html.Strong(id=value_id),
            html.P(id=note_id),
            html.Div(html.Span(className=theme), className="mini-progress"),
        ],
        className="kpi-card",
    )


def panel_heading(eyebrow: str, title: str, action=None) -> html.Div:
    return html.Div(
        [html.Div([html.P(eyebrow, className="eyebrow"), html.H2(title)]), action],
        className="panel-heading",
    )


sample_data = generate_sample_data()
app = Dash(__name__, title="Salescope | Revenue Analytics", update_title=None)
server = app.server

app.layout = html.Div(
    [
        dcc.Store(id="sales-store", data=dataframe_to_store(sample_data)),
        dcc.Download(id="download-csv"),
        html.Aside(
            [
                html.Div([html.Span("S", className="brand-mark"), html.Span("Salescope")], className="brand"),
                html.Nav(
                    [
                        html.A("⌁  Overview", href="#overview", className="nav-item active"),
                        html.A("↗  Trends", href="#trends", className="nav-item"),
                        html.A("◇  Products", href="#products", className="nav-item"),
                        html.A("▤  Transactions", href="#transactions", className="nav-item"),
                    ]
                ),
                html.Div([html.Span(className="pulse"), html.Div([html.Strong(id="record-count"), html.Small("Dataset ready")])], className="sidebar-note"),
            ],
            className="sidebar",
        ),
        html.Main(
            [
                html.Header(
                    [
                        html.Div([html.P("Revenue intelligence", className="eyebrow"), html.H1("Sales overview")]),
                        html.Div(
                            [
                                html.Button("Reset data", id="reset-button", className="button ghost"),
                                dcc.Upload(
                                    html.Div(["＋ ", html.Span("Import data")]),
                                    id="upload-data",
                                    accept=".csv,.xlsx,.xls,.db,.sqlite,.sqlite3",
                                    className="button primary upload-button",
                                ),
                            ],
                            className="header-actions",
                        ),
                    ],
                    className="topbar",
                ),
                html.Div(id="upload-message", className="message"),
                html.Section(
                    [
                        html.Label([html.Span("Date range"), dcc.Dropdown(id="date-filter", value="365", clearable=False, options=[
                            {"label": "All time", "value": "all"}, {"label": "Last 30 days", "value": "30"},
                            {"label": "Last 90 days", "value": "90"}, {"label": "Last 6 months", "value": "180"},
                            {"label": "Last 12 months", "value": "365"},
                        ])]),
                        html.Label([html.Span("Region"), dcc.Dropdown(id="region-filter", value="all", clearable=False)]),
                        html.Label([html.Span("Category"), dcc.Dropdown(id="category-filter", value="all", clearable=False)]),
                        html.Label([html.Span("Search products"), dcc.Input(id="search-filter", type="search", placeholder="Type a product name...", debounce=True)]),
                        html.Button("↻", id="clear-filters", className="icon-button", title="Clear filters"),
                    ],
                    className="filter-bar",
                ),
                html.Section(
                    [
                        kpi_card("Total revenue", "total-revenue", "revenue-note", "↗"),
                        kpi_card("Total orders", "total-orders", "orders-note", "▤", "blue"),
                        kpi_card("Average order value", "average-order", "average-note", "$", "amber"),
                        kpi_card("Units sold", "units-sold", "units-note", "◇", "violet"),
                    ],
                    id="overview",
                    className="kpi-grid",
                ),
                html.Section(
                    [
                        html.Article([panel_heading("Performance", "Revenue trend"), dcc.Graph(id="revenue-chart", config={"displayModeBar": False})], className="panel revenue-panel"),
                        html.Article([panel_heading("Distribution", "Sales by region"), dcc.Graph(id="region-chart", config={"displayModeBar": False})], className="panel"),
                    ],
                    id="trends",
                    className="chart-grid",
                ),
                html.Section(
                    [
                        html.Article([panel_heading("Product mix", "Top-performing products"), dcc.Graph(id="product-chart", config={"displayModeBar": False})], className="panel"),
                        html.Article([panel_heading("Quick read", "Business insights", html.Span("Live", className="live-badge")), html.Div(id="insights", className="insights")], className="panel insight-panel"),
                    ],
                    id="products",
                    className="lower-grid",
                ),
                html.Section(
                    [
                        panel_heading("Details", "Recent transactions", html.Button("Export filtered CSV", id="export-button", className="button ghost small")),
                        dash_table.DataTable(
                            id="transaction-table",
                            columns=[{"name": name, "id": column} for name, column in [
                                ("Date", "date"), ("Product", "product"), ("Category", "category"), ("Region", "region"),
                                ("Units", "units"), ("Revenue", "revenue"), ("Channel", "channel"),
                            ]],
                            page_size=10,
                            sort_action="native",
                            style_as_list_view=True,
                            style_table={"overflowX": "auto"},
                        ),
                    ],
                    id="transactions",
                    className="panel table-panel",
                ),
            ]
        ),
    ]
)


@callback(
    Output("sales-store", "data"),
    Output("upload-message", "children"),
    Output("upload-message", "className"),
    Input("upload-data", "contents"),
    Input("reset-button", "n_clicks"),
    State("upload-data", "filename"),
    prevent_initial_call=True,
)
def update_dataset(contents, reset_clicks, filename):
    from dash import ctx

    if ctx.triggered_id == "reset-button":
        return dataframe_to_store(generate_sample_data()), "Sample data restored.", "message show success"
    if not contents or not filename:
        return no_update, no_update, no_update
    try:
        data = parse_upload(contents, filename)
        return dataframe_to_store(data), f"Imported {len(data):,} sales records from {filename}.", "message show success"
    except Exception as error:
        return no_update, str(error), "message show error"


@callback(
    Output("region-filter", "options"),
    Output("category-filter", "options"),
    Input("sales-store", "data"),
)
def update_filter_options(store):
    data = dataframe_from_store(store)
    return (
        [{"label": "All regions", "value": "all"}] + dropdown_options(data["region"].dropna().unique()),
        [{"label": "All categories", "value": "all"}] + dropdown_options(data["category"].dropna().unique()),
    )


@callback(
    Output("date-filter", "value"),
    Output("region-filter", "value"),
    Output("category-filter", "value"),
    Output("search-filter", "value"),
    Input("clear-filters", "n_clicks"),
    prevent_initial_call=True,
)
def clear_filters(_):
    return "all", "all", "all", ""


def filter_data(store, days, region, category, search) -> pd.DataFrame:
    data = dataframe_from_store(store)
    if days != "all" and not data.empty:
        data = data[data["date"] >= data["date"].max() - pd.Timedelta(days=int(days))]
    if region != "all":
        data = data[data["region"].astype(str) == region]
    if category != "all":
        data = data[data["category"].astype(str) == category]
    if search:
        data = data[data["product"].astype(str).str.contains(search, case=False, na=False)]
    return data


def base_figure() -> go.Figure:
    figure = go.Figure()
    figure.update_layout(
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        font={"family": "DM Sans, sans-serif", "color": "#718079", "size": 11},
        margin={"l": 12, "r": 12, "t": 10, "b": 10},
        hoverlabel={"bgcolor": "#102a23", "font_color": "white"},
    )
    return figure


@callback(
    Output("record-count", "children"),
    Output("total-revenue", "children"), Output("revenue-note", "children"),
    Output("total-orders", "children"), Output("orders-note", "children"),
    Output("average-order", "children"), Output("average-note", "children"),
    Output("units-sold", "children"), Output("units-note", "children"),
    Output("revenue-chart", "figure"), Output("region-chart", "figure"), Output("product-chart", "figure"),
    Output("insights", "children"), Output("transaction-table", "data"),
    Input("sales-store", "data"), Input("date-filter", "value"), Input("region-filter", "value"),
    Input("category-filter", "value"), Input("search-filter", "value"),
)
def render_dashboard(store, days, region, category, search):
    all_data = dataframe_from_store(store)
    data = filter_data(store, days, region, category, search)
    revenue = data["revenue"].sum()
    orders = len(data)
    units = data["units"].sum()
    average = revenue / orders if orders else 0

    monthly = data.assign(month=data["date"].dt.to_period("M").dt.to_timestamp()).groupby("month", as_index=False)["revenue"].sum().tail(12)
    revenue_figure = base_figure()
    revenue_figure.add_trace(go.Scatter(
        x=monthly["month"], y=monthly["revenue"], mode="lines+markers", line={"color": COLORS[0], "width": 3},
        marker={"color": "white", "line": {"color": COLORS[0], "width": 2}, "size": 7}, fill="tozeroy",
        fillcolor="rgba(15,123,91,.10)", hovertemplate="%{x|%b %Y}<br>$%{y:,.0f}<extra></extra>",
    ))
    revenue_figure.update_layout(xaxis={"showgrid": False, "title": None}, yaxis={"gridcolor": "#edf1ef", "title": None, "tickprefix": "$"})

    region_data = data.groupby("region", as_index=False)["revenue"].sum().sort_values("revenue", ascending=False)
    region_figure = px.pie(region_data, names="region", values="revenue", hole=.62, color_discrete_sequence=COLORS)
    region_figure.update_traces(textinfo="percent", hovertemplate="%{label}<br>$%{value:,.0f}<extra></extra>")
    region_figure.update_layout(base_figure().layout, showlegend=True, legend={"orientation": "h", "y": -.05})

    product_data = data.groupby("product", as_index=False).agg(revenue=("revenue", "sum"), units=("units", "sum")).nlargest(6, "revenue").sort_values("revenue")
    product_figure = px.bar(product_data, x="revenue", y="product", orientation="h", color_discrete_sequence=[COLORS[0]])
    product_figure.update_traces(marker_cornerradius=7, hovertemplate="%{y}<br>$%{x:,.0f}<extra></extra>")
    product_figure.update_layout(base_figure().layout, xaxis={"showgrid": False, "visible": False}, yaxis={"title": None})

    def leader(column):
        grouped = data.groupby(column)["revenue"].sum().sort_values(ascending=False)
        return grouped.index[0] if not grouped.empty else "—"

    insights = [
        ("↗", "Revenue leader", f"{leader('product')} is the top-performing product."),
        ("◎", "Strongest market", f"{leader('region')} leads regional revenue."),
        ("◇", "Category signal", f"{leader('category')} is the highest-value category."),
        ("$", "Preferred channel", f"{leader('channel')} is the leading sales channel."),
    ]
    insight_components = [
        html.Div([html.Span(icon, className="insight-icon"), html.Div([html.Strong(title), html.P(text)])], className="insight")
        for icon, title, text in insights
    ]
    table = data.head(100).copy()
    table["date"] = table["date"].dt.strftime("%b %d, %Y")
    table["revenue"] = table["revenue"].map(money)
    top_region = leader("region")

    return (
        f"{len(all_data):,} records", money(revenue, True), f"{orders:,} transactions in selected period",
        f"{orders:,}", f"{data['product'].nunique():,} active products", money(average), "Revenue per transaction",
        f"{units:,.0f}", f"Top region: {top_region}", revenue_figure, region_figure, product_figure,
        insight_components, table.to_dict("records"),
    )


@callback(
    Output("download-csv", "data"),
    Input("export-button", "n_clicks"),
    State("sales-store", "data"), State("date-filter", "value"), State("region-filter", "value"),
    State("category-filter", "value"), State("search-filter", "value"),
    prevent_initial_call=True,
)
def export_filtered_data(_, store, days, region, category, search):
    return dcc.send_data_frame(filter_data(store, days, region, category, search).to_csv, "filtered-sales-data.csv", index=False)


if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "8050")),
        debug=os.environ.get("DASH_DEBUG", "").lower() in {"1", "true", "yes"},
    )
