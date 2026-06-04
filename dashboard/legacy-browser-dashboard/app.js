const COLORS = ["#0f7b5b", "#3984d6", "#dd932e", "#8a67c7", "#df6a79", "#65a7a0"];
const PRODUCTS = [
  ["Aurora Headphones", "Electronics", 149],
  ["Atlas Standing Desk", "Furniture", 549],
  ["Nimbus Office Chair", "Furniture", 389],
  ["Pulse Smartwatch", "Electronics", 229],
  ["Luma Desk Lamp", "Home", 79],
  ["Terra Backpack", "Accessories", 119],
  ["Slate Mechanical Keyboard", "Electronics", 139],
  ["Drift Water Bottle", "Accessories", 39]
];
const REGIONS = ["North America", "Europe", "Asia Pacific", "Latin America"];
const CHANNELS = ["Online", "Retail", "Partner"];

let rawData = generateSampleData();
let filteredData = [];
let productSort = "revenue";

const els = Object.fromEntries([
  "fileInput", "dateFilter", "regionFilter", "categoryFilter", "searchFilter",
  "clearFilters", "resetButton", "exportButton", "sortProducts"
].map(id => [id, document.getElementById(id)]));

function seeded(index) {
  const x = Math.sin(index * 923.17 + 21.3) * 10000;
  return x - Math.floor(x);
}

function generateSampleData() {
  const rows = [];
  const today = new Date();
  for (let i = 0; i < 320; i++) {
    const product = PRODUCTS[Math.floor(seeded(i) * PRODUCTS.length)];
    const units = 1 + Math.floor(seeded(i + 8) * 7);
    const date = new Date(today);
    date.setDate(today.getDate() - Math.floor(seeded(i + 16) * 420));
    const multiplier = .88 + seeded(i + 33) * .25;
    rows.push({
      date,
      product: product[0],
      category: product[1],
      region: REGIONS[Math.floor(seeded(i + 4) * REGIONS.length)],
      units,
      revenue: Math.round(product[2] * units * multiplier),
      channel: CHANNELS[Math.floor(seeded(i + 12) * CHANNELS.length)]
    });
  }
  return rows.sort((a, b) => b.date - a.date);
}

function money(value, compact = false) {
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD",
    notation: compact && value >= 1000 ? "compact" : "standard",
    maximumFractionDigits: compact ? 1 : 0
  }).format(value || 0);
}

function number(value) {
  return new Intl.NumberFormat("en-US").format(value || 0);
}

function dateLabel(date) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function getField(row, aliases) {
  const key = Object.keys(row).find(k => aliases.includes(k.toLowerCase().trim().replace(/[_-]/g, " ")));
  return key === undefined ? undefined : row[key];
}

function normalizeRows(rows) {
  return rows.map((row, i) => {
    const dateValue = getField(row, ["date", "order date", "sales date", "transaction date"]);
    const product = getField(row, ["product", "product name", "item", "item name"]);
    const category = getField(row, ["category", "product category"]) || "Uncategorized";
    const region = getField(row, ["region", "market", "territory"]) || "Unspecified";
    const units = Number(getField(row, ["units", "quantity", "qty", "units sold"])) || 1;
    const revenue = Number(String(getField(row, ["revenue", "sales", "total", "amount", "sales amount"]) || 0).replace(/[$,]/g, ""));
    const channel = getField(row, ["channel", "sales channel", "source"]) || "Other";
    const parsedDate = dateValue instanceof Date ? dateValue : new Date(dateValue);
    if (!product || !revenue || Number.isNaN(parsedDate.getTime())) return null;
    return { date: parsedDate, product: String(product), category: String(category), region: String(region), units, revenue, channel: String(channel), id: i };
  }).filter(Boolean).sort((a, b) => b.date - a.date);
}

function populateFilters() {
  const currentRegion = els.regionFilter.value;
  const currentCategory = els.categoryFilter.value;
  fillSelect(els.regionFilter, [...new Set(rawData.map(d => d.region))].sort(), "All regions", currentRegion);
  fillSelect(els.categoryFilter, [...new Set(rawData.map(d => d.category))].sort(), "All categories", currentCategory);
}

function fillSelect(select, values, allLabel, selected) {
  select.innerHTML = `<option value="all">${allLabel}</option>` + values.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("");
  select.value = values.includes(selected) ? selected : "all";
}

function applyFilters() {
  const days = els.dateFilter.value;
  const region = els.regionFilter.value;
  const category = els.categoryFilter.value;
  const search = els.searchFilter.value.trim().toLowerCase();
  const newest = new Date(Math.max(...rawData.map(d => d.date.getTime())));
  filteredData = rawData.filter(row => {
    const age = (newest - row.date) / 86400000;
    return (days === "all" || age <= Number(days))
      && (region === "all" || row.region === region)
      && (category === "all" || row.category === category)
      && (!search || row.product.toLowerCase().includes(search));
  });
  render();
}

function render() {
  const revenue = sum(filteredData, "revenue");
  const units = sum(filteredData, "units");
  const orders = filteredData.length;
  const aov = orders ? revenue / orders : 0;
  document.getElementById("totalRevenue").textContent = money(revenue, revenue >= 1000000);
  document.getElementById("totalOrders").textContent = number(orders);
  document.getElementById("averageOrder").textContent = money(aov);
  document.getElementById("unitsSold").textContent = number(units);
  document.getElementById("recordCountSide").textContent = `${number(rawData.length)} records`;

  const regions = groupSum(filteredData, "region", "revenue");
  const topRegion = regions[0];
  document.getElementById("bestRegion").textContent = `Top region: ${topRegion ? topRegion.name : "—"}`;
  document.getElementById("revenueChange").textContent = `${number(orders)} transactions in selected period`;
  document.getElementById("ordersChange").textContent = `${new Set(filteredData.map(d => d.product)).size} active products`;
  setWidth("orderProgress", Math.min(100, orders / Math.max(rawData.length, 1) * 100));
  setWidth("aovProgress", Math.min(100, aov / 8));
  setWidth("unitsProgress", Math.min(100, units / Math.max(sum(rawData, "units"), 1) * 100));

  renderSparkline();
  renderRevenueChart();
  renderRegionDonut();
  renderProductBars();
  renderInsights();
  renderTable();
}

function setWidth(id, value) { document.getElementById(id).style.width = `${Math.max(4, value)}%`; }
function sum(rows, key) { return rows.reduce((total, row) => total + Number(row[key] || 0), 0); }

function groupSum(rows, groupKey, valueKey) {
  const grouped = rows.reduce((acc, row) => {
    acc[row[groupKey]] = (acc[row[groupKey]] || 0) + Number(row[valueKey] || 0);
    return acc;
  }, {});
  return Object.entries(grouped).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

function monthlyData() {
  const grouped = {};
  filteredData.forEach(row => {
    const key = `${row.date.getFullYear()}-${String(row.date.getMonth() + 1).padStart(2, "0")}`;
    grouped[key] = (grouped[key] || 0) + row.revenue;
  });
  return Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([key, value]) => ({
    key, value, label: new Date(`${key}-02`).toLocaleDateString("en-US", { month: "short" })
  }));
}

function renderSparkline() {
  const data = monthlyData();
  const max = Math.max(...data.map(d => d.value), 1);
  const points = data.map((d, i) => `${i * (100 / Math.max(data.length - 1, 1))},${28 - d.value / max * 24}`).join(" ");
  document.getElementById("revenueSpark").innerHTML = `<svg viewBox="0 0 100 28" preserveAspectRatio="none"><polyline points="${points}" fill="none" stroke="#0f7b5b" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}

function renderRevenueChart() {
  const data = monthlyData();
  const container = document.getElementById("revenueChart");
  if (!data.length) return container.innerHTML = emptyChart("No revenue in this selection");
  const width = 700, height = 270, left = 52, right = 12, top = 12, bottom = 32;
  const max = Math.max(...data.map(d => d.value), 1);
  const x = i => left + i * ((width - left - right) / Math.max(data.length - 1, 1));
  const y = value => top + (1 - value / max) * (height - top - bottom);
  const points = data.map((d, i) => `${x(i)},${y(d.value)}`).join(" ");
  const area = `${left},${height-bottom} ${points} ${x(data.length-1)},${height-bottom}`;
  const grids = [0, .25, .5, .75, 1].map(v => {
    const gy = top + v * (height - top - bottom);
    return `<line class="chart-gridline" x1="${left}" y1="${gy}" x2="${width-right}" y2="${gy}"/><text class="chart-label" x="0" y="${gy+3}">${money(max * (1-v), true)}</text>`;
  }).join("");
  const labels = data.map((d, i) => `<text class="chart-label" text-anchor="middle" x="${x(i)}" y="${height-8}">${d.label}</text>`).join("");
  const dots = data.map((d, i) => `<circle class="chart-point" cx="${x(i)}" cy="${y(d.value)}" r="3"><title>${d.label}: ${money(d.value)}</title></circle>`).join("");
  container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none"><defs><linearGradient id="areaGradient" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#0f7b5b" stop-opacity=".2"/><stop offset="100%" stop-color="#0f7b5b" stop-opacity="0"/></linearGradient></defs>${grids}<polygon class="chart-area" points="${area}"/><polyline class="chart-line" points="${points}"/>${dots}${labels}</svg>`;
}

function emptyChart(message) { return `<div class="empty">${message}</div>`; }

function renderRegionDonut() {
  const regions = groupSum(filteredData, "region", "revenue");
  const total = regions.reduce((a, b) => a + b.value, 0);
  let cursor = 0;
  const stops = regions.map((item, i) => {
    const start = cursor;
    cursor += total ? item.value / total * 100 : 0;
    return `${COLORS[i % COLORS.length]} ${start}% ${cursor}%`;
  });
  const donut = document.getElementById("regionDonut");
  donut.style.background = total ? `conic-gradient(${stops.join(",")})` : "#edf2ef";
  donut.innerHTML = `<div class="donut-center"><strong>${regions.length}</strong><span>regions</span></div>`;
  document.getElementById("regionLegend").innerHTML = regions.slice(0, 5).map((item, i) =>
    `<div class="donut-item"><i style="background:${COLORS[i % COLORS.length]}"></i><span>${escapeHtml(item.name)}</span><strong>${total ? Math.round(item.value / total * 100) : 0}%</strong></div>`
  ).join("") || `<div class="empty">No region data</div>`;
}

function renderProductBars() {
  const revenue = groupSum(filteredData, "product", "revenue");
  const units = groupSum(filteredData, "product", "units");
  const lookup = Object.fromEntries(units.map(x => [x.name, x.value]));
  const products = (productSort === "revenue" ? revenue : units).slice(0, 6);
  const max = Math.max(...products.map(p => p.value), 1);
  document.getElementById("sortProducts").textContent = productSort === "revenue" ? "By revenue ↓" : "By units ↓";
  document.getElementById("productBars").innerHTML = products.map(item =>
    `<div class="product-row"><div class="product-name"><strong>${escapeHtml(item.name)}</strong><span>${number(lookup[item.name])} units sold</span></div><div class="bar-track"><div class="bar-fill" style="width:${item.value/max*100}%"></div></div><div class="product-value">${productSort === "revenue" ? money(item.value, true) : number(item.value)}</div></div>`
  ).join("") || `<div class="empty">No product data</div>`;
}

function renderInsights() {
  const product = groupSum(filteredData, "product", "revenue")[0];
  const region = groupSum(filteredData, "region", "revenue")[0];
  const category = groupSum(filteredData, "category", "revenue")[0];
  const channel = groupSum(filteredData, "channel", "revenue")[0];
  const total = sum(filteredData, "revenue");
  const insights = [
    ["↗", "Revenue leader", product ? `${product.name} generated ${money(product.value)}, or ${Math.round(product.value / total * 100)}% of revenue.` : "No data for this selection."],
    ["◎", "Strongest market", region ? `${region.name} leads regional sales at ${money(region.value)}.` : "No regional data available."],
    ["◇", "Category signal", category ? `${category.name} is the highest-value category in the current view.` : "No category data available."],
    ["$", "Preferred channel", channel ? `${channel.name} is the leading sales channel by revenue.` : "No channel data available."]
  ];
  document.getElementById("insights").innerHTML = insights.map(x => `<div class="insight"><span class="insight-icon">${x[0]}</span><div><strong>${x[1]}</strong><p>${escapeHtml(x[2])}</p></div></div>`).join("");
}

function renderTable() {
  const body = document.getElementById("transactionTable");
  body.innerHTML = filteredData.slice(0, 12).map(row => `<tr><td>${dateLabel(row.date)}</td><td>${escapeHtml(row.product)}</td><td><span class="tag">${escapeHtml(row.category)}</span></td><td>${escapeHtml(row.region)}</td><td>${number(row.units)}</td><td>${money(row.revenue)}</td><td>${escapeHtml(row.channel)}</td></tr>`).join("")
    || `<tr><td colspan="7" class="empty">No transactions match these filters.</td></tr>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[char]));
}

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const headers = splitCsvLine(lines.shift());
  return lines.map(line => Object.fromEntries(splitCsvLine(line).map((value, i) => [headers[i], value])));
}

function splitCsvLine(line) {
  const cells = []; let value = ""; let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { cells.push(value.trim()); value = ""; }
    else value += char;
  }
  cells.push(value.trim());
  return cells;
}

async function importFile(file) {
  try {
    let rows;
    const extension = file.name.toLowerCase().split(".").pop();
    if (extension === "csv") rows = parseCsv(await file.text());
    else if (["db", "sqlite", "sqlite3"].includes(extension)) {
      if (typeof initSqlJs === "undefined") throw new Error("SQLite reader did not load. Check your internet connection.");
      const SQL = await initSqlJs({ locateFile: name => `https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/${name}` });
      const database = new SQL.Database(new Uint8Array(await file.arrayBuffer()));
      const tableResult = database.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name LIMIT 1");
      const tableName = tableResult[0]?.values[0]?.[0];
      if (!tableName) throw new Error("The SQLite database contains no readable tables.");
      const safeTableName = String(tableName).replace(/"/g, '""');
      const result = database.exec(`SELECT * FROM "${safeTableName}"`);
      rows = result[0] ? result[0].values.map(values => Object.fromEntries(result[0].columns.map((column, i) => [column, values[i]]))) : [];
      database.close();
    }
    else {
      if (typeof XLSX === "undefined") throw new Error("Excel reader did not load. Check your internet connection or use CSV.");
      const workbook = XLSX.read(await file.arrayBuffer(), { cellDates: true });
      rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
    }
    const normalized = normalizeRows(rows);
    if (!normalized.length) throw new Error("No valid rows found. Include date, product, revenue/sales, and optional category, region, units, and channel columns.");
    rawData = normalized;
    els.dateFilter.value = "all";
    populateFilters();
    applyFilters();
    toast(`Imported ${number(normalized.length)} sales records`);
  } catch (error) {
    toast(error.message, true);
  } finally {
    els.fileInput.value = "";
  }
}

function exportCsv() {
  const headers = ["Date", "Product", "Category", "Region", "Units", "Revenue", "Channel"];
  const rows = filteredData.map(r => [r.date.toISOString().slice(0,10), r.product, r.category, r.region, r.units, r.revenue, r.channel]);
  const csv = [headers, ...rows].map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  link.download = "filtered-sales-data.csv";
  link.click();
  URL.revokeObjectURL(link.href);
  toast(`Exported ${number(rows.length)} records`);
}

let toastTimer;
function toast(message, error = false) {
  const element = document.getElementById("toast");
  element.textContent = message;
  element.style.background = error ? "#8f3540" : "#173a30";
  element.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("show"), 3500);
}

[els.dateFilter, els.regionFilter, els.categoryFilter].forEach(el => el.addEventListener("change", applyFilters));
els.searchFilter.addEventListener("input", applyFilters);
els.fileInput.addEventListener("change", event => event.target.files[0] && importFile(event.target.files[0]));
els.clearFilters.addEventListener("click", () => {
  els.dateFilter.value = "all"; els.regionFilter.value = "all"; els.categoryFilter.value = "all"; els.searchFilter.value = ""; applyFilters();
});
els.resetButton.addEventListener("click", () => {
  rawData = generateSampleData(); els.dateFilter.value = "365"; els.searchFilter.value = ""; populateFilters(); applyFilters(); toast("Sample data restored");
});
els.exportButton.addEventListener("click", exportCsv);
els.sortProducts.addEventListener("click", () => { productSort = productSort === "revenue" ? "units" : "revenue"; renderProductBars(); });

populateFilters();
applyFilters();
