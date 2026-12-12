# Multimedia Systems & Programming — Sessions Lab

An interactive web-based lab for **Multimedia Systems & Programming** (Faculty of Information Technology and Computer Science, Sinai University).  
It executes the course's Python image-processing session scripts **unmodified** directly in the browser using **Pyodide** (CPython in WebAssembly) and displays all generated Matplotlib figures alongside `stdout` console output in a responsive dark/light themed interface.

- **Live Demo:** https://sinai-multimedia-lab.web.app  
- **GitHub Repository:** https://github.com/ayaibrahemmohamed24-dev/MultiMedia_Lab  
- **Course Instructor:** Dr. Abdelmoniem Ali  
- **Practical Lab Instructor:** Eng. Muhammad Ali  

---

## Features

- **Unmodified Session Scripts:** Executes `session04` through `session07` directly via Python's `runpy`, intercepting `plt.show()` to capture every Matplotlib figure as a Base64 PNG alongside `stdout`.
- **100% In-Browser Python (`Pyodide v0.27.2`):** Loads `numpy`, `matplotlib`, and `opencv-python` in WebAssembly—no backend Python server required.
- **Flexible Image Input:** Upload an image via drag-and-drop, file picker, or keyboard (`Enter` / `Space`), load the built-in `static/sample.jpg` with one click, or run `s06`/`s07` using their synthetic sample.
- **Safe Image Handling:** Automatically resizes uploaded images to a maximum side of `512 px` (`cv2.INTER_AREA`) for fast in-browser processing.
- **Interactive Viewer & Theme Toggle:** Switch between generated figures, inspect printed `stdout` output in the terminal panel, and toggle Dark/Light mode (`localStorage`-persisted via `static/theme.js`).

---

## Covered Sessions

| Key | Script | Topic | Input Image | Firebase Route |
| :--- | :--- | :--- | :--- | :--- |
| `s04` | `session04_digital_images.py` | Digital Images | Required (`image_name.jpg`) | `/session04-digital-images` |
| `s05` | `session05_histogram.py` | Image Histograms | Required (`image_name.jpg`) | `/session05-histogram` |
| `s06` | `session06_color_models.py` | Color Models (CMY & CMYK) | Optional (`flowers.jpg` or synthetic) | `/session06-color-models` |
| `s07` | `session07_image_quantization.py` | Image Quantization | Optional (`flowers.jpg` or synthetic) | `/session07-image-quantization` |

### Session Details

1. **Session 04 — Digital Images (`session04_digital_images.py`)**  
   Reads the input image, prints array shapes and pixel values, converts BGR to RGB and grayscale, applies binary thresholding (`T=127` and `T=100`), resizes (`300×300` and `150×150`), and rotates (`90°` clockwise and `180°`).

2. **Session 05 — Image Histogram (`session05_histogram.py`)**  
   Computes and plots grayscale and color histograms using `plt.hist`, a manual pixel-counting loop with `np.zeros(256)`, `cv2.calcHist` (grayscale and BGR channels), and a masked square region, while printing 16-bin shape and pixel count verifications in `stdout`.

3. **Session 06 — Color Models: CMY & CMYK (`session06_color_models.py`)**  
   Converts RGB to CMY (`1 - RGB`) and 4-channel CMYK (using `K = 1 - max(R, G, B)` with a `1e-10` epsilon guard), displays Original vs. CMY, Original vs. 4-Channel CMYK, individual C/M/Y/K ink separations, and Reconstructed RGB from CMYK, alongside a single-pixel `rgb_to_cmyk()` benchmark table.

4. **Session 07 — Image Quantization (`session07_image_quantization.py`)**  
   Reduces intensity levels using `np.linspace` and `np.digitize`, prints 2-bit and 1-bit test results in `stdout`, and provides interactive views from 8-bit (`256` levels) down to 1-bit (`2` levels).

---

## Project Structure

```text
.
├── session04_digital_images.py                       # Session 04 script
├── session05_histogram.py                            # Session 05 script
├── session06_color_models.py                         # Session 06 script
├── session07_image_quantization.py                   # Session 07 script
├── static/
│   ├── index.html                                    # Main UI layout
│   ├── style.css                                     # Dark/light theme styles
│   ├── theme.js                                      # Theme persistence (localStorage)
│   ├── script.js                                     # UI logic & Pyodide session runner
│   └── sample.jpg                                    # Built-in sample image
├── screenshots/                                      # Captured UI & session output screenshots
├── Sinai University Multimedia Systems Lab Documentation.docx
├── Sinai University Multimedia Systems Lab Documentation.pdf
├── firebase.json                                     # Firebase Hosting static & rewrite config
├── .firebaserc                                       # Firebase project alias (sinai-multimedia-lab)
└── README.md
```

---

## Running Locally & Deployment

### 1. Run Locally (VS Code Live Server)

Open the project folder in VS Code and launch **Live Server** on port `5500` (`http://127.0.0.1:5500/static/index.html`).  
The frontend automatically activates **Pyodide** mode on port `5500` (and on `.web.app` / `.firebaseapp.com` domains) to run the Python scripts directly in your browser.

> **Note:** Do not open `static/index.html` directly via `file://`, as browsers block `fetch()` requests for `.py` scripts and `sample.jpg` over `file://`.

### 2. Deploy to Firebase Hosting

`firebase.json` is preconfigured to serve the static frontend, sample image, and `.py` session scripts with clean URL rewrites (`/`, `/multimedia-lab`, `/session04-digital-images`, `/session05-histogram`, `/session06-color-models`, `/session07-image-quantization`):

```powershell
npm install -g firebase-tools
firebase login
firebase deploy --only hosting
```

---

## Documentation

Full project documentation—including architecture, UI walkthrough, and complete screenshots of every session output in Dark and Light modes—is available in:
- [Sinai University Multimedia Systems Lab Documentation.pdf](./Sinai%20University%20Multimedia%20Systems%20Lab%20Documentation.pdf)
- [Sinai University Multimedia Systems Lab Documentation.docx](./Sinai%20University%20Multimedia%20Systems%20Lab%20Documentation.docx)

---

## Team Contributions

| Member | Student ID | Contributions |
| :--- | :--- | :--- |
| **Aya Ibrahem Mohammed** | `202401337` | Designed and built the frontend interface (HTML, CSS, dark/light theme); integrated the Pyodide interactive session runner and clean URL routing; configured the GitHub repository and Firebase Hosting deployment. |
| **Esraa Younis Wahid** | `202405502` | Verified and tested all four Python session scripts (Sessions 04–07) with real and synthetic images; validated image outputs, console logs, and edge cases; prepared and organized the project documentation. |
