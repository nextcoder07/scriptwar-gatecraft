/**
 * Strict JSON circuit validation, file import/export, and localStorage persistence.
 */

import {
  BOARD_WIDTH,
  BOARD_HEIGHT,
  SCHEMA_VERSION,
  GATE_DEFS,
  VALID_GATE_TYPES,
  VALID_CLOCK_PERIODS,
  serializeCircuit
} from "./circuit.js";

export const STORAGE_KEY = "gatecraft-circuit-v1";
export const MAX_IMPORT_GATES = 250;
export const MAX_IMPORT_WIRES = 1000;

export function validateCircuitData(data) {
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
    if (w.value !== undefined && w.value !== 0 && w.value !== 1) {
      return { ok: false, error: `Invalid wire value on ${w.id} (expected 0 or 1).` };
    }
    const edgeKey = `${w.from}->${w.to}:${w.toPin}`;
    if (seenEdges.has(edgeKey)) {
      return { ok: false, error: `Duplicate connection on wire ${w.id}.` };
    }
    const inputKey = `${w.to}:${w.toPin}`;
    if (drivenInputs.has(inputKey)) {
      return { ok: false, error: `Multiple wires drive ${inputKey}.` };
    }
    seenWireIds.add(w.id);
    seenEdges.add(edgeKey);
    drivenInputs.add(inputKey);
  }

  return { ok: true };
}

export function saveCircuitToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializeCircuit()));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || "storage unavailable" };
  }
}

export function loadCircuitFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ok: false, empty: true };
    const parsed = JSON.parse(raw);
    const check = validateCircuitData(parsed);
    if (!check.ok) return { ok: false, error: check.error };
    return { ok: true, data: parsed };
  } catch (err) {
    return { ok: false, error: err?.message || "corrupt data" };
  }
}

export function downloadCircuitJson(filename = "gatecraft-circuit.json") {
  const json = JSON.stringify(serializeCircuit(), null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function readCircuitJsonFile(file, onSuccess, onError) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ""));
      const check = validateCircuitData(parsed);
      if (!check.ok) {
        onError(`Import rejected: ${check.error}`);
        return;
      }
      onSuccess(parsed);
    } catch (err) {
      onError(`Import failed (invalid JSON): ${err?.message || "parse error"}`);
    }
  };
  reader.onerror = () => {
    onError("Failed to read selected JSON file.");
  };
  reader.readAsText(file);
}
