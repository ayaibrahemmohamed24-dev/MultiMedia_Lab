const $ = s => document.querySelector(s);
let chosen = null, figures = [], selected = new Set();
let pickOne = false;                  // true -> separate buttons, one image at a time
const PICK_ONE = new Set(["s04", "s05", "s06", "s07"]);    // separate buttons, one choice at a time
let selectedBitRate = null;           // the ONE currently selected quantization option (index of its figure)

const drop = $("#drop"), fileInput = $("#file");
drop.onclick = () => fileInput.click();
fileInput.onchange = () => setFile(fileInput.files[0]);
drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); };
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); setFile(e.dataTransfer.files[0]); };

function setFile(f) {
  if (!f) return;
  chosen = f;
  const url = URL.createObjectURL(f);
  drop.innerHTML = `<img src="${url}" alt="preview"><div>${f.name}</div>`;
}

// Every session button in index.html (data-s="...") runs that session on the server
document.querySelectorAll("button[data-s]").forEach(btn => {
  btn.onclick = () => run(btn.dataset.s, btn.textContent);
});

async function run(key, label) {
  const fd = new FormData();
  if (chosen) fd.append("image", chosen);
  fd.append("synthetic", $("#synth").checked ? "1" : "0");

  document.querySelectorAll("button[data-s]").forEach(b => b.disabled = true);
  $("#status").innerHTML = `<span class="spinner"></span> Running ${label}...`;
  try {
    const res = await fetch("/api/run/" + key, { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Request failed");
    // the "CMYK Individual Ink Separations" (separate C, M, Y, K) choice is not wanted: never list it
    figures = data.figures.filter(f => !/separations/i.test(f.title));
    figures.forEach((f, i) => { f.title = f.title.replace(/^\d+\.\s*/, (i + 1) + ". "); });
    pickOne = PICK_ONE.has(key);
    $("#console").textContent = data.output || "(no printed output)";
    selectedBitRate = figures.length ? 0 : null;
    selected = new Set(figures.length ? [0] : []);     // start with the first item ticked
    buildResults();
    render();
    if (!data.version) {
      $("#status").textContent = "WARNING: the page is new but server.py is OLD. Replace server.py, press Ctrl+C in the terminal, then run: python server.py";
    } else if (figures.length) {
      $("#status").textContent = pickOne
        ? `${label}: click a button to see that result.`
        : `${label}: ${figures.length} item(s) - tick what you want to see.`;
    }
  } catch (err) {
    $("#status").textContent = "Error: " + err.message;
  } finally {
    document.querySelectorAll("button[data-s]").forEach(b => b.disabled = false);
  }
}

// ---------- Session 07: one separate button per result ----------
function selectBitRate(i) {
  selectedBitRate = i;            // the shared state: always exactly one option
  render();
}

function buildPicker(box) {
  figures.forEach((f, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "res-row pick";
    btn.textContent = f.title.replace(/^\d+\.\s*/, "").replace(/levels/i, "Levels");
    btn.dataset.i = i;
    btn.onclick = () => selectBitRate(i);   // radio behaviour: replaces the previous selection
    box.appendChild(btn);
  });
}

// ---------- results list (left) : tick one or more items, they appear in the viewer ----------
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

  // no "Select all" / "Clear": only one result can be shown at a time

  figures.forEach((f, i) => {
    const row = document.createElement("label");
    row.className = "res-row";
    row.innerHTML = '<input type="checkbox"><span></span>';
    row.querySelector("span").textContent = f.title;           // textContent: safe for any title
    const cb = row.querySelector("input");
    cb.dataset.i = i;
    cb.onchange = () => { selected = new Set(cb.checked ? [i] : []); render(); };   // one at a time
    box.appendChild(row);
  });
}

function render() {
  if (pickOne) {                                   // radio mode: derive everything from selectedBitRate
    selected = new Set(selectedBitRate === null ? [] : [selectedBitRate]);
    document.querySelectorAll("#results .res-row").forEach(row => {
      const on = +row.dataset.i === selectedBitRate;
      row.classList.toggle("on", on);
      row.setAttribute("aria-pressed", on);
      row.style.boxShadow = on ? "0 0 14px rgba(var(--accent-rgb),.45)" : "";
      row.style.fontWeight = on ? "700" : "";
    });
  }
  if (selected.size > 1) selected = new Set([[...selected].pop()]);   // safety: never more than one
  // keep the checkboxes in sync with the selection
  document.querySelectorAll("#results .res-row").forEach(row => {
    const cb = row.querySelector("input");
    const on = selected.has(+(cb || row).dataset.i);
    if (cb) cb.checked = on;
    row.classList.toggle("on", on);
    if (cb) {   // one choice ticked -> all the other choices are locked until it is un-ticked
      const locked = selected.size > 0 && !on;
      cb.disabled = locked;
      row.style.opacity = locked ? ".4" : "";
      row.style.cursor = locked ? "not-allowed" : "";
    }
  });

  const stage = $("#stage");
  const idx = [...selected].sort((a, b) => a - b);
  stage.innerHTML = "";
  stage.classList.toggle("multi", idx.length > 1);          // 2+ items -> grid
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

// version tag (bottom of the page) so we can see which copy of this file the browser runs
const _foot = document.querySelector(".foot"); if (_foot) _foot.textContent += "  |  script v6 (one choice only)";
