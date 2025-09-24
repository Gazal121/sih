import React, { useState } from "react";
import { Upload, Loader2, Download } from "lucide-react";
import { motion } from "framer-motion";
import { createWorker } from "tesseract.js";

/**
 * UploadImage.jsx
 * - multiple preprocessing variants
 * - multiple OCR passes aggregated
 * - consolidated field extraction with confidences
 * - shelf-life / best-before detection included
 *
 * NOTES:
 * - Install: npm i tesseract.js framer-motion lucide-react
 * - This runs in-browser. For best production accuracy consider server-side OCR (Google Vision/AWS Textract) — I explain below.
 */

const MAX_DIMENSION = 1600; // upscale/downscale target max dimension

// Utility: load image from file or dataURL
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Canvas helpers: draw image scaled to max dimension and return canvas & ctx
async function drawToCanvasFromFile(file, scaleLimit = 1) {
  const src = URL.createObjectURL(file);
  const img = await loadImage(src);
  const scale = Math.min(scaleLimit, MAX_DIMENSION / Math.max(img.width, img.height)) || 1;
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  URL.revokeObjectURL(src);
  return { canvas, ctx, w, h };
}

// Convert imageData to grayscale array and back
function imageDataToGray(imageData) {
  const { data, width, height } = imageData;
  const gray = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    gray[j] = lum;
  }
  return { gray, width, height };
}
function grayToImageData(gray, width, height, ctx) {
  const out = ctx.createImageData(width, height);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) {
    const v = gray[j];
    out.data[i] = out.data[i + 1] = out.data[i + 2] = v;
    out.data[i + 3] = 255;
  }
  return out;
}

// Otsu threshold
function otsuThreshold(gray) {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let varMax = 0;
  let threshold = 0;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const varBetween = wB * wF * (mB - mF) * (mB - mF);
    if (varBetween > varMax) {
      varMax = varBetween;
      threshold = t;
    }
  }
  return threshold;
}

// Adaptive threshold via integral image (fast)
function adaptiveThreshold(gray, width, height, blockSize = 35, C = 7) {
  const integral = new Float64Array((width + 1) * (height + 1));
  // build integral image
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    for (let x = 1; x <= width; x++) {
      const val = gray[(y - 1) * width + (x - 1)];
      rowSum += val;
      integral[y * (width + 1) + x] = integral[(y - 1) * (width + 1) + x] + rowSum;
    }
  }
  const half = Math.floor(blockSize / 2);
  const out = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    const y1 = Math.max(0, y - half);
    const y2 = Math.min(height - 1, y + half);
    for (let x = 0; x < width; x++) {
      const x1 = Math.max(0, x - half);
      const x2 = Math.min(width - 1, x + half);
      const area = (x2 - x1 + 1) * (y2 - y1 + 1);
      const sum =
        integral[(y2 + 1) * (width + 1) + (x2 + 1)] -
        integral[(y1) * (width + 1) + (x2 + 1)] -
        integral[(y2 + 1) * (width + 1) + (x1)] +
        integral[(y1) * (width + 1) + x1];
      const mean = sum / area;
      const idx = y * width + x;
      out[idx] = gray[idx] > mean - C ? 255 : 0;
    }
  }
  return out;
}

// Simple contrast stretch
function contrastStretch(gray) {
  let min = 255,
    max = 0;
  for (let i = 0; i < gray.length; i++) {
    if (gray[i] < min) min = gray[i];
    if (gray[i] > max) max = gray[i];
  }
  const range = max - min || 1;
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) {
    out[i] = Math.max(0, Math.min(255, Math.round(((gray[i] - min) * 255) / range)));
  }
  return out;
}

// Simple 3x3 sharpen kernel
function sharpen(gray, width, height) {
  const out = new Uint8ClampedArray(gray.length);
  const kernel = [0, -1, 0, -1, 5, -1, 0, -1, 0];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      let sum = 0,
        k = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const px = x + kx;
          const py = y + ky;
          sum += gray[py * width + px] * kernel[k++];
        }
      }
      out[y * width + x] = Math.max(0, Math.min(255, sum));
    }
  }
  // edges: copy
  for (let i = 0; i < width; i++) {
    out[i] = gray[i];
    out[(height - 1) * width + i] = gray[(height - 1) * width + i];
  }
  for (let j = 0; j < height; j++) {
    out[j * width] = gray[j * width];
    out[j * width + (width - 1)] = gray[j * width + (width - 1)];
  }
  return out;
}

// Build a processed dataURL variant
async function buildVariantDataURL(file, variant = "otsu") {
  const { canvas, ctx, w, h } = await drawToCanvasFromFile(file, 1.6); // allow modest upscale
  const imageData = ctx.getImageData(0, 0, w, h);
  const { gray, width, height } = imageDataToGray(imageData);

  let processedGray;
  if (variant === "otsu") {
    const t = otsuThreshold(gray);
    processedGray = new Uint8ClampedArray(gray.length);
    for (let i = 0; i < gray.length; i++) processedGray[i] = gray[i] > t ? 255 : 0;
  } else if (variant === "adaptive") {
    const cs = contrastStretch(gray);
    processedGray = adaptiveThreshold(cs, width, height, 35, 7);
  } else if (variant === "sharpen") {
    const cs = contrastStretch(gray);
    const shr = sharpen(cs, width, height);
    processedGray = adaptiveThreshold(shr, width, height, 25, 6);
  } else {
    processedGray = gray;
  }

  const outImg = grayToImageData(processedGray, width, height, ctx);
  ctx.putImageData(outImg, 0, 0);
  return canvas.toDataURL("image/png");
}

// Combine multiple strings into one + normalize
function normalizeText(s) {
  return s ? s.replace(/\s+/g, " ").trim() : "";
}

export default function UploadImage() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [ocrRaw, setOcrRaw] = useState("");

  const handleFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setReport(null);
    setOcrRaw("");
  };

  const handleRun = async () => {
  if (!file) return alert("Please upload an image first.");
  setLoading(true);
  setReport(null);
  setProgress(1);

  try {
    // Build variants safely
    const variants = ["original", "otsu", "adaptive", "sharpen"];
    const variantDataURLs = [];

    for (const v of variants) {
      try {
        if (v === "original") {
          variantDataURLs.push(preview);
        } else {
          setProgress((p) => Math.min(99, p + 5));
          const dv = await buildVariantDataURL(file, v);
          variantDataURLs.push(dv);
        }
      } catch (e) {
        console.warn("Failed building variant:", v, e);
      }
    }

    // --- Tesseract.js v4+ worker ---
    const worker = createWorker({
      logger: (m) => {
        if (m.status === "recognizing text") {
          setProgress(Math.floor(m.progress * 100 * 0.99));
        }
      },
    });

    await worker.load();
    await worker.loadLanguage("eng");
    await worker.initialize("eng");

    await worker.setParameters({
      tessedit_char_whitelist:
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:/-()₹Rs %°+–—#@[]",
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
    });

    const passes = [];

    for (let i = 0; i < variantDataURLs.length; i++) {
      try {
        const res = await worker.recognize(variantDataURLs[i]);
        passes.push(res);
        setProgress((p) => Math.min(99, p + 5));
      } catch (e) {
        console.warn("OCR failed for variant:", variants[i], e);
      }
    }

    // Combine all texts
    const combinedFullText = normalizeText(passes.map((p) => p.data.text || "").join("\n\n"));
    setOcrRaw(combinedFullText);

    // --- Word-level extraction ---
    const combinedWords = [];
    passes.forEach((p, passIndex) => {
      (p.data.words || []).forEach((w) => {
        const text = (w.text || "").trim();
        const conf = w.confidence ?? w.conf ?? 0;
        combinedWords.push({
          text,
          textNorm: text.replace(/[^\w₹\d@.-]/g, "").toLowerCase(),
          conf,
          passIndex,
        });
      });
    });

    // Helper: find phrase
    const findPhrase = (phraseWords) => {
      const target = phraseWords.map((s) => s.replace(/[^\w₹\d@.-]/g, "").toLowerCase());
      let best = null;
      for (let i = 0; i < combinedWords.length; i++) {
        let j = 0,
          k = i,
          confs = [];
        while (k < combinedWords.length && j < target.length) {
          if (!combinedWords[k].textNorm) {
            k++;
            continue;
          }
          if (combinedWords[k].textNorm.includes(target[j]) || target[j].includes(combinedWords[k].textNorm)) {
            confs.push(combinedWords[k].conf || 0);
            j++;
          }
          k++;
        }
        if (j === target.length) {
          const avg = confs.reduce((a, b) => a + b, 0) / confs.length;
          if (!best || avg > best.avg) best = { avg, start: i, end: k - 1 };
        }
      }
      return best;
    };

    // Helper: find nearby number after keyword
    const findNearbyNumberAfter = (keywordList, window = 6) => {
      for (let i = 0; i < combinedWords.length; i++) {
        const wn = combinedWords[i].text.toLowerCase();
        for (const kw of keywordList) {
          if (wn.includes(kw)) {
            for (let j = i + 1; j <= i + window && j < combinedWords.length; j++) {
              const candidate = combinedWords[j].text.replace(/[,]/g, "");
              if (/₹?\s*[\d]+(?:[.,]\d+)?/.test(candidate) || /[0-9]+(?:[.,][0-9]+)?\s*(kg|g|ml|l|pcs|nos|gms|grams|kg\.)/i.test(candidate)) {
                const avgConf = combinedWords.slice(i + 1, j + 1).map((x) => x.conf || 0).reduce((a, b) => a + b, 0) / Math.max(1, j - i);
                return { value: combinedWords[j].text, conf: avgConf };
              }
            }
          }
        }
      }
      return null;
    };

    // --- Extraction rules (all rules included) ---
    const rules = [
      { key: "manufacturer", label: "Manufacturer / Packer / Importer", phrases: ["manufactured by", "manufacturer", "mfg by", "packed by", "importer"], valueNearby: false },
      { key: "netQuantity", label: "Net quantity", phrases: ["net quantity", "net wt", "net weight", "net qty", "net wt."], valueNearby: true },
      { key: "mrp", label: "MRP", phrases: ["mrp", "maximum retail price", "retail sale price", "price"], valueNearby: true },
      { key: "consumerCare", label: "Consumer care", phrases: ["consumer care", "customer care", "helpline", "contact us", "call us"], valueNearby: true },
      { key: "manufactureDate", label: "Manufacture / Import Date", phrases: ["date of manufacture", "mfg date", "mfd", "manufactured on", "packed on"], valueNearby: true },
      { key: "shelfLife", label: "Shelf life / Expiry", phrases: ["best before", "use by", "expiry", "best-before", "shelf life", "exp"], valueNearby: true },
      { key: "country", label: "Country of origin", phrases: ["country of origin", "made in"], valueNearby: false },
    ];

    const extracted = {};
    for (const r of rules) {
      let found = false,
        bestConf = 0,
        foundVal = null;
      for (const phrase of r.phrases) {
        const phraseWords = phrase.split(/\s+/);
        const match = findPhrase(phraseWords);
        if (match) {
          found = true;
          if (match.avg > bestConf) bestConf = match.avg;
          if (r.valueNearby) {
            const nearby = findNearbyNumberAfter([phrase]);
            if (nearby) foundVal = nearby.value;
          }
        }
      }
      extracted[r.key] = {
        label: r.label,
        found,
        confidence: Math.round(bestConf),
        value: foundVal || null,
        suggestion: found ? "Detected. Verify visually." : "Not detected — try clearer photo / crop.",
      };
    }

    // Overall compliance
    const musts = ["manufacturer", "netQuantity", "mrp", "consumerCare"];
    const mustPresent = musts.every((k) => extracted[k].found);
    const dateOk = extracted.manufactureDate.found || extracted.shelfLife.found;
    const overallCompliant = mustPresent && dateOk && extracted.country.found;

    setReport({
      summary: { overallCompliant, detectedLines: combinedFullText.split("\n").filter(Boolean).length },
      extracted,
      rawText: combinedFullText,
    });

    setProgress(100);
    await worker.terminate();
  } catch (err) {
    console.error("OCR error:", err);
    alert("OCR failed. Please try a different image.");
    setLoading(false);
  }
};


  const handleDownloadJSON = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `compliance-report-${new Date().toISOString()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-white flex items-start justify-center p-6">
      <motion.div
        className="w-full max-w-3xl bg-white border border-gray-100 shadow-lg rounded-2xl p-6"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
      >
        <h2 className="text-xl font-semibold">Upload & Compliance Checker</h2>

        <div className="mt-4" onDragOver={(e) => e.preventDefault()}>
          <label className="block">
            <input type="file" accept="image/*" className="hidden" onChange={handleFile} />
            <motion.div whileHover={{ scale: 1.01 }} className="flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-6 cursor-pointer" onClick={() => document.querySelector('input[type=file]')?.click()}>
              <Upload className="h-10 w-10 text-gray-500" />
              <p className="text-gray-600 mt-2">Drag & drop label image here or click to choose</p>
              <p className="text-xs text-gray-400 mt-1">High-resolution photos + straight angle improve OCR</p>
            </motion.div>
          </label>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border rounded p-2 text-center">
              <div className="text-xs text-gray-500 mb-1">Preview</div>
              {preview ? <img src={preview} alt="preview" className="mx-auto max-h-48 object-contain" /> : <div className="text-gray-300 p-6">No image selected</div>}
            </div>

            <div className="flex flex-col gap-2">
              <button onClick={handleRun} disabled={!file || loading} className={`px-4 py-2 rounded-lg text-white ${!file || loading ? "bg-gray-300" : "bg-blue-600 hover:bg-blue-700"}`}>
                {loading ? <span className="flex items-center gap-2"><Loader2 className="animate-spin h-4 w-4" />Processing ({progress}%)</span> : "Run OCR & Generate Report"}
              </button>

              <button onClick={() => { setFile(null); setPreview(""); setReport(null); setOcrRaw(""); }} className="px-3 py-2 rounded-lg border">
                Clear
              </button>

              {report && <button onClick={handleDownloadJSON} className="px-3 py-2 rounded-lg border flex items-center gap-2"><Download className="h-4 w-4" />Download JSON</button>}
            </div>
          </div>

          {ocrRaw && (
            <motion.pre initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-4 p-3 bg-gray-50 rounded text-xs max-h-40 overflow-auto text-left whitespace-pre-wrap">
              {ocrRaw}
            </motion.pre>
          )}

          {report && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="mt-6 bg-white border border-gray-100 rounded-lg p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold">Compliance Report</h3>
                  <p className="text-sm text-gray-500 mt-1">{report.summary.overallCompliant ? "Overall: COMPLIANT" : "Overall: NON-COMPLIANT"}</p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2">
                {Object.keys(report.extracted).map((k) => {
                  const d = report.extracted[k];
                  return (
                    <div key={k} className="flex items-start gap-3 p-2 rounded border">
                      <div className="mt-1">{d.found ? <span className="text-green-600">✅</span> : <span className="text-red-500">❌</span>}</div>
                      <div className="flex-1 text-left">
                        <div className="text-sm font-medium">{d.label}</div>
                        <div className="text-xs text-gray-600 mt-1">Value: {d.value ?? "—"}</div>
                        <div className="text-xs text-gray-500 mt-1">Confidence: {d.confidence}%</div>
                        <div className="text-xs text-gray-600 mt-1">{d.suggestion}</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-4 p-3 bg-gray-50 rounded text-sm text-gray-700">
                <strong>Summary:</strong> {report.summary.overallCompliant ? "COMPLIANT" : "NON-COMPLIANT"} — Detected ~{report.summary.detectedLines} text lines. Review extracted values and suggestions above.
              </div>
            </motion.div>
          )}
        </div>
      </motion.div>
    </div>
  );
}













