const $ = s => document.querySelector(s);
let chosen = null,
    previewUrl = null,
    figures = [],
    selected = new Set();
let pickOne = false;
const PICK_ONE = new Set(["s04", "s05", "s06", "s07"]);
let selectedBitRate = null;

const drop = $("#drop"),
    fileInput = $("#file"),
    clearBtn = $("#clearImg"),
    sampleBtn = $("#useSample");
drop.onclick = () => fileInput.click();
drop.onkeydown = e => {
    if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fileInput.click();
    }
};
fileInput.onchange = () => setFile(fileInput.files[0]);
drop.ondragover = e => { e.preventDefault();
    drop.classList.add("over"); };
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = e => { e.preventDefault();
    drop.classList.remove("over");
    setFile(e.dataTransfer.files[0]); };

function setFile(f) {
    if (!f) return;
    if (f.type && !f.type.startsWith("image/")) {
        $("#status").textContent = "Error: Please select a valid image file.";
        return;
    }
    chosen = f;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(f);
    const img = document.createElement("img");
    img.src = previewUrl;
    img.alt = "preview";
    const name = document.createElement("div");
    name.textContent = f.name;
    drop.replaceChildren(img, name);
    if (clearBtn) clearBtn.hidden = false;
}

if (sampleBtn) {
    sampleBtn.onclick = async () => {
        try {
            const res = await fetch("/static/sample.jpg");
            if (!res.ok) throw new Error("Could not load sample image.");
            const blob = await res.blob();
            setFile(new File([blob], "sample.jpg", { type: blob.type || "image/jpeg" }));
        } catch (err) {
            $("#status").textContent = "Error: " + err.message;
        }
    };
}

if (clearBtn) {
    clearBtn.onclick = () => {
        chosen = null;
        fileInput.value = "";
        if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
            previewUrl = null;
        }
        const txt = document.createElement("div");
        txt.id = "dropText";
        txt.textContent = "Click or drag an image here";
        drop.replaceChildren(txt);
        clearBtn.hidden = true;
    };
}
document.querySelectorAll("button[data-s]").forEach(btn => {
    btn.onclick = () => run(btn.dataset.s, btn.textContent);
});

const PYODIDE_CDN = "https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide.js";
const SESSIONS_META = {
    s04: { script: "/session04_digital_images.py", name: "image_name.jpg", needsImage: true, path: "/session04-digital-images" },
    s05: { script: "/session05_histogram.py", name: "image_name.jpg", needsImage: true, path: "/session05-histogram" },
    s06: { script: "/session06_color_models.py", name: "flowers.jpg", needsImage: false, path: "/session06-color-models" },
    s07: { script: "/session07_image_quantization.py", name: "flowers.jpg", needsImage: false, path: "/session07-image-quantization" },
};
let usePyodide = location.port === "5500" ||
    location.hostname.endsWith(".web.app") ||
    location.hostname.endsWith(".firebaseapp.com");

function updateModeChip() {
    const chip = document.querySelector(".chip.live");
    if (!chip) return;
    chip.innerHTML = `<i class="dot"></i>${usePyodide ? "pyodide (browser)" : "server online"}`;
}
updateModeChip();
let pyodidePromise = null;

const PY_RUNNER = `
import base64, contextlib, io, json, os, runpy, shutil, tempfile, traceback
import cv2
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

def _png(fig):
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=90, bbox_inches="tight")
    return base64.b64encode(buf.getvalue()).decode()

def _decode_resized(image_bytes, max_side=512):
    bgr = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
    if bgr is None:
        raise ValueError("Could not read the uploaded image.")
    scale = max_side / max(bgr.shape[:2])
    if scale < 1:
        bgr = cv2.resize(bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    return bgr

def quantized_figures(image_bytes, max_side=512):
    if image_bytes:
        bgr = _decode_resized(image_bytes, max_side)
    else:
        x = np.linspace(0, 255, 300, dtype=np.uint8)
        g = np.tile(x, (300, 1))
        bgr = cv2.merge([g, g.T, 255 - g])
        cv2.circle(bgr, (150, 150), 60, (255, 255, 255), -1)
    image = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    jobs = [("Original (8-bit / 256 levels)", None)] + [
        (f"{b}-bit Quantization ({2 ** b} levels)", b) for b in (8, 7, 6, 5, 4, 3, 2, 1)
    ]
    parts = []
    for title, bits in jobs:
        if bits is None:
            out = image
        else:
            bins = np.linspace(0, image.max(), 2 ** bits)
            out = bins[np.digitize(image, bins) - 1]
        fig = Figure(figsize=(6, 6))
        FigureCanvasAgg(fig)
        ax = fig.add_subplot(111)
        ax.imshow(np.clip(out, 0, 255).astype(np.uint8))
        ax.set_title(title)
        ax.axis("off")
        parts.append({"title": title, "png": _png(fig)})
    return parts

def _figure_title(fig, n):
    if fig._suptitle is not None and fig._suptitle.get_text():
        return f"{n}. {fig._suptitle.get_text()}"
    titles = [ax.get_title() for ax in fig.axes if ax.get_title()]
    return f"{n}. " + " | ".join(titles) if titles else f"{n}. Figure"

def run_api(key, script_name, script_text, expected_name, needs_image, use_synth):
    data = bytes(_img_bytes.to_py()) if _img_bytes is not None else None
    if not needs_image and use_synth:
        data = None
    if needs_image and not data:
        return json.dumps({"error": "Please choose an image first."})
    workdir = tempfile.mkdtemp()
    figures = []
    collect = (key != "s07")
    try:
        if data:
            img = _decode_resized(data, 512)
            cv2.imwrite(os.path.join(workdir, expected_name), img)
        script_path = os.path.join(workdir, script_name)
        with open(script_path, "w", encoding="utf-8") as f:
            f.write(script_text)
        def fake_show(*args, **kwargs):
            if collect:
                for num in plt.get_fignums():
                    fig = plt.figure(num)
                    figures.append({"title": _figure_title(fig, len(figures) + 1), "png": _png(fig)})
            plt.close("all")
        old_show, old_cwd, out = plt.show, os.getcwd(), io.StringIO()
        plt.show = fake_show
        os.chdir(workdir)
        try:
            with contextlib.redirect_stdout(out):
                runpy.run_path(script_path, run_name="__main__")
        except Exception:
            out.write("\\n" + traceback.format_exc())
        finally:
            plt.show = old_show
            os.chdir(old_cwd)
            plt.close("all")
        if key == "s07":
            figures = quantized_figures(data)
        return json.dumps({"figures": figures, "output": out.getvalue(), "version": 2})
    except Exception as e:
        return json.dumps({"error": str(e)})
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
`;

function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${src}"]`)) return resolve();
        const s = document.createElement("script");
        s.src = src;
        s.onload = resolve;
        s.onerror = () => reject(new Error("Failed to load Pyodide from CDN."));
        document.head.appendChild(s);
    });
}

async function getPyodide(statusEl) {
    if (!pyodidePromise) {
        pyodidePromise = (async () => {
            statusEl.innerHTML = `<span class="spinner"></span> Loading Python (Pyodide) runtime...`;
            await loadScriptOnce(PYODIDE_CDN);
            const pyodide = await loadPyodide();
            statusEl.innerHTML = `<span class="spinner"></span> Loading NumPy, Matplotlib &amp; OpenCV...`;
            await pyodide.loadPackage(["numpy", "matplotlib", "opencv-python"]);
            pyodide.runPython(PY_RUNNER);
            return pyodide;
        })().catch(err => {
            pyodidePromise = null;
            throw err;
        });
    }
    return pyodidePromise;
}

async function runWithPyodide(key, label) {
    const meta = SESSIONS_META[key];
    if (!meta) throw new Error("Unknown session");
    const statusEl = $("#status");
    const pyodide = await getPyodide(statusEl);
    statusEl.innerHTML = `<span class="spinner"></span> Running ${label} in browser...`;

    const scriptRes = await fetch(meta.script);
    if (!scriptRes.ok) throw new Error(`Could not fetch ${meta.script}`);
    const scriptText = await scriptRes.text();

    const imgBytes = chosen ? new Uint8Array(await chosen.arrayBuffer()) : null;
    pyodide.globals.set("_img_bytes", imgBytes);
    const fn = pyodide.globals.get("run_api");
    const raw = fn(key, meta.script.split("/").pop(), scriptText, meta.name, meta.needsImage, $("#synth").checked);
    fn.destroy();
    pyodide.globals.set("_img_bytes", null);
    const data = JSON.parse(raw);
    if (data.error) throw new Error(data.error);
    return data;
}

async function run(key, label) {
    document.querySelectorAll("button[data-s]").forEach(b => b.disabled = true);
    $("#status").innerHTML = `<span class="spinner"></span> Running ${label}...`;
    try {
        let data;
        if (usePyodide) {
            data = await runWithPyodide(key, label);
        } else {
            const fd = new FormData();
            if (chosen) fd.append("image", chosen);
            fd.append("synthetic", $("#synth").checked ? "1" : "0");
            const res = await fetch("/api/run/" + key, { method: "POST", body: fd });
            const raw = await res.text();
            try {
                data = JSON.parse(raw);
            } catch {
                if (res.status === 404 || res.status === 405) {
                    usePyodide = true;
                    updateModeChip();
                    data = await runWithPyodide(key, label);
                } else {
                    throw new Error(`Server error (${res.status})`);
                }
            }
            if (!usePyodide && !res.ok) throw new Error(data.error || "Request failed");
        }
        document.querySelectorAll("button[data-s]").forEach(b => {
            b.classList.toggle("active", b.dataset.s === key);
        });
        if (SESSIONS_META[key] && location.pathname !== "/static/index.html") {
            history.replaceState(null, "", SESSIONS_META[key].path);
        }
        figures = data.figures.filter(f => !/separations/i.test(f.title));
        figures.forEach((f, i) => { f.title = f.title.replace(/^\d+\.\s*/, (i + 1) + ". "); });
        pickOne = PICK_ONE.has(key);
        $("#console").textContent = data.output || "(no printed output)";
        selectedBitRate = figures.length ? 0 : null;
        selected = new Set(figures.length ? [0] : []);
        buildResults();
        render();
        if (!data.version) {
            $("#status").textContent = "WARNING: the page is new but server.py is OLD. Replace server.py, press Ctrl+C in the terminal, then run: python server.py";
        } else if (figures.length) {
            $("#status").textContent = pickOne ?
                `${label}: click a button to see that result.` :
                `${label}: ${figures.length} item(s) - tick what you want to see.`;
        }
    } catch (err) {
        $("#status").textContent = "Error: " + err.message;
    } finally {
        document.querySelectorAll("button[data-s]").forEach(b => b.disabled = false);
    }
}

function selectBitRate(i) {
    selectedBitRate = i;
    render();
}

function buildPicker(box) {
    figures.forEach((f, i) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "res-row pick";
        btn.textContent = f.title.replace(/^\d+\.\s*/, "").replace(/levels/i, "Levels");
        btn.dataset.i = i;
        btn.onclick = () => selectBitRate(i);
        box.appendChild(btn);
    });
}

function buildResults() {
    const box = $("#results");
    box.innerHTML = "";
    if (!figures.length) {
        box.className = "placeholder";
        box.textContent = "This session drew no figures.";
        return;
    }
    box.className = "";
    if (pickOne) return buildPicker(box);

    figures.forEach((f, i) => {
        const row = document.createElement("label");
        row.className = "res-row";
        row.innerHTML = '<input type="checkbox"><span></span>';
        row.querySelector("span").textContent = f.title;
        const cb = row.querySelector("input");
        cb.dataset.i = i;
        cb.onchange = () => { selected = new Set(cb.checked ? [i] : []);
            render(); };
        box.appendChild(row);
    });
}

function render() {
    if (pickOne) {
        selected = new Set(selectedBitRate === null ? [] : [selectedBitRate]);
        document.querySelectorAll("#results .res-row").forEach(row => {
            const on = +row.dataset.i === selectedBitRate;
            row.classList.toggle("on", on);
            row.setAttribute("aria-pressed", on);
            row.style.boxShadow = on ? "0 0 14px rgba(var(--accent-rgb),.45)" : "";
            row.style.fontWeight = on ? "700" : "";
        });
    }
    if (selected.size > 1) selected = new Set([
        [...selected].pop()
    ]);
    document.querySelectorAll("#results .res-row").forEach(row => {
        const cb = row.querySelector("input");
        const on = selected.has(+(cb || row).dataset.i);
        if (cb) cb.checked = on;
        row.classList.toggle("on", on);
        if (cb) {
            const locked = selected.size > 0 && !on;
            cb.disabled = locked;
            row.style.opacity = locked ? ".4" : "";
            row.style.cursor = locked ? "not-allowed" : "";
        }
    });

    const stage = $("#stage");
    const idx = [...selected].sort((a, b) => a - b);
    stage.innerHTML = "";
    stage.classList.toggle("multi", idx.length > 1);
    if (!idx.length) {
        stage.innerHTML = '<span class="placeholder">Tick one or more items on the left to display them.</span>';
        $("#status").textContent = "Nothing selected.";
        return;
    }
    idx.forEach(i => {
        const img = document.createElement("img");
        img.src = "data:image/png;base64," + figures[i].png;
        img.alt = figures[i].title;
        stage.appendChild(img);
    });
    $("#status").textContent = idx.length === 1 ? figures[idx[0]].title : `${idx.length} items selected`;
}

const _foot = document.querySelector(".foot");
if (_foot) _foot.textContent += "  |  script v6 (one choice only)";