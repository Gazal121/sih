import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  Legend,
} from "recharts";
import { Download, Search, Calendar, FileText } from "lucide-react";

// ===== Mock data =====
const MOCK_REPORTS = Array.from({ length: 48 }).map((_, i) => {
  const platforms = ["Amazon", "Flipkart", "Snapdeal", "Meesho"];
  const categories = ["Electronics", "Packaged Food", "Apparel", "Pharma"];
  const violationTypes = [
    "MRP Missing",
    "Incorrect Net Quantity",
    "Label Missing",
    "Weighing Mismatch",
  ];

  const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const date = new Date();
  date.setDate(date.getDate() - Math.floor(Math.random() * 30));

  return {
    id: `RPT-${1000 + i}`,
    date: date.toISOString(),
    platform: rand(platforms),
    productName: `Product ${i + 1}`,
    category: rand(categories),
    violation: Math.random() > 0.6 ? rand(violationTypes) : "Compliant",
    image: `https://picsum.photos/seed/${i}/80/80`,
    action: Math.random() > 0.7 ? "Reported" : "No Action",
    checkedBy: Math.random() > 0.5 ? "Officer A" : "Officer B",
  };
});

const COLORS = ["#4F46E5", "#06B6D4", "#F97316", "#EF4444"];

// ===== Helpers =====
const formatDate = (iso) => new Date(iso).toLocaleString();

const downloadCSV = (rows, filename = "reports.csv") => {
  const headers = Object.keys(rows[0] || {});
  const csv = [headers.join(",")]
    .concat(
      rows.map((r) => headers.map((h) => `"${String(r[h] ?? "").replace(/"/g, '""')}"`).join(","))
    )
    .join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// ===== Main Component =====
export default function ReportsPage() {
  const [reports, setReports] = useState(MOCK_REPORTS);

  // Filters
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [platform, setPlatform] = useState("All");
  const [category, setCategory] = useState("All");
  const [violation, setViolation] = useState("All");
  const [search, setSearch] = useState("");

  // UI
  const [selectedRows, setSelectedRows] = useState(new Set());
  const [showPrintPreview, setShowPrintPreview] = useState(false);

  // Derived lists for filter selects
  const platforms = useMemo(() => ["All", ...new Set(reports.map((r) => r.platform))], [reports]);
  const categories = useMemo(() => ["All", ...new Set(reports.map((r) => r.category))], [reports]);
  const violations = useMemo(() => ["All", ...new Set(reports.map((r) => r.violation))], [reports]);

  // Filtering logic
  const filtered = useMemo(() => {
    return reports.filter((r) => {
      const rDate = new Date(r.date);
      if (fromDate && rDate < new Date(fromDate)) return false;
      if (toDate) {
        const d = new Date(toDate);
        d.setHours(23, 59, 59, 999);
        if (rDate > d) return false;
      }
      if (platform !== "All" && r.platform !== platform) return false;
      if (category !== "All" && r.category !== category) return false;
      if (violation !== "All" && r.violation !== violation) return false;
      if (search) {
        const s = search.toLowerCase();
        if (!`${r.productName} ${r.id} ${r.platform}`.toLowerCase().includes(s)) return false;
      }
      return true;
    });
  }, [reports, fromDate, toDate, platform, category, violation, search]);

  // Summary stats
  const summary = useMemo(() => {
    const total = filtered.length;
    const violationsCount = filtered.filter((f) => f.violation && f.violation !== "Compliant").length;
    const byType = filtered.reduce((acc, cur) => {
      const key = cur.violation || "Compliant";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    return { total, violationsCount, byType };
  }, [filtered]);

  useEffect(() => {
    // In real app, fetch from API
    // fetch('/api/reports').then(r => r.json()).then(setReports)
  }, []);

  // Table actions
  const toggleRow = (id) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedRows(new Set(filtered.map((f) => f.id)));
  };

  const clearSelection = () => setSelectedRows(new Set());

  const exportSelectedCSV = () => {
    if (selectedRows.size === 0) return downloadCSV(filtered);
    const rows = filtered.filter((f) => selectedRows.has(f.id));
    downloadCSV(rows, "selected-reports.csv");
  };

  const exportAllCSV = () => {
    downloadCSV(filtered, "reports.csv");
  };

  const openPrintPreview = () => {
    setShowPrintPreview(true);
    setTimeout(() => window.print(), 300);
  };

  // Chart data
  const pieData = Object.entries(summary.byType).map(([name, value], i) => ({ name, value, color: COLORS[i % COLORS.length] }));
  const barData = Object.entries(
    filtered.reduce((acc, cur) => {
      acc[cur.platform] = (acc[cur.platform] || 0) + 1;
      return acc;
    }, {})
  ).map(([platform, count]) => ({ platform, count }));

  const trendData = (() => {
    const map = {};
    filtered.forEach((r) => {
      const d = new Date(r.date).toLocaleDateString();
      map[d] = (map[d] || 0) + (r.violation && r.violation !== "Compliant" ? 1 : 0);
    });
    return Object.entries(map)
      .sort((a, b) => new Date(a[0]) - new Date(b[0]))
      .map(([date, count]) => ({ date, count }));
  })();

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white p-6">
      <div className="max-w-[1200px] mx-auto">
        <header className="mb-6">
          <h1 className="text-3xl font-bold text-slate-800">Compliance Reports</h1>
          <p className="text-slate-500 mt-1">Date-driven, filterable, and exportable reports for legal metrology checks.</p>
        </header>

        {/* Filters */}
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="bg-white p-4 rounded-2xl shadow-sm mb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-slate-400" />
              <input
                type="date"
                className="px-3 py-2 border rounded-lg w-full"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
              <span className="mx-2 text-slate-400">—</span>
              <input type="date" className="px-3 py-2 border rounded-lg w-full" value={toDate} onChange={(e) => setToDate(e.target.value)} />
            </div>

            <div className="flex items-center gap-3">
              <select className="px-3 py-2 border rounded-lg w-1/2" value={platform} onChange={(e) => setPlatform(e.target.value)}>
                {platforms.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>

              <select className="px-3 py-2 border rounded-lg w-1/2" value={category} onChange={(e) => setCategory(e.target.value)}>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  className="w-full px-3 py-2 border rounded-lg pl-10"
                  placeholder="Search by product, id or platform"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <Search className="absolute left-3 top-2.5 w-5 h-5 text-slate-400" />
              </div>

              <select className="px-3 py-2 border rounded-lg w-56" value={violation} onChange={(e) => setViolation(e.target.value)}>
                {violations.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>

              <button
                className="flex items-center gap-2 px-3 py-2 bg-indigo-600 text-white rounded-lg shadow hover:bg-indigo-700"
                onClick={() => {
                  setFromDate("");
                  setToDate("");
                  setPlatform("All");
                  setCategory("All");
                  setViolation("All");
                  setSearch("");
                }}
              >
                Reset
              </button>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <FileText className="w-4 h-4" />
              <span>
                Showing <strong>{filtered.length}</strong> reports • <strong>{summary.violationsCount}</strong> violations
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button onClick={exportSelectedCSV} className="px-3 py-2 border rounded-lg flex items-center gap-2">
                <Download className="w-4 h-4" /> Export CSV
              </button>

              <button onClick={openPrintPreview} className="px-3 py-2 bg-emerald-600 text-white rounded-lg flex items-center gap-2">
                Print / PDF
              </button>
            </div>
          </div>
        </motion.section>

        {/* Summary + Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
          <div className="lg:col-span-1 bg-white p-4 rounded-2xl shadow-sm">
            <h3 className="text-slate-700 font-semibold">Summary</h3>
            <div className="mt-3 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-500">Products Checked</div>
                  <div className="text-2xl font-bold">{summary.total}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Violations</div>
                  <div className="text-2xl font-bold text-rose-600">{summary.violationsCount}</div>
                </div>
              </div>

              <div className="mt-2">
                <div className="text-xs text-slate-500">Top Violation Types</div>
                <ul className="mt-2 text-sm space-y-1">
                  {Object.entries(summary.byType)
                    .slice(0, 4)
                    .map(([k, v], i) => (
                      <li key={k} className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                        <span className="flex-1 text-slate-600">{k}</span>
                        <strong className="text-slate-700">{v}</strong>
                      </li>
                    ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 bg-white p-4 rounded-2xl shadow-sm">
            <h3 className="text-slate-700 font-semibold">Charts</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-3">
              <div className="col-span-1 h-44">
                <ResponsiveContainer>
                  <PieChart>
                    <Pie data={pieData} dataKey="value" nameKey="name" outerRadius={60} innerRadius={24}>
                      {pieData.map((entry, idx) => (
                        <Cell key={`cell-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="md:col-span-2 h-44">
                <ResponsiveContainer>
                  <BarChart data={barData}>
                    <XAxis dataKey="platform" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="count" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="mt-4 h-32">
              <ResponsiveContainer>
                <LineChart data={trendData}>
                  <XAxis dataKey="date" />
                  <YAxis />
                  <Tooltip />
                  <Line type="monotone" dataKey="count" stroke="#4F46E5" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white p-4 rounded-2xl shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="text-sm text-slate-500 border-b">
                <tr>
                  <th className="p-3 w-8">
                    <input type="checkbox" onChange={(e) => (e.target.checked ? selectAll() : clearSelection())} />
                  </th>
                  <th className="p-3">Date</th>
                  <th className="p-3">Product</th>
                  <th className="p-3">Platform</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Violation</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Action</th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id} className="border-b last:border-b-0 hover:bg-slate-50">
                    <td className="p-3 align-top">
                      <input type="checkbox" checked={selectedRows.has(r.id)} onChange={() => toggleRow(r.id)} />
                    </td>
                    <td className="p-3 align-top text-sm text-slate-600">{formatDate(r.date)}</td>
                    <td className="p-3 align-top">
                      <div className="flex items-center gap-3">
                        <img src={r.image} alt="thumb" className="w-10 h-10 rounded-md object-cover" />
                        <div>
                          <div className="font-medium text-slate-700">{r.productName}</div>
                          <div className="text-xs text-slate-500">ID: {r.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3 align-top text-sm">{r.platform}</td>
                    <td className="p-3 align-top text-sm">{r.category}</td>
                    <td className="p-3 align-top text-sm">
                      <div className={`inline-block px-2 py-1 rounded-md text-xs ${r.violation === "Compliant" ? "bg-emerald-100 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                        {r.violation}
                      </div>
                    </td>
                    <td className="p-3 align-top text-sm">{r.action}</td>
                    <td className="p-3 align-top text-sm">
                      <div className="flex items-center gap-2">
                        <button
                          className="px-2 py-1 bg-indigo-600 text-white rounded-md text-xs"
                          onClick={() => {
                            // open individual report - in a real app you'd navigate or open modal
                            alert(`Open report ${r.id}`);
                          }}
                        >
                          View
                        </button>

                        <button
                          className="px-2 py-1 border rounded-md text-xs"
                          onClick={() => {
                            downloadCSV([r], `${r.id}.csv`);
                          }}
                        >
                          CSV
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* bottom actions */}
          <div className="mt-4 flex items-center justify-between">
            <div className="text-sm text-slate-500">Selected: {selectedRows.size}</div>
            <div className="flex items-center gap-2">
              <button className="px-3 py-2 border rounded-lg" onClick={exportSelectedCSV}>
                Export Selected
              </button>
              <button className="px-3 py-2 border rounded-lg" onClick={exportAllCSV}>
                Export All
              </button>
            </div>
          </div>
        </div>

        {/* Print Preview (hidden in normal flow) */}
        {showPrintPreview && (
          <div className="hidden-print">
            <div className="p-6 bg-white mt-6 rounded-2xl">
              <h2 className="text-xl font-bold">Printable Report</h2>
              <p className="text-sm text-slate-500">Generated: {new Date().toLocaleString()}</p>

              <div className="mt-4">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr>
                      <th className="p-2 border">ID</th>
                      <th className="p-2 border">Date</th>
                      <th className="p-2 border">Product</th>
                      <th className="p-2 border">Platform</th>
                      <th className="p-2 border">Violation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => (
                      <tr key={r.id}>
                        <td className="p-2 border">{r.id}</td>
                        <td className="p-2 border">{new Date(r.date).toLocaleString()}</td>
                        <td className="p-2 border">{r.productName}</td>
                        <td className="p-2 border">{r.platform}</td>
                        <td className="p-2 border">{r.violation}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      <style jsx>{`
        @media print {
          body * { visibility: hidden }
          .hidden-print, .hidden-print * { visibility: visible }
          .hidden-print { position: absolute; left: 0; top: 0; width: 100% }
        }
      `}</style>
    </div>
  );
}
