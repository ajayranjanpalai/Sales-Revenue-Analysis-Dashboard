# Salescope: Python Dash Sales Dashboard

Interactive sales and revenue analysis built with Python, Dash, pandas, and Plotly.

## Run

```powershell
python -m pip install -r requirements.txt
python app.py
```

Open `http://127.0.0.1:8050` in a browser.

## Deploy on Render

1. Push this directory to a GitHub repository.
2. In Render, choose **New > Blueprint** and connect the repository.
3. Render will use `render.yaml` to build and start the dashboard.

The production process runs `gunicorn app:server --bind 0.0.0.0:$PORT`.

## Features

- Import CSV, Excel, and SQLite data
- Filter by date range, region, category, and product
- Track revenue, orders, average order value, and units sold
- Explore revenue trends, regional performance, and top products
- Export filtered transactions to CSV

Uploaded data must include date, product, and revenue/sales columns. Common names such as
`Order Date`, `Product Name`, `Sales`, `Quantity`, and `Market` are recognized automatically.

The original browser-only implementation is preserved in `legacy-browser-dashboard/`.
