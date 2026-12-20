/* GateCraft (Lite) — Digital Logic Simulator
 * Pure Vanilla JS with SVG workspace and double-buffered tick simulation.
 *
 * Sections:
 *  1. Constants & circuit state
 *  2. Gate definitions & ID generation
 *  3. Circuit data operations (incl. Undo/Redo snapshots)
 *  4. Workspace rendering (SVG)
 *  5. Pointer interactions & wiring
 *  6. Logic evaluation & double-buffered tick simulation
 *  7. Simulation controls & timing diagram
 *  8. JSON persistence & localStorage
 *  9. Presets (Half Adder & SR-Latch)
 * 10. Initialization & event listeners
 */

// ---------------------------------------------------------------------------
// 1. Constants & circuit state
// ---------------------------------------------------------------------------

const BOARD_WIDTH = 1000;
const BOARD_HEIGHT = 600;
const GRID_SIZE = 20;
const SVG_NS = "http://www.w3.org/2000/svg";
const STORAGE_KEY = "gatecraft-circuit-v1";
const SCHEMA_VERSION = 1;
const MAX_HISTORY = 30;
const MAX_TIMING_TICKS = 48;
const MAX_IMPORT_GATES = 250;
const MAX_IMPORT_WIRES = 1000;
const VALID_CLOCK_PERIODS = [2, 4, 6, 8];

const circuit = {
  gates: new Map(),
  wires: new Map(),
  nextGateId: 1,
  nextWireId: 1
};

const uiState = {
  selectedGateId: null,
  selectedWireId: null,
  wiringFrom: null, // { gateId, pin }
  drag: null,       // { gateId, pointerId, startX, startY, offsetX, offsetY, moved, beforeSnapshot }
  simTick: 0,
  isRunning: false,
  tickHz: 4,
  timerId: null
};

const history = {
  undoStack: [],
  redoStack: []
};

// Bounded timing diagram history: Map<gateId, number[]>
const timingHistory = new Map();

const dom = {
  board: document.getElementById("board"),
  boardBg: document.getElementById("board-bg"),
  wiresLayer: document.getElementById("wires-layer"),
  previewLayer: document.getElementById("preview-layer"),
  gatesLayer: document.getElementById("gates-layer"),
  btnNew: document.getElementById("btn-new"),
  btnUndo: document.getElementById("btn-undo"),
  btnRedo: document.getElementById("btn-redo"),
  btnSave: document.getElementById("btn-save"),
  btnLoad: document.getElementById("btn-load"),
  btnExport: document.getElementById("btn-export"),
  btnImport: document.getElementById("btn-import"),
  importFile: document.getElementById("import-file"),
  btnPresetHalfAdder: document.getElementById("btn-preset-half-adder"),
  btnPresetSrLatch: document.getElementById("btn-preset-sr-latch"),
  btnDeleteSelected: document.getElementById("btn-delete-selected"),
  inspectorInfo: document.getElementById("inspector-info"),
  clockPeriodRow: document.getElementById("clock-period-row"),
  clockPeriodSelect: document.getElementById("clock-period-select"),
  btnPlay: document.getElementById("btn-play"),
  btnPause: document.getElementById("btn-pause"),
  btnStep: document.getElementById("btn-step"),
  tickSpeed: document.getElementById("tick-speed"),
  tickSpeedLabel: document.getElementById("tick-speed-label"),
  tickCounter: document.getElementById("tick-counter"),
  simStatus: document.getElementById("sim-status"),
  statusMsg: document.getElementById("status-msg"),
  timingCanvas: document.getElementById("timing-canvas"),
  timingLegend: document.getElementById("timing-legend")
};

// ---------------------------------------------------------------------------
// 2. Gate definitions & ID generation
// ---------------------------------------------------------------------------

const GATE_DEFS = {
  AND:    { label: "AND",   symbol: "&",   width: 92, height: 56, inputPins: ["in1", "in2"], hasOutput: true },
  OR:     { label: "OR",    symbol: "≥1",  width: 92, height: 56, inputPins: ["in1", "in2"], hasOutput: true },
  NOT:    { label: "NOT",   symbol: "!",   width: 84, height: 48, inputPins: ["in1"],        hasOutput: true },
  XOR:    { label: "XOR",   symbol: "=1",  width: 92, height: 56, inputPins: ["in1", "in2"], hasOutput: true },
  TOGGLE: { label: "IN",    symbol: "0/1", width: 80, height: 48, inputPins: [],             hasOutput: true },
  CLOCK:  { label: "CLK",   symbol: "CLK", width: 86, height: 48, inputPins: [],             hasOutput: true },
  LED:    { label: "LED",   symbol: "LED", width: 76, height: 48, inputPins: ["in1"],        hasOutput: false }
};

const VALID_GATE_TYPES = Object.keys(GATE_DEFS);

function snap(value) {
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}

function clampPosition(type, x, y) {
  const def = GATE_DEFS[type];
  const maxX = BOARD_WIDTH - def.width;
  const maxY = BOARD_HEIGHT - def.height;
  return {
    x: Math.min(maxX, Math.max(0, snap(x))),
    y: Math.min(maxY, Math.max(0, snap(y)))
  };
}

function extractNumericSuffix(id) {
  if (typeof id !== "string") return 0;
  const match = id.match(/(\d+)$/);
  return match ? Number.parseInt(match[1], 10) : 0;
}

function recalculateNextIds() {
  let maxGate = 0;
  for (const id of circuit.gates.keys()) {
    const num = extractNumericSuffix(id);
    if (num > maxGate) maxGate = num;
  }
  circuit.nextGateId = maxGate + 1;

  let maxWire = 0;
  for (const id of circuit.wires.keys()) {
    const num = extractNumericSuffix(id);
    if (num > maxWire) maxWire = num;
  }
  circuit.nextWireId = maxWire + 1;
}

function generateGateId() {
  let id = `g_${circuit.nextGateId++}`;
  while (circuit.gates.has(id)) {
    id = `g_${circuit.nextGateId++}`;
  }
  return id;
}

function generateWireId() {
  let id = `w_${circuit.nextWireId++}`;
  while (circuit.wires.has(id)) {
    id = `w_${circuit.nextWireId++}`;
  }
  return id;
}

function getPinOffset(gate, pinName) {
  const def = GATE_DEFS[gate.type];
  if (pinName === "out") {
    return { x: gate.x + def.width, y: gate.y + def.height / 2 };
  }
  const idx = def.inputPins.indexOf(pinName);
  if (idx === -1) return { x: gate.x, y: gate.y + def.height / 2 };
  if (def.inputPins.length === 1) {
    return { x: gate.x, y: gate.y + def.height / 2 };
  }
  const ySpacing = def.height / (def.inputPins.length + 1);
  return { x: gate.x, y: gate.y + ySpacing * (idx + 1) };
}

function setStatus(message, tone = "normal") {
  dom.statusMsg.textContent = message;
  dom.statusMsg.classList.remove("is-error", "is-ok");
  if (tone === "error") dom.statusMsg.classList.add("is-error");
  if (tone === "ok") dom.statusMsg.classList.add("is-ok");
}

// ---------------------------------------------------------------------------
// 3. Circuit data operations & Undo/Redo snapshots
// ---------------------------------------------------------------------------

function serializeCircuit() {
  const gates = [];
  for (const gate of circuit.gates.values()) {
    const entry = {
      id: gate.id,
      type: gate.type,
      x: gate.x,
      y: gate.y,
      output: gate.output ? 1 : 0,
      inputs: { ...gate.inputs }
    };
    if (gate.label) entry.label = gate.label;
    if (gate.type === "CLOCK") entry.period = gate.period || 4;
    gates.push(entry);
  }

  const wires = [];
  for (const wire of circuit.wires.values()) {
    wires.push({
      id: wire.id,
      from: wire.from,
      fromPin: "out",
      to: wire.to,
      toPin: wire.toPin,
      value: wire.value ? 1 : 0
    });
  }

  return {
    version: SCHEMA_VERSION,
    gates,
    wires
  };
}

function applyCircuitData(data) {
  circuit.gates.clear();
  circuit.wires.clear();

  for (const g of data.gates) {
    const def = GATE_DEFS[g.type];
    const inputs = {};
    for (const pin of def.inputPins) {
      inputs[pin] = g.inputs && g.inputs[pin] ? 1 : 0;
    }
    const clamped = clampPosition(g.type, g.x, g.y);
    const gate = {
      id: g.id,
      type: g.type,
      x: clamped.x,
      y: clamped.y,
      output: def.hasOutput ? (g.output ? 1 : 0) : 0,
      inputs
    };
    if (typeof g.label === "string" && g.label.trim()) {
      gate.label = g.label.trim().slice(0, 12);
    }
    if (g.type === "CLOCK") {
      const p = Number(g.period);
      gate.period = [2, 4, 6, 8].includes(p) ? p : 4;
    }
    circuit.gates.set(gate.id, gate);
  }

  for (const w of data.wires) {
    circuit.wires.set(w.id, {
      id: w.id,
      from: w.from,
      fromPin: "out",
      to: w.to,
      toPin: w.toPin,
      value: w.value ? 1 : 0
    });
  }

  recalculateNextIds();
  uiState.wiringFrom = null;
  if (uiState.selectedGateId && !circuit.gates.has(uiState.selectedGateId)) {
    uiState.selectedGateId = null;
  }
  if (uiState.selectedWireId && !circuit.wires.has(uiState.selectedWireId)) {
    uiState.selectedWireId = null;
  }
  timingHistory.clear();
  clearPreviewWire();
}

function captureSnapshot() {
  return JSON.stringify(serializeCircuit());
}

function pushUndoSnapshot(snapshotJson) {
  if (typeof snapshotJson !== "string") return;
  if (history.undoStack.length > 0 && history.undoStack[history.undoStack.length - 1] === snapshotJson) {
    return;
  }
  history.undoStack.push(snapshotJson);
  if (history.undoStack.length > MAX_HISTORY) {
    history.undoStack.shift();
  }
  history.redoStack = [];
  updateUndoRedoButtons();
}

function recordEdit(mutateFn) {
  const before = captureSnapshot();
  const result = mutateFn();
  if (result !== false) {
    pushUndoSnapshot(before);
    saveToLocalStorage(true);
  }
  return result;
}

function updateUndoRedoButtons() {
  dom.btnUndo.disabled = history.undoStack.length === 0;
  dom.btnRedo.disabled = history.redoStack.length === 0;
}

function performUndo() {
  if (history.undoStack.length === 0) return;
  const current = captureSnapshot();
  const prev = history.undoStack.pop();
  history.redoStack.push(current);
  applyCircuitData(JSON.parse(prev));
  renderCircuit();
  updateInspector();
  updateUndoRedoButtons();
  saveToLocalStorage(true);
  setStatus("Undid last circuit edit.");
}

function performRedo() {
  if (history.redoStack.length === 0) return;
  const current = captureSnapshot();
  const next = history.redoStack.pop();
  history.undoStack.push(current);
  applyCircuitData(JSON.parse(next));
  renderCircuit();
  updateInspector();
  updateUndoRedoButtons();
  saveToLocalStorage(true);
  setStatus("Redid circuit edit.");
}

function addGate(type, x, y, options = {}) {
  const def = GATE_DEFS[type];
  if (!def) return null;

  const gateId = generateGateId();
  const pos = clampPosition(type, x, y);
  const inputs = {};
  for (const pin of def.inputPins) {
    inputs[pin] = 0;
  }

  const gate = {
    id: gateId,
    type,
    x: pos.x,
    y: pos.y,
    output: 0,
    inputs
  };
  if (options.label) gate.label = options.label;
  if (type === "CLOCK") gate.period = options.period || 4;

  circuit.gates.set(gateId, gate);
  return gate;
}

function addGateFromPalette(type) {
  const count = circuit.gates.size;
  const baseX = 120 + ((count * 40) % 620);
  const baseY = 100 + ((Math.floor(count / 4) * 80) % 380);
  let created = null;

  recordEdit(() => {
    created = addGate(type, baseX, baseY);
    if (!created) return false;
    uiState.selectedGateId = created.id;
    uiState.selectedWireId = null;
    uiState.wiringFrom = null;
    clearPreviewWire();
  });

  if (created) {
    renderCircuit();
    updateInspector();
    setStatus(`Added ${created.type} (${created.id}).`);
  }
}

function canConnectWire(fromGateId, fromPin, toGateId, toPin) {
  if (fromPin !== "out") {
    return { ok: false, reason: "Wire must start from an output pin." };
  }
  const fromGate = circuit.gates.get(fromGateId);
  const toGate = circuit.gates.get(toGateId);
  if (!fromGate || !toGate) {
    return { ok: false, reason: "Target or source gate does not exist." };
  }
  if (!GATE_DEFS[fromGate.type].hasOutput) {
    return { ok: false, reason: `${fromGate.type} has no output pin.` };
  }
  if (!GATE_DEFS[toGate.type].inputPins.includes(toPin)) {
    return { ok: false, reason: "Wire must end at a valid input pin." };
  }

  for (const wire of circuit.wires.values()) {
    if (wire.from === fromGateId && wire.to === toGateId && wire.toPin === toPin) {
      return { ok: false, reason: "That exact connection already exists." };
    }
    if (wire.to === toGateId && wire.toPin === toPin) {
      return { ok: false, reason: "Each input pin accepts only one incoming wire." };
    }
  }

  return { ok: true };
}

function addWire(fromGateId, toGateId, toPin) {
  const check = canConnectWire(fromGateId, "out", toGateId, toPin);
  if (!check.ok) {
    setStatus(check.reason, "error");
    return null;
  }

  let created = null;
  recordEdit(() => {
    const source = circuit.gates.get(fromGateId);
    const target = circuit.gates.get(toGateId);
    const val = source.output ? 1 : 0;
    created = {
      id: generateWireId(),
      from: fromGateId,
      fromPin: "out",
      to: toGateId,
      toPin,
      value: val
    };
    circuit.wires.set(created.id, created);
    if (target) {
      target.inputs[toPin] = val;
    }
    uiState.selectedWireId = created.id;
    uiState.selectedGateId = null;
  });

  if (created) {
    renderCircuit();
    updateInspector();
    setStatus(`Connected ${fromGateId}.out → ${toGateId}.${toPin}.`, "ok");
  }
  return created;
}

function deleteWire(wireId) {
  if (!circuit.wires.has(wireId)) return;
  recordEdit(() => {
    const wire = circuit.wires.get(wireId);
    if (wire) {
      const target = circuit.gates.get(wire.to);
      if (target && wire.toPin in target.inputs) {
        target.inputs[wire.toPin] = 0;
      }
    }
    circuit.wires.delete(wireId);
    if (uiState.selectedWireId === wireId) {
      uiState.selectedWireId = null;
    }
  });
  renderCircuit();
  updateInspector();
  setStatus(`Deleted wire ${wireId}.`);
}

function deleteGate(gateId) {
  if (!circuit.gates.has(gateId)) return;

  let removedWires = 0;
  recordEdit(() => {
    circuit.gates.delete(gateId);
    for (const [wireId, wire] of circuit.wires) {
      if (wire.from === gateId || wire.to === gateId) {
        if (wire.from === gateId) {
          const target = circuit.gates.get(wire.to);
          if (target && wire.toPin in target.inputs) {
            target.inputs[wire.toPin] = 0;
          }
        }
        circuit.wires.delete(wireId);
        removedWires += 1;
        if (uiState.selectedWireId === wireId) {
          uiState.selectedWireId = null;
        }
      }
    }
    if (uiState.selectedGateId === gateId) {
      uiState.selectedGateId = null;
    }
    if (uiState.wiringFrom && uiState.wiringFrom.gateId === gateId) {
      uiState.wiringFrom = null;
      clearPreviewWire();
    }
    timingHistory.delete(gateId);
  });

  renderCircuit();
  updateInspector();
  drawTimingDiagram();
  setStatus(`Deleted gate ${gateId} and ${removedWires} attached wire(s).`);
}

function deleteSelected() {
  if (uiState.selectedGateId) {
    deleteGate(uiState.selectedGateId);
  } else if (uiState.selectedWireId) {
    deleteWire(uiState.selectedWireId);
  }
}

function toggleInputGate(gateId) {
  const gate = circuit.gates.get(gateId);
  if (!gate || gate.type !== "TOGGLE") return;

  recordEdit(() => {
    gate.output = gate.output ? 0 : 1;
    // Immediately update outgoing wire preview visually only on next tick or show toggle state now
  });
  renderCircuit();
  updateInspector();
  setStatus(`Toggled ${gate.label || gate.id} → ${gate.output}.`);
}

// ---------------------------------------------------------------------------
// 4. Workspace rendering (SVG)
// ---------------------------------------------------------------------------

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, String(val));
  }
  return el;
}

function buildWirePathD(x1, y1, x2, y2) {
  // Clean orthogonal right-angle routing
  const dx = Math.abs(x2 - x1);
  if (x2 >= x1 + 20) {
    const midX = x1 + Math.max(20, dx / 2);
    return `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
  }
  // Feedback / backward wire routes cleanly around below or above
  const offset = 24;
  const routeY = Math.abs(y2 - y1) < 30 ? y1 + 48 : (y1 + y2) / 2;
  return `M ${x1} ${y1} L ${x1 + offset} ${y1} L ${x1 + offset} ${routeY} L ${x2 - offset} ${routeY} L ${x2 - offset} ${y2} L ${x2} ${y2}`;
}

function clearPreviewWire() {
  dom.previewLayer.textContent = "";
}

function updatePreviewWire(pointerX, pointerY) {
  clearPreviewWire();
  if (!uiState.wiringFrom) return;
  const sourceGate = circuit.gates.get(uiState.wiringFrom.gateId);
  if (!sourceGate) {
    uiState.wiringFrom = null;
    return;
  }
  const start = getPinOffset(sourceGate, "out");
  const d = buildWirePathD(start.x, start.y, pointerX, pointerY);
  dom.previewLayer.appendChild(svgEl("path", { class: "wire-preview", d }));
}

function updateConnectedWirePaths(gateId) {
  for (const wire of circuit.wires.values()) {
    if (wire.from !== gateId && wire.to !== gateId) continue;
    const fromGate = circuit.gates.get(wire.from);
    const toGate = circuit.gates.get(wire.to);
    if (!fromGate || !toGate) continue;

    const p1 = getPinOffset(fromGate, "out");
    const p2 = getPinOffset(toGate, wire.toPin);
    const d = buildWirePathD(p1.x, p1.y, p2.x, p2.y);

    const group = dom.wiresLayer.querySelector(`[data-wire-id="${wire.id}"]`);
    if (group) {
      const hit = group.querySelector(".wire-hit");
      const line = group.querySelector(".wire-line");
      if (hit) hit.setAttribute("d", d);
      if (line) line.setAttribute("d", d);
    }
  }
}

function renderWires() {
  dom.wiresLayer.textContent = "";
  const frag = document.createDocumentFragment();

  for (const wire of circuit.wires.values()) {
    const fromGate = circuit.gates.get(wire.from);
    const toGate = circuit.gates.get(wire.to);
    if (!fromGate || !toGate) continue;

    const p1 = getPinOffset(fromGate, "out");
    const p2 = getPinOffset(toGate, wire.toPin);
    const d = buildWirePathD(p1.x, p1.y, p2.x, p2.y);

    const g = svgEl("g", { class: "wire-group", "data-wire-id": wire.id });
    const hit = svgEl("path", { class: "wire-hit", d, "data-wire-id": wire.id });
    const lineClasses = ["wire-line"];
    if (wire.value === 1) lineClasses.push("is-high");
    if (uiState.selectedWireId === wire.id) lineClasses.push("is-selected");
    const line = svgEl("path", { class: lineClasses.join(" "), d });

    g.append(hit, line);
    frag.appendChild(g);
  }

  dom.wiresLayer.appendChild(frag);
}

function renderGates() {
  dom.gatesLayer.textContent = "";
  const frag = document.createDocumentFragment();

  for (const gate of circuit.gates.values()) {
    const def = GATE_DEFS[gate.type];
    const isHigh =
      gate.type === "LED" ? gate.inputs.in1 === 1 : gate.output === 1;

    const classes = ["gate-group", `type-${gate.type}`];
    if (isHigh) classes.push("is-high");
    if (uiState.selectedGateId === gate.id) classes.push("is-selected");

    const g = svgEl("g", {
      class: classes.join(" "),
      "data-gate-id": gate.id,
      transform: `translate(${gate.x}, ${gate.y})`
    });

    const body = svgEl("rect", {
      class: "gate-body",
      x: 0,
      y: 0,
      width: def.width,
      height: def.height
    });
    g.appendChild(body);

    const titleText = gate.label || def.label;
    if (gate.type === "LED") {
      const bulb = svgEl("circle", {
        class: "led-bulb",
        cx: def.width / 2,
        cy: 17,
        r: 9
      });
      const label = svgEl("text", {
        class: "gate-sub",
        x: def.width / 2,
        y: 33
      });
      label.textContent = titleText;
      const state = svgEl("text", {
        class: "gate-state-text",
        x: def.width / 2,
        y: 42
      });
      state.textContent = isHigh ? "1" : "0";
      g.append(bulb, label, state);
    } else if (gate.type === "TOGGLE") {
      const label = svgEl("text", {
        class: "gate-sub",
        x: def.width / 2,
        y: 14
      });
      label.textContent = titleText;
      const state = svgEl("text", {
        class: "gate-state-text",
        x: def.width / 2,
        y: 31
      });
      state.textContent = isHigh ? "1 · HIGH" : "0 · LOW";
      g.append(label, state);
    } else if (gate.type === "CLOCK") {
      const label = svgEl("text", {
        class: "gate-label",
        x: def.width / 2,
        y: 16
      });
      label.textContent = titleText;
      const sub = svgEl("text", {
        class: "gate-sub",
        x: def.width / 2,
        y: 30
      });
      sub.textContent = `P=${gate.period || 4} · ${isHigh ? "1" : "0"}`;
      g.append(label, sub);
    } else {
      const label = svgEl("text", {
        class: "gate-label",
        x: def.width / 2,
        y: def.height / 2 - 7
      });
      label.textContent = titleText;
      const state = svgEl("text", {
        class: "gate-state-text",
        x: def.width / 2,
        y: def.height / 2 + 10
      });
      state.textContent = `${def.symbol} · ${isHigh ? "1" : "0"}`;
      g.append(label, state);
    }

    // Input pins
    for (const pinName of def.inputPins) {
      const offset = getPinOffset({ ...gate, x: 0, y: 0 }, pinName);
      const val = gate.inputs[pinName] ? 1 : 0;
      const hit = svgEl("circle", {
        class: "pin-hit",
        cx: offset.x,
        cy: offset.y,
        r: 11,
        "data-pin-role": "input",
        "data-gate-id": gate.id,
        "data-pin-name": pinName
      });
      const pin = svgEl("circle", {
        class: val === 1 ? "pin-circle is-high" : "pin-circle",
        cx: offset.x,
        cy: offset.y,
        r: 5
      });
      g.append(pin, hit);
    }

    // Output pin
    if (def.hasOutput) {
      const offset = getPinOffset({ ...gate, x: 0, y: 0 }, "out");
      const val = gate.output ? 1 : 0;
      const pinClasses = ["pin-circle"];
      if (val === 1) pinClasses.push("is-high");
      if (uiState.wiringFrom && uiState.wiringFrom.gateId === gate.id) {
        pinClasses.push("is-source-active");
      }
      const hit = svgEl("circle", {
        class: "pin-hit",
        cx: offset.x,
        cy: offset.y,
        r: 11,
        "data-pin-role": "output",
        "data-gate-id": gate.id,
        "data-pin-name": "out"
      });
      const pin = svgEl("circle", {
        class: pinClasses.join(" "),
        cx: offset.x,
        cy: offset.y,
        r: 5
      });
      g.append(pin, hit);
    }

    frag.appendChild(g);
  }

  dom.gatesLayer.appendChild(frag);
}

function renderCircuit() {
  renderWires();
  renderGates();
}

function updateInspector() {
  if (uiState.selectedGateId && circuit.gates.has(uiState.selectedGateId)) {
    const g = circuit.gates.get(uiState.selectedGateId);
    const val = g.type === "LED" ? g.inputs.in1 : g.output;
    dom.inspectorInfo.textContent = `${g.type} (${g.id}) · (${g.x}, ${g.y}) · State: ${val}`;
    dom.btnDeleteSelected.disabled = false;

    if (g.type === "CLOCK") {
      dom.clockPeriodRow.hidden = false;
      dom.clockPeriodSelect.value = String(g.period || 4);
    } else {
      dom.clockPeriodRow.hidden = true;
    }
    return;
  }

  if (uiState.selectedWireId && circuit.wires.has(uiState.selectedWireId)) {
    const w = circuit.wires.get(uiState.selectedWireId);
    dom.inspectorInfo.textContent = `Wire ${w.id}: ${w.from}.out → ${w.to}.${w.toPin} (${w.value})`;
    dom.btnDeleteSelected.disabled = false;
    dom.clockPeriodRow.hidden = true;
    return;
  }

  dom.inspectorInfo.textContent = "Nothing selected.";
  dom.btnDeleteSelected.disabled = true;
  dom.clockPeriodRow.hidden = true;
}

// ---------------------------------------------------------------------------
// 5. Pointer interactions & wiring
// ---------------------------------------------------------------------------

function clientToSvgPoint(clientX, clientY) {
  const ctm = dom.board.getScreenCTM && dom.board.getScreenCTM();
  if (ctm && typeof DOMPoint === "function") {
    const local = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: local.x, y: local.y };
  }
  const rect = dom.board.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * BOARD_WIDTH,
    y: ((clientY - rect.top) / rect.height) * BOARD_HEIGHT
  };
}

function cancelWiring(message) {
  if (!uiState.wiringFrom) return;
  uiState.wiringFrom = null;
  clearPreviewWire();
  renderGates();
  if (message) setStatus(message);
}

function handleBoardPointerDown(event) {
  const target = event.target;

  // 1. Pin click (start or finish wiring — never initiates dragging)
  if (target.dataset && target.dataset.pinRole) {
    event.stopPropagation();
    const role = target.dataset.pinRole;
    const gateId = target.dataset.gateId;
    const pinName = target.dataset.pinName;

    if (role === "output") {
      uiState.wiringFrom = { gateId, pin: "out" };
      uiState.selectedGateId = gateId;
      uiState.selectedWireId = null;
      const pt = clientToSvgPoint(event.clientX, event.clientY);
      updatePreviewWire(pt.x, pt.y);
      renderGates();
      updateInspector();
      setStatus(`Wiring from ${gateId}.out — click an input pin (Esc to cancel).`);
      return;
    }

    if (role === "input") {
      if (!uiState.wiringFrom) {
        setStatus("Start wiring from an output pin (right side of a gate).", "error");
        return;
      }
      const fromId = uiState.wiringFrom.gateId;
      uiState.wiringFrom = null;
      clearPreviewWire();
      addWire(fromId, gateId, pinName);
      return;
    }
  }

  // 2. Wire click (select for deletion)
  if (target.dataset && target.dataset.wireId) {
    event.stopPropagation();
    cancelWiring();
    uiState.selectedWireId = target.dataset.wireId;
    uiState.selectedGateId = null;
    renderCircuit();
    updateInspector();
    setStatus(`Selected wire ${uiState.selectedWireId}. Press Delete to remove.`);
    return;
  }

  // 3. Gate body click / drag start
  const gateGroup = target.closest ? target.closest(".gate-group") : null;
  if (gateGroup && gateGroup.dataset.gateId) {
    const gateId = gateGroup.dataset.gateId;
    const gate = circuit.gates.get(gateId);
    if (!gate) return;

    if (uiState.wiringFrom) {
      cancelWiring("Wiring cancelled.");
    }

    uiState.selectedGateId = gateId;
    uiState.selectedWireId = null;
    renderCircuit();
    updateInspector();

    const pt = clientToSvgPoint(event.clientX, event.clientY);
    uiState.drag = {
      gateId,
      pointerId: event.pointerId,
      startX: gate.x,
      startY: gate.y,
      offsetX: pt.x - gate.x,
      offsetY: pt.y - gate.y,
      moved: false,
      beforeSnapshot: captureSnapshot()
    };

    try {
      dom.board.setPointerCapture(event.pointerId);
    } catch (_) {
      // Ignore if pointer capture is unavailable in synthetic tests
    }
    return;
  }

  // 4. Empty background click
  cancelWiring("Wiring cancelled.");
  uiState.selectedGateId = null;
  uiState.selectedWireId = null;
  renderCircuit();
  updateInspector();
}

function handleBoardPointerMove(event) {
  const pt = clientToSvgPoint(event.clientX, event.clientY);

  if (uiState.wiringFrom) {
    updatePreviewWire(pt.x, pt.y);
  }

  if (!uiState.drag || uiState.drag.pointerId !== event.pointerId) return;
  const gate = circuit.gates.get(uiState.drag.gateId);
  if (!gate) {
    uiState.drag = null;
    return;
  }

  const nextPos = clampPosition(gate.type, pt.x - uiState.drag.offsetX, pt.y - uiState.drag.offsetY);
  if (nextPos.x !== gate.x || nextPos.y !== gate.y) {
    gate.x = nextPos.x;
    gate.y = nextPos.y;
    uiState.drag.moved = true;

    const group = dom.gatesLayer.querySelector(`[data-gate-id="${gate.id}"]`);
    if (group) {
      group.setAttribute("transform", `translate(${gate.x}, ${gate.y})`);
    }
    updateConnectedWirePaths(gate.id);
  }
}

function handleBoardPointerUp(event) {
  if (!uiState.drag || uiState.drag.pointerId !== event.pointerId) return;

  const drag = uiState.drag;
  uiState.drag = null;

  try {
    dom.board.releasePointerCapture(event.pointerId);
  } catch (_) {
    // Ignore
  }

  const gate = circuit.gates.get(drag.gateId);
  if (!gate) return;

  if (drag.moved) {
    pushUndoSnapshot(drag.beforeSnapshot);
    saveToLocalStorage(true);
    updateInspector();
    setStatus(`Moved ${gate.id} to (${gate.x}, ${gate.y}).`);
  } else if (gate.type === "TOGGLE") {
    toggleInputGate(gate.id);
  }
}

// ---------------------------------------------------------------------------
// 6. Logic evaluation & double-buffered tick simulation
// ---------------------------------------------------------------------------

function evaluateGate(type, inputs) {
  const a = inputs[0] ? 1 : 0;
  const b = inputs[1] ? 1 : 0;

  switch (type) {
    case "AND":
      return a & b;
    case "OR":
      return a | b;
    case "NOT":
      return a ? 0 : 1;
    case "XOR":
      return a ^ b;
    default:
      return 0;
  }
}

/**
 * Discrete, feedback-safe, double-buffered simulation tick.
 * Never uses recursive getOutput() calls — feedback loops (like an SR-Latch)
 * settle across successive ticks without ever overflowing the call stack.
 */
function stepSimulation() {
  const nextTick = uiState.simTick + 1;

  // PHASE 1 — Snapshot previous tick's wire values
  const prevWireValues = new Map();
  for (const [wireId, wire] of circuit.wires) {
    prevWireValues.set(wireId, wire.value ? 1 : 0);
  }

  // Helper to find the previous-tick value driving a specific input pin
  const prevInputByPin = new Map(); // `${gateId}:${pinName}` -> 0|1
  for (const wire of circuit.wires.values()) {
    prevInputByPin.set(`${wire.to}:${wire.toPin}`, prevWireValues.get(wire.id) ?? 0);
  }

  // PHASE 2 — Evaluate EVERY gate using ONLY previous-tick wire values
  const nextGateOutputs = new Map();

  for (const gate of circuit.gates.values()) {
    const def = GATE_DEFS[gate.type];
    const inputValues = [];

    for (const pin of def.inputPins) {
      const val = prevInputByPin.get(`${gate.id}:${pin}`) ?? 0;
      inputValues.push(val);
    }

    if (gate.type === "TOGGLE") {
      // Manual input holds its user-selected state
      nextGateOutputs.set(gate.id, gate.output ? 1 : 0);
    } else if (gate.type === "CLOCK") {
      // Clock derives strictly from the simulation tick (pauses cleanly when paused)
      const period = gate.period || 4;
      const half = Math.max(1, Math.floor(period / 2));
      const clockVal = (nextTick % period) >= half ? 1 : 0;
      nextGateOutputs.set(gate.id, clockVal);
    } else if (gate.type === "LED") {
      nextGateOutputs.set(gate.id, 0);
    } else {
      nextGateOutputs.set(gate.id, evaluateGate(gate.type, inputValues));
    }
  }

  // PHASE 3 — Compute next wire values from the newly calculated source outputs
  const nextWireValues = new Map();
  const nextInputByPin = new Map();
  for (const [wireId, wire] of circuit.wires) {
    const nextVal = nextGateOutputs.get(wire.from) ?? 0;
    nextWireValues.set(wireId, nextVal);
    nextInputByPin.set(`${wire.to}:${wire.toPin}`, nextVal);
  }

  // PHASE 4 — Commit atomically after ALL evaluations are complete.
  // Displayed input pins and LEDs reflect the newly committed wire values so
  // pins/LEDs never lag one tick behind their connected wires.
  for (const gate of circuit.gates.values()) {
    const def = GATE_DEFS[gate.type];
    const committedInputs = {};
    for (const pin of def.inputPins) {
      committedInputs[pin] = nextInputByPin.get(`${gate.id}:${pin}`) ?? 0;
    }
    gate.inputs = committedInputs;
    if (def.hasOutput) {
      gate.output = nextGateOutputs.get(gate.id) ?? 0;
    }
  }
  for (const [wireId, wire] of circuit.wires) {
    wire.value = nextWireValues.get(wireId) ?? 0;
  }

  uiState.simTick = nextTick;
  dom.tickCounter.textContent = String(uiState.simTick);

  recordTimingSample();
  renderCircuit();
  updateInspector();
  drawTimingDiagram();
}

// ---------------------------------------------------------------------------
// 7. Simulation controls & live Canvas timing diagram
// ---------------------------------------------------------------------------

function startSimulation() {
  if (uiState.isRunning) return;
  uiState.isRunning = true;
  scheduleSimInterval();
  updateSimControlsUi();
  setStatus(`Simulation running at ${uiState.tickHz} Hz.`);
}

function pauseSimulation() {
  uiState.isRunning = false;
  if (uiState.timerId !== null) {
    window.clearInterval(uiState.timerId);
    uiState.timerId = null;
  }
  updateSimControlsUi();
  setStatus("Simulation paused.");
}

function scheduleSimInterval() {
  if (uiState.timerId !== null) {
    window.clearInterval(uiState.timerId);
    uiState.timerId = null;
  }
  const intervalMs = Math.max(40, Math.round(1000 / uiState.tickHz));
  uiState.timerId = window.setInterval(stepSimulation, intervalMs);
}

function updateSimControlsUi() {
  dom.btnPlay.disabled = uiState.isRunning;
  dom.btnPause.disabled = !uiState.isRunning;
  dom.simStatus.textContent = uiState.isRunning ? "RUNNING" : "PAUSED";
  dom.simStatus.classList.toggle("is-running", uiState.isRunning);
  dom.simStatus.classList.toggle("is-paused", !uiState.isRunning);
}

function recordTimingSample() {
  for (const gate of circuit.gates.values()) {
    const val = gate.type === "LED" ? (gate.inputs.in1 ? 1 : 0) : (gate.output ? 1 : 0);
    let arr = timingHistory.get(gate.id);
    if (!arr) {
      arr = [];
      timingHistory.set(gate.id, arr);
    }
    arr.push(val);
    if (arr.length > MAX_TIMING_TICKS) {
      arr.shift();
    }
  }
}

function getTrackedChannels() {
  const picked = [];
  const colors = ["#38bdf8", "#4ade80", "#f59e0b"];

  // 1. First CLOCK gate if present
  for (const gate of circuit.gates.values()) {
    if (gate.type === "CLOCK") {
      picked.push({ id: gate.id, label: gate.label || gate.id, color: colors[picked.length] });
      break;
    }
  }
  // 2. Currently selected gate
  if (
    uiState.selectedGateId &&
    circuit.gates.has(uiState.selectedGateId) &&
    !picked.some((c) => c.id === uiState.selectedGateId)
  ) {
    const g = circuit.gates.get(uiState.selectedGateId);
    picked.push({ id: g.id, label: g.label || g.id, color: colors[picked.length] });
  }
  // 3. Fill up to 3 channels with LEDs (or any gate)
  for (const gate of circuit.gates.values()) {
    if (picked.length >= 3) break;
    if (gate.type === "LED" && !picked.some((c) => c.id === gate.id)) {
      picked.push({ id: gate.id, label: gate.label || gate.id, color: colors[picked.length] });
    }
  }
  return picked;
}

function drawTimingDiagram() {
  const canvas = dom.timingCanvas;
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");

  const cssWidth = Math.max(200, Math.round(canvas.clientWidth || 900));
  const cssHeight = Math.max(48, Math.round(canvas.clientHeight || 68));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== Math.round(cssWidth * dpr) || canvas.height !== Math.round(cssHeight * dpr)) {
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  const channels = getTrackedChannels();
  if (channels.length === 0) {
    dom.timingLegend.textContent = "Add a Clock, LED, or select a gate to trace signals";
    return;
  }

  dom.timingLegend.textContent = channels.map((c) => c.label).join(" · ");

  const labelPad = 56;
  const plotW = Math.max(40, cssWidth - labelPad - 10);
  const rowH = cssHeight / channels.length;
  const stepX = plotW / (MAX_TIMING_TICKS - 1);

  channels.forEach((ch, idx) => {
    const samples = timingHistory.get(ch.id) || [];
    const topY = idx * rowH + 4;
    const botY = (idx + 1) * rowH - 5;

    ctx.fillStyle = ch.color;
    ctx.font = "10px ui-monospace, monospace";
    ctx.textBaseline = "middle";
    ctx.fillText(ch.label.slice(0, 8), 8, (topY + botY) / 2);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(labelPad, botY);
    ctx.lineTo(labelPad + plotW, botY);
    ctx.stroke();

    if (samples.length === 0) return;

    ctx.strokeStyle = ch.color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();

    const startSlot = MAX_TIMING_TICKS - samples.length;
    for (let i = 0; i < samples.length; i++) {
      const x = labelPad + (startSlot + i) * stepX;
      const y = samples[i] ? topY : botY;
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        const prevY = samples[i - 1] ? topY : botY;
        if (prevY !== y) ctx.lineTo(x, prevY);
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  });
}

// ---------------------------------------------------------------------------
// 8. JSON persistence, validation & localStorage
// ---------------------------------------------------------------------------

function validateCircuitData(data) {
  if (!data || typeof data !== "object") {
    return { ok: false, error: "Root JSON must be an object." };
  }
  if (data.version !== SCHEMA_VERSION) {
    return { ok: false, error: `Unsupported schema version: ${String(data.version)}.` };
  }
  if (!Array.isArray(data.gates) || !Array.isArray(data.wires)) {
    return { ok: false, error: "JSON must contain 'gates' and 'wires' arrays." };
  }
  if (data.gates.length > MAX_IMPORT_GATES) {
    return { ok: false, error: `Too many gates (max ${MAX_IMPORT_GATES}).` };
  }
  if (data.wires.length > MAX_IMPORT_WIRES) {
    return { ok: false, error: `Too many wires (max ${MAX_IMPORT_WIRES}).` };
  }

  const seenGateIds = new Map();
  for (const g of data.gates) {
    if (!g || typeof g !== "object") return { ok: false, error: "Invalid gate entry." };
    if (typeof g.id !== "string" || !g.id.trim()) return { ok: false, error: "Gate missing valid id." };
    if (seenGateIds.has(g.id)) return { ok: false, error: `Duplicate gate ID: ${g.id}.` };
    if (!VALID_GATE_TYPES.includes(g.type)) return { ok: false, error: `Unsupported gate type: ${String(g.type)}.` };
    if (!Number.isFinite(g.x) || !Number.isFinite(g.y)) return { ok: false, error: `Invalid coordinates on ${g.id}.` };
    const def = GATE_DEFS[g.type];
    if (g.x < 0 || g.x > BOARD_WIDTH - def.width || g.y < 0 || g.y > BOARD_HEIGHT - def.height) {
      return { ok: false, error: `Coordinates out of bounds on ${g.id}.` };
    }
    if (g.output !== undefined && g.output !== 0 && g.output !== 1) {
      return { ok: false, error: `Invalid output value on ${g.id} (expected 0 or 1).` };
    }
    if (g.inputs !== undefined) {
      if (!g.inputs || typeof g.inputs !== "object" || Array.isArray(g.inputs)) {
        return { ok: false, error: `Invalid inputs object on ${g.id}.` };
      }
      for (const [pin, val] of Object.entries(g.inputs)) {
        if (!def.inputPins.includes(pin) || (val !== 0 && val !== 1)) {
          return { ok: false, error: `Invalid input '${pin}' value on ${g.id}.` };
        }
      }
    }
    if (g.type === "CLOCK" && g.period !== undefined && !VALID_CLOCK_PERIODS.includes(g.period)) {
      return { ok: false, error: `Invalid clock period on ${g.id} (expected 2, 4, 6, or 8).` };
    }
    seenGateIds.set(g.id, g.type);
  }

  const seenWireIds = new Set();
  const seenEdges = new Set();
  const drivenInputs = new Set();

  for (const w of data.wires) {
    if (!w || typeof w !== "object") return { ok: false, error: "Invalid wire entry." };
    if (typeof w.id !== "string" || !w.id.trim()) return { ok: false, error: "Wire missing valid id." };
    if (seenWireIds.has(w.id)) return { ok: false, error: `Duplicate wire ID: ${w.id}.` };
    if (!seenGateIds.has(w.from) || !seenGateIds.has(w.to)) {
      return { ok: false, error: `Wire ${w.id} references a missing gate.` };
    }
    const fromType = seenGateIds.get(w.from);
    const toType = seenGateIds.get(w.to);
    if ((w.fromPin && w.fromPin !== "out") || !GATE_DEFS[fromType].hasOutput) {
      return { ok: false, error: `Wire ${w.id} has an invalid output source.` };
    }
    if (!GATE_DEFS[toType].inputPins.includes(w.toPin)) {
      return { ok: false, error: `Wire ${w.id} targets an invalid input pin.` };
    }
    const edgeKey = `${w.from}->${w.to}:${w.toPin}`;
    if (seenEdges.has(edgeKey)) {
      return { ok: false, error: `Duplicate connection on wire ${w.id}.` };
    }
    const inputKey = `${w.to}:${w.toPin}`;
    if (drivenInputs.has(inputKey)) {
      return { ok: false, error: `Multiple wires drive ${inputKey}.` };
    }
    if (w.value !== undefined && w.value !== 0 && w.value !== 1) {
      return { ok: false, error: `Invalid wire value on ${w.id} (expected 0 or 1).` };
    }
    seenWireIds.add(w.id);
    seenEdges.add(edgeKey);
    drivenInputs.add(inputKey);
  }

  return { ok: true };
}

function saveToLocalStorage(silent = false) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializeCircuit()));
    if (!silent) setStatus("Circuit saved to localStorage.", "ok");
    return true;
  } catch (err) {
    if (!silent) setStatus(`Save failed: ${err?.message || "storage unavailable"}`, "error");
    return false;
  }
}

function loadFromLocalStorage(silent = false) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      if (!silent) setStatus("No saved circuit found in localStorage.");
      return false;
    }
    const parsed = JSON.parse(raw);
    const check = validateCircuitData(parsed);
    if (!check.ok) {
      if (!silent) setStatus(`Saved circuit invalid: ${check.error}`, "error");
      return false;
    }
    applyCircuitData(parsed);
    history.undoStack = [];
    history.redoStack = [];
    updateUndoRedoButtons();
    renderCircuit();
    updateInspector();
    if (!silent) setStatus("Circuit loaded from localStorage.", "ok");
    return true;
  } catch (err) {
    if (!silent) setStatus(`Load failed: ${err?.message || "corrupt data"}`, "error");
    return false;
  }
}

function exportJsonFile() {
  const json = JSON.stringify(serializeCircuit(), null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "gatecraft-circuit.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  setStatus("Exported gatecraft-circuit.json.", "ok");
}

function importJsonFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ""));
      const check = validateCircuitData(parsed);
      if (!check.ok) {
        setStatus(`Import rejected: ${check.error}`, "error");
        return;
      }
      recordEdit(() => {
        applyCircuitData(parsed);
      });
      renderCircuit();
      updateInspector();
      drawTimingDiagram();
      setStatus(`Imported ${parsed.gates.length} gates & ${parsed.wires.length} wires.`, "ok");
    } catch (err) {
      setStatus(`Import failed (invalid JSON): ${err?.message || "parse error"}`, "error");
    }
  };
  reader.onerror = () => {
    setStatus("Failed to read selected JSON file.", "error");
  };
  reader.readAsText(file);
}

// ---------------------------------------------------------------------------
// 9. Presets (Half Adder & SR-Latch)
// ---------------------------------------------------------------------------

function loadHalfAdderPreset() {
  const preset = {
    version: SCHEMA_VERSION,
    gates: [
      { id: "g_1", type: "TOGGLE", x: 140, y: 180, output: 0, inputs: {}, label: "A" },
      { id: "g_2", type: "TOGGLE", x: 140, y: 320, output: 0, inputs: {}, label: "B" },
      { id: "g_3", type: "XOR",    x: 420, y: 180, output: 0, inputs: { in1: 0, in2: 0 } },
      { id: "g_4", type: "AND",    x: 420, y: 320, output: 0, inputs: { in1: 0, in2: 0 } },
      { id: "g_5", type: "LED",    x: 700, y: 180, output: 0, inputs: { in1: 0 }, label: "SUM" },
      { id: "g_6", type: "LED",    x: 700, y: 320, output: 0, inputs: { in1: 0 }, label: "CARRY" }
    ],
    wires: [
      { id: "w_1", from: "g_1", fromPin: "out", to: "g_3", toPin: "in1", value: 0 },
      { id: "w_2", from: "g_2", fromPin: "out", to: "g_3", toPin: "in2", value: 0 },
      { id: "w_3", from: "g_1", fromPin: "out", to: "g_4", toPin: "in1", value: 0 },
      { id: "w_4", from: "g_2", fromPin: "out", to: "g_4", toPin: "in2", value: 0 },
      { id: "w_5", from: "g_3", fromPin: "out", to: "g_5", toPin: "in1", value: 0 },
      { id: "w_6", from: "g_4", fromPin: "out", to: "g_6", toPin: "in1", value: 0 }
    ]
  };

  recordEdit(() => applyCircuitData(preset));
  uiState.simTick = 0;
  dom.tickCounter.textContent = "0";
  renderCircuit();
  updateInspector();
  drawTimingDiagram();
  setStatus("Loaded Half Adder preset. Click A / B and press Play or Single-Step.", "ok");
}

function loadSrLatchPreset() {
  // Active-high SR-Latch built from two cross-coupled NOR pairs (OR + NOT)
  const preset = {
    version: SCHEMA_VERSION,
    gates: [
      { id: "g_1", type: "TOGGLE", x: 100, y: 140, output: 0, inputs: {}, label: "S" },
      { id: "g_2", type: "TOGGLE", x: 100, y: 380, output: 0, inputs: {}, label: "R" },
      { id: "g_3", type: "OR",     x: 320, y: 140, output: 0, inputs: { in1: 0, in2: 0 }, label: "OR-R" },
      { id: "g_4", type: "NOT",    x: 500, y: 140, output: 0, inputs: { in1: 0 },         label: "Q'" },
      { id: "g_5", type: "OR",     x: 320, y: 380, output: 0, inputs: { in1: 0, in2: 0 }, label: "OR-S" },
      { id: "g_6", type: "NOT",    x: 500, y: 380, output: 1, inputs: { in1: 0 },         label: "Q" },
      { id: "g_7", type: "LED",    x: 740, y: 140, output: 0, inputs: { in1: 0 },         label: "Q'" },
      { id: "g_8", type: "LED",    x: 740, y: 380, output: 0, inputs: { in1: 1 },         label: "Q" }
    ],
    wires: [
      { id: "w_1", from: "g_1", fromPin: "out", to: "g_3", toPin: "in1", value: 0 },
      { id: "w_2", from: "g_6", fromPin: "out", to: "g_3", toPin: "in2", value: 1 }, // feedback Q → OR-R
      { id: "w_3", from: "g_3", fromPin: "out", to: "g_4", toPin: "in1", value: 1 },
      { id: "w_4", from: "g_2", fromPin: "out", to: "g_5", toPin: "in2", value: 0 },
      { id: "w_5", from: "g_4", fromPin: "out", to: "g_5", toPin: "in1", value: 0 }, // feedback Q' → OR-S
      { id: "w_6", from: "g_5", fromPin: "out", to: "g_6", toPin: "in1", value: 0 },
      { id: "w_7", from: "g_4", fromPin: "out", to: "g_7", toPin: "in1", value: 0 },
      { id: "w_8", from: "g_6", fromPin: "out", to: "g_8", toPin: "in1", value: 1 }
    ]
  };

  recordEdit(() => applyCircuitData(preset));
  uiState.simTick = 0;
  dom.tickCounter.textContent = "0";
  renderCircuit();
  updateInspector();
  drawTimingDiagram();
  setStatus("Loaded SR-Latch preset (feedback-safe NOR pairs). Press Play or Single-Step!", "ok");
}

function clearCircuit() {
  pauseSimulation();
  recordEdit(() => {
    circuit.gates.clear();
    circuit.wires.clear();
    recalculateNextIds();
    uiState.selectedGateId = null;
    uiState.selectedWireId = null;
    uiState.wiringFrom = null;
    clearPreviewWire();
    timingHistory.clear();
  });
  uiState.simTick = 0;
  dom.tickCounter.textContent = "0";
  renderCircuit();
  updateInspector();
  drawTimingDiagram();
  setStatus("Started a new empty circuit.");
}

// ---------------------------------------------------------------------------
// 10. Initialization & event listeners
// ---------------------------------------------------------------------------

function init() {
  // Palette buttons
  document.querySelectorAll("[data-add-type]").forEach((btn) => {
    btn.addEventListener("click", () => addGateFromPalette(btn.dataset.addType));
  });

  // Top toolbar
  dom.btnNew.addEventListener("click", clearCircuit);
  dom.btnUndo.addEventListener("click", performUndo);
  dom.btnRedo.addEventListener("click", performRedo);
  dom.btnSave.addEventListener("click", () => saveToLocalStorage(false));
  dom.btnLoad.addEventListener("click", () => loadFromLocalStorage(false));
  dom.btnExport.addEventListener("click", exportJsonFile);
  dom.btnImport.addEventListener("click", () => {
    dom.importFile.value = "";
    dom.importFile.click();
  });
  dom.importFile.addEventListener("change", () => {
    if (dom.importFile.files && dom.importFile.files[0]) {
      importJsonFile(dom.importFile.files[0]);
    }
  });

  // Presets & Inspector
  dom.btnPresetHalfAdder.addEventListener("click", loadHalfAdderPreset);
  dom.btnPresetSrLatch.addEventListener("click", loadSrLatchPreset);
  dom.btnDeleteSelected.addEventListener("click", deleteSelected);
  dom.clockPeriodSelect.addEventListener("change", () => {
    const g = circuit.gates.get(uiState.selectedGateId);
    if (!g || g.type !== "CLOCK") return;
    recordEdit(() => {
      g.period = Number(dom.clockPeriodSelect.value) || 4;
    });
    renderGates();
    updateInspector();
    setStatus(`Set ${g.id} period to ${g.period} ticks.`);
  });

  // Board pointer interactions
  dom.board.addEventListener("pointerdown", handleBoardPointerDown);
  dom.board.addEventListener("pointermove", handleBoardPointerMove);
  dom.board.addEventListener("pointerup", handleBoardPointerUp);
  dom.board.addEventListener("pointercancel", handleBoardPointerUp);

  // Simulation controls
  dom.btnPlay.addEventListener("click", startSimulation);
  dom.btnPause.addEventListener("click", pauseSimulation);
  dom.btnStep.addEventListener("click", () => {
    if (uiState.isRunning) pauseSimulation();
    stepSimulation();
    setStatus(`Executed single tick #${uiState.simTick}.`);
  });
  dom.tickSpeed.addEventListener("input", () => {
    uiState.tickHz = Number(dom.tickSpeed.value) || 4;
    dom.tickSpeedLabel.textContent = `${uiState.tickHz} Hz`;
    if (uiState.isRunning) {
      scheduleSimInterval();
    }
  });

  // Keyboard shortcuts
  window.addEventListener("keydown", (event) => {
    const tag = event.target && event.target.tagName;
    const isTyping = tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";

    if (event.key === "Escape") {
      cancelWiring("Wiring cancelled.");
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      if (isTyping) return;
      event.preventDefault();
      if (event.shiftKey) performRedo();
      else performUndo();
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
      if (isTyping) return;
      event.preventDefault();
      performRedo();
      return;
    }

    if ((event.key === "Delete" || event.key === "Backspace") && !isTyping) {
      if (uiState.selectedGateId || uiState.selectedWireId) {
        event.preventDefault();
        deleteSelected();
      }
    }
  });

  window.addEventListener("resize", drawTimingDiagram);
  window.addEventListener("beforeunload", pauseSimulation);

  // Restore last saved circuit or load Half Adder preset on first visit
  if (!loadFromLocalStorage(true)) {
    loadHalfAdderPreset();
    history.undoStack = [];
    history.redoStack = [];
    updateUndoRedoButtons();
  }
  updateSimControlsUi();
  drawTimingDiagram();
}

init();
