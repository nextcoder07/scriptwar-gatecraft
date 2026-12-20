/**
 * GateCraft (Lite) — Application initialization and event coordination.
 */

import {
  circuit,
  uiState,
  clampPosition,
  addGate,
  canConnectWire,
  createWireRecord,
  removeWireRecord,
  removeGateRecord,
  applyCircuitData,
  insertSrLatchBlock,
  getHalfAdderPreset,
  getSrLatchPreset
} from "./circuit.js";
import { stepSimulation } from "./simulation.js";
import { createRenderer, clientToSvgPoint } from "./renderer.js";
import { createHistory } from "./history.js";
import {
  saveCircuitToStorage,
  loadCircuitFromStorage,
  downloadCircuitJson,
  readCircuitJsonFile
} from "./storage.js";
import { createTimingDiagram } from "./timing.js";

const dom = {
  boardWrap: document.getElementById("board-wrap"),
  board: document.getElementById("board"),
  wiresLayer: document.getElementById("wires-layer"),
  previewLayer: document.getElementById("preview-layer"),
  gatesLayer: document.getElementById("gates-layer"),
  palettePanel: document.getElementById("palette-panel"),
  btnTogglePalette: document.getElementById("btn-toggle-palette"),
  btnZoomOut: document.getElementById("btn-zoom-out"),
  btnZoomIn: document.getElementById("btn-zoom-in"),
  btnZoomReset: document.getElementById("btn-zoom-reset"),
  zoomLabel: document.getElementById("zoom-label"),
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
  btnAddSrLatch: document.getElementById("btn-add-sr-latch"),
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

const renderer = createRenderer({
  wiresLayer: dom.wiresLayer,
  previewLayer: dom.previewLayer,
  gatesLayer: dom.gatesLayer
});
const history = createHistory();
const timing = createTimingDiagram(dom.timingCanvas, dom.timingLegend);

function setStatus(message, tone = "normal") {
  dom.statusMsg.textContent = message;
  dom.statusMsg.classList.remove("is-error", "is-ok");
  if (tone === "error") dom.statusMsg.classList.add("is-error");
  if (tone === "ok") dom.statusMsg.classList.add("is-ok");
}

function updateUndoRedoButtons() {
  dom.btnUndo.disabled = !history.canUndo();
  dom.btnRedo.disabled = !history.canRedo();
}

function autoSave() {
  saveCircuitToStorage();
}

function recordEdit(mutateFn) {
  const before = history.captureSnapshot();
  const result = mutateFn();
  if (result !== false) {
    history.push(before);
    updateUndoRedoButtons();
    autoSave();
  }
  return result;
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

function refreshView() {
  renderer.renderCircuit();
  updateInspector();
  timing.draw();
}

function updateSimControlsUi() {
  dom.btnPlay.disabled = uiState.isRunning;
  dom.btnPause.disabled = !uiState.isRunning;
  dom.simStatus.textContent = uiState.isRunning ? "RUNNING" : "PAUSED";
  dom.simStatus.classList.toggle("is-running", uiState.isRunning);
  dom.simStatus.classList.toggle("is-paused", !uiState.isRunning);
}

function runSingleTick() {
  const tick = stepSimulation();
  dom.tickCounter.textContent = String(tick);
  timing.recordSample();
  refreshView();
  return tick;
}

function scheduleSimInterval() {
  if (uiState.timerId !== null) {
    window.clearInterval(uiState.timerId);
    uiState.timerId = null;
  }
  const intervalMs = Math.max(40, Math.round(1000 / uiState.tickHz));
  uiState.timerId = window.setInterval(runSingleTick, intervalMs);
}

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

// Circuit actions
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
    renderer.clearPreviewWire();
  });

  if (created) {
    refreshView();
    setStatus(`Added ${created.type} (${created.id}).`);
  }
}

function connectWire(fromGateId, toGateId, toPin) {
  const check = canConnectWire(fromGateId, "out", toGateId, toPin);
  if (!check.ok) {
    setStatus(check.reason, "error");
    return;
  }

  let created = null;
  recordEdit(() => {
    created = createWireRecord(fromGateId, toGateId, toPin);
  });
  if (created) {
    refreshView();
    setStatus(`Connected ${fromGateId}.out → ${toGateId}.${toPin}.`, "ok");
  }
}

function deleteWire(wireId) {
  if (!circuit.wires.has(wireId)) return;
  recordEdit(() => removeWireRecord(wireId));
  refreshView();
  setStatus(`Deleted wire ${wireId}.`);
}

function deleteGate(gateId) {
  if (!circuit.gates.has(gateId)) return;
  let info = null;
  recordEdit(() => {
    info = removeGateRecord(gateId);
    if (info.cancelledWiring) renderer.clearPreviewWire();
    timing.deleteGate(gateId);
  });
  refreshView();
  setStatus(`Deleted gate ${gateId} and ${info ? info.removedWires : 0} attached wire(s).`);
}

function deleteSelected() {
  if (uiState.selectedGateId) deleteGate(uiState.selectedGateId);
  else if (uiState.selectedWireId) deleteWire(uiState.selectedWireId);
}

function toggleInputGate(gateId) {
  const gate = circuit.gates.get(gateId);
  if (!gate || gate.type !== "TOGGLE") return;
  recordEdit(() => {
    const nextVal = gate.output ? 0 : 1;
    gate.output = nextVal;
    for (const wire of circuit.wires.values()) {
      if (wire.from === gateId) {
        wire.value = nextVal;
        const target = circuit.gates.get(wire.to);
        if (target && wire.toPin in target.inputs) {
          target.inputs[wire.toPin] = nextVal;
        }
      }
    }
  });
  refreshView();
  setStatus(`Toggled ${gate.label || gate.id} → ${gate.output}.`);
}

function performUndo() {
  const data = history.undo(history.captureSnapshot());
  if (!data) return;
  applyCircuitData(data);
  renderer.clearPreviewWire();
  timing.clear();
  updateUndoRedoButtons();
  autoSave();
  refreshView();
  setStatus("Undid last circuit edit.");
}

function performRedo() {
  const data = history.redo(history.captureSnapshot());
  if (!data) return;
  applyCircuitData(data);
  renderer.clearPreviewWire();
  timing.clear();
  updateUndoRedoButtons();
  autoSave();
  refreshView();
  setStatus("Redid circuit edit.");
}

function loadPreset(data, message) {
  recordEdit(() => {
    applyCircuitData(data);
    renderer.clearPreviewWire();
    timing.clear();
  });
  uiState.simTick = 0;
  dom.tickCounter.textContent = "0";
  refreshView();
  setStatus(message, "ok");
}

function clearCircuit() {
  pauseSimulation();
  recordEdit(() => {
    applyCircuitData({ version: 1, gates: [], wires: [] });
    renderer.clearPreviewWire();
    timing.clear();
  });
  uiState.simTick = 0;
  dom.tickCounter.textContent = "0";
  refreshView();
  setStatus("Started a new empty circuit.");
}

// Pointer interactions
function cancelWiring(message) {
  if (!uiState.wiringFrom) return;
  uiState.wiringFrom = null;
  renderer.clearPreviewWire();
  renderer.renderGates();
  if (message) setStatus(message);
}

function handleBoardPointerDown(event) {
  const target = event.target;

  if (target.dataset && target.dataset.pinRole) {
    event.stopPropagation();
    const { pinRole, gateId, pinName } = target.dataset;

    if (pinRole === "output") {
      uiState.wiringFrom = {
        gateId,
        pin: "out",
        startX: event.clientX,
        startY: event.clientY
      };
      uiState.selectedGateId = gateId;
      uiState.selectedWireId = null;
      const pt = clientToSvgPoint(dom.board, event.clientX, event.clientY);
      renderer.updatePreviewWire(pt.x, pt.y);
      renderer.renderGates();
      updateInspector();
      setStatus(`Wiring from ${gateId}.out — click or drag to an input pin (Esc to cancel).`);
      return;
    }

    if (pinRole === "input") {
      if (!uiState.wiringFrom) {
        setStatus("Start wiring from an output pin (right side of a gate).", "error");
        return;
      }
      const fromId = uiState.wiringFrom.gateId;
      uiState.wiringFrom = null;
      renderer.clearPreviewWire();
      connectWire(fromId, gateId, pinName);
      return;
    }
  }

  if (target.dataset && target.dataset.wireId) {
    event.stopPropagation();
    cancelWiring();
    uiState.selectedWireId = target.dataset.wireId;
    uiState.selectedGateId = null;
    renderer.renderCircuit();
    updateInspector();
    setStatus(`Selected wire ${uiState.selectedWireId}. Press Delete to remove.`);
    return;
  }

  const gateGroup = target.closest ? target.closest(".gate-group") : null;
  if (gateGroup && gateGroup.dataset.gateId) {
    const gateId = gateGroup.dataset.gateId;
    const gate = circuit.gates.get(gateId);
    if (!gate) return;

    if (uiState.wiringFrom) cancelWiring("Wiring cancelled.");
    uiState.selectedGateId = gateId;
    uiState.selectedWireId = null;
    renderer.renderCircuit();
    updateInspector();

    const pt = clientToSvgPoint(dom.board, event.clientX, event.clientY);
    uiState.drag = {
      gateId,
      pointerId: event.pointerId,
      offsetX: pt.x - gate.x,
      offsetY: pt.y - gate.y,
      moved: false,
      beforeSnapshot: history.captureSnapshot()
    };

    try {
      dom.board.setPointerCapture(event.pointerId);
    } catch (_) {
      // Ignore if pointer capture is unavailable
    }
    return;
  }

  cancelWiring("Wiring cancelled.");
  uiState.selectedGateId = null;
  uiState.selectedWireId = null;
  renderer.renderCircuit();
  updateInspector();
}

function handleBoardPointerMove(event) {
  const pt = clientToSvgPoint(dom.board, event.clientX, event.clientY);

  if (uiState.wiringFrom) {
    renderer.updatePreviewWire(pt.x, pt.y);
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
    renderer.updateGatePosition(gate);
  }
}

function handleBoardPointerUp(event) {
  // Support drag-to-wire: if user pressed on an output pin, dragged, and released on an input pin
  if (uiState.wiringFrom && !uiState.drag) {
    const movedDist = Math.hypot(
      event.clientX - (uiState.wiringFrom.startX ?? event.clientX),
      event.clientY - (uiState.wiringFrom.startY ?? event.clientY)
    );
    if (movedDist > 6) {
      const hitEl = document.elementFromPoint(event.clientX, event.clientY);
      if (hitEl && hitEl.dataset && hitEl.dataset.pinRole === "input") {
        const fromId = uiState.wiringFrom.gateId;
        const toId = hitEl.dataset.gateId;
        const toPin = hitEl.dataset.pinName;
        uiState.wiringFrom = null;
        renderer.clearPreviewWire();
        connectWire(fromId, toId, toPin);
        return;
      }
    }
  }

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
    history.push(drag.beforeSnapshot);
    updateUndoRedoButtons();
    autoSave();
    updateInspector();
    setStatus(`Moved ${gate.id} to (${gate.x}, ${gate.y}).`);
  } else if (gate.type === "TOGGLE") {
    toggleInputGate(gate.id);
  }
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_BUTTON_STEP = 0.2;

function applyZoom(nextZoom, anchorClientX = null, anchorClientY = null) {
  const clampedZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(nextZoom.toFixed(2))));
  const oldW = 1000 / uiState.zoom;
  const oldH = 600 / uiState.zoom;
  const newW = 1000 / clampedZoom;
  const newH = 600 / clampedZoom;

  let nextX;
  let nextY;
  if (anchorClientX !== null && anchorClientY !== null) {
    const pt = clientToSvgPoint(dom.board, anchorClientX, anchorClientY);
    const rx = (pt.x - uiState.viewX) / oldW;
    const ry = (pt.y - uiState.viewY) / oldH;
    nextX = pt.x - rx * newW;
    nextY = pt.y - ry * newH;
  } else {
    const centerX = uiState.viewX + oldW / 2;
    const centerY = uiState.viewY + oldH / 2;
    nextX = centerX - newW / 2;
    nextY = centerY - newH / 2;
  }

  // Keep workspace comfortably centered/bounded
  if (clampedZoom <= 1) {
    nextX = (1000 - newW) / 2;
    nextY = (600 - newH) / 2;
  } else {
    nextX = Math.min(1000 - newW, Math.max(0, nextX));
    nextY = Math.min(600 - newH, Math.max(0, nextY));
  }

  uiState.zoom = clampedZoom;
  uiState.viewX = nextX;
  uiState.viewY = nextY;

  dom.board.setAttribute("viewBox", `${nextX.toFixed(1)} ${nextY.toFixed(1)} ${newW.toFixed(1)} ${newH.toFixed(1)}`);
  dom.zoomLabel.textContent = `${Math.round(clampedZoom * 100)}%`;
  dom.btnZoomOut.disabled = clampedZoom <= MIN_ZOOM;
  dom.btnZoomIn.disabled = clampedZoom >= MAX_ZOOM;
}

function resetZoom() {
  uiState.zoom = 1;
  uiState.viewX = 0;
  uiState.viewY = 0;
  dom.board.setAttribute("viewBox", "0 0 1000 600");
  dom.zoomLabel.textContent = "100%";
  dom.btnZoomOut.disabled = false;
  dom.btnZoomIn.disabled = false;
}

function closePaletteDrawer() {
  dom.palettePanel.classList.remove("is-open");
  dom.btnTogglePalette.setAttribute("aria-expanded", "false");
}

function init() {
  dom.btnTogglePalette.addEventListener("click", () => {
    const open = dom.palettePanel.classList.toggle("is-open");
    dom.btnTogglePalette.setAttribute("aria-expanded", String(open));
  });

  document.querySelectorAll("[data-add-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      addGateFromPalette(btn.dataset.addType);
      closePaletteDrawer();
    });
  });

  dom.btnAddSrLatch.addEventListener("click", () => {
    recordEdit(() => {
      insertSrLatchBlock();
      uiState.wiringFrom = null;
      renderer.clearPreviewWire();
    });
    refreshView();
    closePaletteDrawer();
    setStatus("Inserted SR-Latch block (wire inputs to OR-R top / OR-S bottom).", "ok");
  });

  dom.btnZoomIn.addEventListener("click", () => applyZoom(uiState.zoom + ZOOM_BUTTON_STEP));
  dom.btnZoomOut.addEventListener("click", () => applyZoom(uiState.zoom - ZOOM_BUTTON_STEP));
  dom.btnZoomReset.addEventListener("click", resetZoom);
  dom.board.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey || event.metaKey) return; // Allow normal browser Ctrl+scroll zoom
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      applyZoom(uiState.zoom * factor, event.clientX, event.clientY);
    },
    { passive: false }
  );

  dom.btnNew.addEventListener("click", clearCircuit);
  dom.btnUndo.addEventListener("click", performUndo);
  dom.btnRedo.addEventListener("click", performRedo);

  dom.btnSave.addEventListener("click", () => {
    const res = saveCircuitToStorage();
    setStatus(res.ok ? "Circuit saved to localStorage." : `Save failed: ${res.error}`, res.ok ? "ok" : "error");
  });

  dom.btnLoad.addEventListener("click", () => {
    const res = loadCircuitFromStorage();
    if (!res.ok) {
      setStatus(res.empty ? "No saved circuit found in localStorage." : `Saved circuit invalid: ${res.error}`, res.empty ? "normal" : "error");
      return;
    }
    applyCircuitData(res.data);
    renderer.clearPreviewWire();
    timing.clear();
    history.clear();
    updateUndoRedoButtons();
    refreshView();
    setStatus("Circuit loaded from localStorage.", "ok");
  });

  dom.btnExport.addEventListener("click", () => {
    downloadCircuitJson();
    setStatus("Exported gatecraft-circuit.json.", "ok");
  });

  dom.btnImport.addEventListener("click", () => {
    dom.importFile.value = "";
    dom.importFile.click();
  });

  dom.importFile.addEventListener("change", () => {
    const file = dom.importFile.files && dom.importFile.files[0];
    if (!file) return;
    readCircuitJsonFile(
      file,
      (data) => {
        recordEdit(() => {
          applyCircuitData(data);
          renderer.clearPreviewWire();
          timing.clear();
        });
        refreshView();
        setStatus(`Imported ${data.gates.length} gates & ${data.wires.length} wires.`, "ok");
      },
      (errMsg) => setStatus(errMsg, "error")
    );
  });

  dom.btnPresetHalfAdder.addEventListener("click", () => {
    loadPreset(getHalfAdderPreset(), "Loaded Half Adder preset. Click A / B and press Play or Single-Step.");
    closePaletteDrawer();
  });
  dom.btnPresetSrLatch.addEventListener("click", () => {
    loadPreset(getSrLatchPreset(), "Loaded SR-Latch preset (feedback-safe NOR pairs). Press Play or Single-Step!");
    closePaletteDrawer();
  });

  dom.btnDeleteSelected.addEventListener("click", deleteSelected);
  dom.clockPeriodSelect.addEventListener("change", () => {
    const g = circuit.gates.get(uiState.selectedGateId);
    if (!g || g.type !== "CLOCK") return;
    recordEdit(() => {
      g.period = Number(dom.clockPeriodSelect.value) || 4;
    });
    refreshView();
    setStatus(`Set ${g.id} period to ${g.period} ticks.`);
  });

  dom.board.addEventListener("pointerdown", handleBoardPointerDown);
  dom.board.addEventListener("pointermove", handleBoardPointerMove);
  dom.board.addEventListener("pointerup", handleBoardPointerUp);
  dom.board.addEventListener("pointercancel", handleBoardPointerUp);

  dom.btnPlay.addEventListener("click", startSimulation);
  dom.btnPause.addEventListener("click", pauseSimulation);
  dom.btnStep.addEventListener("click", () => {
    if (uiState.isRunning) pauseSimulation();
    const tick = runSingleTick();
    setStatus(`Executed single tick #${tick}.`);
  });
  dom.tickSpeed.addEventListener("input", () => {
    uiState.tickHz = Number(dom.tickSpeed.value) || 4;
    dom.tickSpeedLabel.textContent = `${uiState.tickHz} Hz`;
    if (uiState.isRunning) scheduleSimInterval();
  });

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

  window.addEventListener("resize", () => timing.draw());
  window.addEventListener("beforeunload", pauseSimulation);

  const saved = loadCircuitFromStorage();
  if (saved.ok) {
    applyCircuitData(saved.data);
  } else {
    applyCircuitData(getHalfAdderPreset());
  }
  history.clear();
  updateUndoRedoButtons();
  updateSimControlsUi();
  refreshView();
  startSimulation();
}

init();
