# ============================================================================
# Multimedia Project - SERVER that runs Sessions 04 / 05 / 06 WITHOUT editing them
# (the web page itself lives in static/index.html + style.css + script.js)
# Put this file next to the three session files, then:
#     pip install flask opencv-python numpy matplotlib
#     python server.py
# and open http://127.0.0.1:5000 in your browser.
# ============================================================================

import base64
import contextlib
import io
import os
import runpy
import shutil
import tempfile
import threading
import traceback

import cv2
import numpy as np
import matplotlib
matplotlib.use("Agg")              # draw in memory, no pop-up windows
import matplotlib.pyplot as plt
from flask import Flask, jsonify, request, send_from_directory

HERE = os.path.dirname(os.path.abspath(__file__))

# key -> (script file, image name the script looks for, needs an image?)
SESSIONS = {
    "s04": ("session04_digital_images.py", "image_name.jpg", True),
    "s05": ("session05_histogram.py",      "image_name.jpg", True),
    "s06": ("session06_color_models.py",   "flowers.jpg",    False),
    "s07": ("session07_image_quantization.py", "flowers.jpg",    False),
}

RUN_LOCK = threading.Lock()   # the bridge changes cwd / plt.show, so run one at a time


def _png(fig):
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=90, bbox_inches="tight")
    return base64.b64encode(buf.getvalue()).decode()


def _split_subplots(fig):
    """Redraw every image subplot as its own picture (used by Session 07)."""
    parts = []
    for ax in fig.axes:
        if not ax.images:
            continue
        single, new_ax = plt.subplots(figsize=(6, 6))
        new_ax.imshow(np.clip(ax.images[0].get_array(), 0, 255).astype(np.uint8))
        new_ax.set_title(ax.get_title())
        new_ax.axis("off")
        parts.append({"title": ax.get_title(), "png": _png(single)})
        plt.close(single)
    return parts


def quantized_figures(image_bytes, max_side=512):
    """Session 07 choices: Original + 8, 7, 6, 5, 4, 3, 2, 1 bits.
    Same method as the session script: linspace -> digitize -> map back to bin value."""
    if image_bytes:
        bgr = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
        if bgr is None:
            raise ValueError("Could not read the uploaded image.")
        scale = max_side / max(bgr.shape[:2])
        if scale < 1:
            bgr = cv2.resize(bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    else:   # the session's own synthetic sample
        x = np.linspace(0, 255, 300, dtype=np.uint8)
        g = np.tile(x, (300, 1))
        bgr = cv2.merge([g, g.T, 255 - g])
        cv2.circle(bgr, (150, 150), 60, (255, 255, 255), -1)
    image = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)

    jobs = [("Original (8-bit / 256 levels)", None)] + [
        (f"{b}-bit Quantization ({2 ** b} levels)", b) for b in (8, 7, 6, 5, 4, 3, 2, 1)]
    parts = []
    for title, bits in jobs:
        if bits is None:
            out = image
        else:
            bins = np.linspace(0, image.max(), 2 ** bits)
            out = bins[np.digitize(image, bins) - 1]
        fig, ax = plt.subplots(figsize=(6, 6))
        ax.imshow(np.clip(out, 0, 255).astype(np.uint8))
        ax.set_title(title)
        ax.axis("off")
        parts.append({"title": title, "png": _png(fig)})
        plt.close(fig)
    return parts


def cmyk_merged_figure(image_bytes, number, max_side=512):
    """Session 06, 2nd choice: the four CMYK inks merged into ONE picture.
    Same formulas as the session script (K = 1 - max(R,G,B), C/M/Y adjusted for K)."""
    if image_bytes:
        bgr = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
        if bgr is None:
            raise ValueError("Could not read the uploaded image.")
        scale = max_side / max(bgr.shape[:2])
        if scale < 1:
            bgr = cv2.resize(bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    else:   # the session's own synthetic sample
        bgr = np.zeros((300, 300, 3), dtype=np.uint8)
        bgr[:150, :150] = [0, 0, 255]
        bgr[:150, 150:] = [0, 255, 0]
        bgr[150:, :150] = [255, 0, 0]
        bgr[150:, 150:] = [0, 255, 255]
        cv2.circle(bgr, (150, 150), 45, [255, 255, 255], -1)
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB) / 255.0
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    k = 1.0 - np.maximum(np.maximum(r, g), b)
    eps = 1e-10
    c = (1.0 - r - k) / (1.0 - k + eps)
    m = (1.0 - g - k) / (1.0 - k + eps)
    y = (1.0 - b - k) / (1.0 - k + eps)
    merged = 255.0 * (1.0 - np.dstack([c, m, y])) * (1.0 - k[..., None])   # C+M+Y+K in one image
    title = "CMYK merged (C + M + Y + K in one image)"
    fig, ax = plt.subplots(figsize=(6, 5))
    ax.imshow(np.clip(np.round(merged), 0, 255).astype(np.uint8))
    ax.set_title(title)
    ax.axis("off")
    part = {"title": f"{number}. {title}", "png": _png(fig)}
    plt.close(fig)
    return part


# ----------------------------------------------------------------------------
# BACKEND BRIDGE: runs a session script untouched and captures plots + prints
# ----------------------------------------------------------------------------
def _figure_title(fig, n):
    if fig._suptitle is not None and fig._suptitle.get_text():
        return f"{n}. {fig._suptitle.get_text()}"
    titles = [ax.get_title() for ax in fig.axes if ax.get_title()]
    return f"{n}. " + " | ".join(titles) if titles else f"{n}. Figure"


def run_session(script_name, expected_image_name, image_bytes=None, max_side=512, split=False):
    script_path = os.path.join(HERE, script_name)
    workdir = tempfile.mkdtemp()
    figures = []

    # 1) Put the uploaded image where the script expects it
    if image_bytes:
        img = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError("Could not read the uploaded image.")
        scale = max_side / max(img.shape[:2])
        if scale < 1:   # keeps Session 05's pixel-by-pixel loop fast
            img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        cv2.imwrite(os.path.join(workdir, expected_image_name), img)

    # 2) Replace plt.show so each figure is captured as a PNG
    def fake_show(*args, **kwargs):
        for num in plt.get_fignums():
            fig = plt.figure(num)
            if split and len(fig.axes) > 1:
                figures.extend(_split_subplots(fig))
            else:
                figures.append({"title": _figure_title(fig, len(figures) + 1),
                                "png": _png(fig)})
        plt.close("all")

    with RUN_LOCK:
        old_show, old_cwd, out = plt.show, os.getcwd(), io.StringIO()
        plt.show = fake_show
        os.chdir(workdir)
        try:
            with contextlib.redirect_stdout(out):                       # capture print()
                runpy.run_path(script_path, run_name="__main__")        # run it untouched
        except Exception:
            out.write("\n" + traceback.format_exc())
        finally:
            plt.show = old_show
            os.chdir(old_cwd)
            plt.close("all")
            shutil.rmtree(workdir, ignore_errors=True)
    return figures, out.getvalue()


# ----------------------------------------------------------------------------
# WEB LAYER
# ----------------------------------------------------------------------------
app = Flask(__name__, static_folder="static", static_url_path="/static")
app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024   # 15 MB upload limit


@app.post("/api/run/<key>")
def api_run(key):
    if key not in SESSIONS:
        return jsonify(error="Unknown session"), 404
    script, name, needs_image = SESSIONS[key]
    file = request.files.get("image")
    use_synth = request.form.get("synthetic") == "1"
    data = file.read() if file and file.filename else None
    if key == "s06" and use_synth:
        data = None                      # let the script build its own sample image
    if needs_image and not data:
        return jsonify(error="Please choose an image first."), 400
    try:
        figures, output = run_session(script, name, data, split=(key == "s07"))
    except Exception as e:
        return jsonify(error=str(e)), 400
    if key == "s06" and len(figures) >= 2:   # 2nd choice: CMYK merged in one picture
        try:
            figures[1] = cmyk_merged_figure(data, 2)
        except Exception as e:
            return jsonify(error=str(e)), 400
    if key == "s07":                     # choices: Original + 8..1 bits
        try:
            figures = quantized_figures(data)
        except Exception as e:
            return jsonify(error=str(e)), 400
    return jsonify(figures=figures, output=output, version=2)


@app.get("/")
def index():
    return send_from_directory(os.path.join(HERE, "static"), "index.html")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)
