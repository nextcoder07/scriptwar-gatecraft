/**
 * Circuit state, gate definitions, ID generation, graph mutations, and presets.
 */

export const BOARD_WIDTH = 1000;
export const BOARD_HEIGHT = 600;
export const GRID_SIZE = 20;
export const SCHEMA_VERSION = 1;
export const VALID_CLOCK_PERIODS = [2, 4, 6, 8];

export const GATE_DEFS = {
  AND:    { label: "AND",   symbol: "&",   width: 92, height: 56, inputPins: ["in1", "in2"], hasOutput: true },
  OR:     { label: "OR",    symbol: "≥1",  width: 92, height: 56, inputPins: ["in1", "in2"], hasOutput: true },
  NOT:    { label: "NOT",   symbol: "!",   width: 84, height: 48, inputPins: ["in1"],        hasOutput: true },
  XOR:    { label: "XOR",   symbol: "=1",  width: 92, height: 56, inputPins: ["in1", "in2"], hasOutput: true },
  TOGGLE: { label: "IN",    symbol: "0/1", width: 80, height: 48, inputPins: [],             hasOutput: true },
  CLOCK:  { label: "CLK",   symbol: "CLK", width: 86, height: 48, inputPins: [],             hasOutput: true },
  LED:    { label: "LED",   symbol: "LED", width: 76, height: 48, inputPins: ["in1"],        hasOutput: false }
};

export const VALID_GATE_TYPES = Object.keys(GATE_DEFS);

export const circuit = {
  gates: new Map(),
  wires: new Map(),
  nextGateId: 1,
  nextWireId: 1
};

export const uiState = {
  selectedGateId: null,
  selectedWireId: null,
  wiringFrom: null, // { gateId, pin }
  drag: null,       // { gateId, pointerId, startX, startY, offsetX, offsetY, moved, beforeSnapshot }
  simTick: 0,
  isRunning: false,
  tickHz: 4,
  timerId: null,
  zoom: 1,
  viewX: 0,
  viewY: 0
};

export function snap(value) {
  return Math.round(value / GRID_SIZE) * GRID_SIZE;
}

export function clampPosition(type, x, y) {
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

export function recalculateNextIds() {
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

export function generateGateId() {
  let id = `g_${circuit.nextGateId++}`;
  while (circuit.gates.has(id)) {
    id = `g_${circuit.nextGateId++}`;
  }
  return id;
}

export function generateWireId() {
  let id = `w_${circuit.nextWireId++}`;
  while (circuit.wires.has(id)) {
    id = `w_${circuit.nextWireId++}`;
  }
  return id;
}

export function getPinOffset(gate, pinName) {
  const def = GATE_DEFS[gate.type];
  if (pinName === "out") {
    return { x: gate.x + def.width, y: gate.y + def.height / 2 };
  }
  const idx = def.inputPins.indexOf(pinName);
  if (idx === -1 || def.inputPins.length === 1) {
    return { x: gate.x, y: gate.y + def.height / 2 };
  }
  const ySpacing = def.height / (def.inputPins.length + 1);
  return { x: gate.x, y: gate.y + ySpacing * (idx + 1) };
}

export function serializeCircuit() {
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

export function applyCircuitData(data) {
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
      gate.period = VALID_CLOCK_PERIODS.includes(p) ? p : 4;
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
}

export function addGate(type, x, y, options = {}) {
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

export function canConnectWire(fromGateId, fromPin, toGateId, toPin) {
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

export function createWireRecord(fromGateId, toGateId, toPin) {
  const source = circuit.gates.get(fromGateId);
  const target = circuit.gates.get(toGateId);
  const val = source.output ? 1 : 0;
  const wire = {
    id: generateWireId(),
    from: fromGateId,
    fromPin: "out",
    to: toGateId,
    toPin,
    value: val
  };
  circuit.wires.set(wire.id, wire);
  if (target) {
    target.inputs[toPin] = val;
  }
  uiState.selectedWireId = wire.id;
  uiState.selectedGateId = null;
  return wire;
}

export function removeWireRecord(wireId) {
  const wire = circuit.wires.get(wireId);
  if (!wire) return false;
  const target = circuit.gates.get(wire.to);
  if (target && wire.toPin in target.inputs) {
    target.inputs[wire.toPin] = 0;
  }
  circuit.wires.delete(wireId);
  if (uiState.selectedWireId === wireId) {
    uiState.selectedWireId = null;
  }
  return true;
}

export function removeGateRecord(gateId) {
  if (!circuit.gates.has(gateId)) return { removed: false, removedWires: 0, cancelledWiring: false };
  let removedWires = 0;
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

  let cancelledWiring = false;
  if (uiState.wiringFrom && uiState.wiringFrom.gateId === gateId) {
    uiState.wiringFrom = null;
    cancelledWiring = true;
  }

  return { removed: true, removedWires, cancelledWiring };
}

export function insertCircuitBlock(templateData) {
  const hasExisting = circuit.gates.size > 0;
  const shiftX = hasExisting ? ((circuit.gates.size % 4) * 20 + 40) : 0;
  const shiftY = hasExisting ? ((circuit.gates.size % 3) * 20 + 20) : 0;

  const idMap = new Map();
  for (const g of templateData.gates) {
    const created = addGate(g.type, g.x + shiftX, g.y + shiftY, {
      label: g.label,
      period: g.period
    });
    if (!created) continue;
    created.output = GATE_DEFS[created.type].hasOutput ? (g.output ? 1 : 0) : 0;
    if (g.inputs) {
      for (const pin of GATE_DEFS[created.type].inputPins) {
        created.inputs[pin] = g.inputs[pin] ? 1 : 0;
      }
    }
    idMap.set(g.id, created.id);
  }

  for (const w of templateData.wires) {
    const fromId = idMap.get(w.from);
    const toId = idMap.get(w.to);
    if (!fromId || !toId) continue;
    const wire = createWireRecord(fromId, toId, w.toPin);
    wire.value = w.value ? 1 : 0;
    const target = circuit.gates.get(toId);
    if (target && w.toPin in target.inputs) {
      target.inputs[w.toPin] = wire.value;
    }
  }

  uiState.selectedGateId = null;
  uiState.selectedWireId = null;
}

/**
 * Inserts a cross-coupled 2-NOR (OR + NOT) SR-Latch block directly into the
 * current circuit using fresh non-colliding IDs. Leaves S (OR-R.in1) and R
 * (OR-S.in2) open so users can wire existing gates, toggles, or clocks to it.
 */
export function insertSrLatchBlock() {
  const offsetIndex = circuit.gates.size % 5;
  const baseX = Math.min(BOARD_WIDTH - 300, 120 + offsetIndex * 40);
  const baseY = Math.min(BOARD_HEIGHT - 200, 80 + offsetIndex * 40);

  const orR = addGate("OR", baseX, baseY, { label: "OR-R" });
  const notQp = addGate("NOT", baseX + 160, baseY, { label: "Q'" });
  const orS = addGate("OR", baseX, baseY + 120, { label: "OR-S" });
  const notQ = addGate("NOT", baseX + 160, baseY + 120, { label: "Q" });

  // Initial stable state: Q=1, Q'=0
  orR.inputs.in2 = 1;
  orR.output = 1;
  notQp.inputs.in1 = 1;
  notQp.output = 0;
  notQ.output = 1;

  const wFb1 = createWireRecord(notQ.id, orR.id, "in2");
  const wNor1 = createWireRecord(orR.id, notQp.id, "in1");
  const wFb2 = createWireRecord(notQp.id, orS.id, "in1");
  const wNor2 = createWireRecord(orS.id, notQ.id, "in1");

  wFb1.value = 1;
  wNor1.value = 1;
  wFb2.value = 0;
  wNor2.value = 0;

  uiState.selectedGateId = notQ.id;
  uiState.selectedWireId = null;

  return { orR, notQp, orS, notQ };
}

export function getHalfAdderPreset() {
  return {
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
}

export function getSrLatchPreset() {
  return {
    version: SCHEMA_VERSION,
    gates: [
      { id: "g_1", type: "TOGGLE", x: 100, y: 140, output: 0, inputs: {}, label: "S" },
      { id: "g_2", type: "TOGGLE", x: 100, y: 380, output: 0, inputs: {}, label: "R" },
      { id: "g_3", type: "OR",     x: 320, y: 140, output: 0, inputs: { in1: 0, in2: 1 }, label: "OR-R" },
      { id: "g_4", type: "NOT",    x: 500, y: 140, output: 0, inputs: { in1: 1 },         label: "Q'" },
      { id: "g_5", type: "OR",     x: 320, y: 380, output: 0, inputs: { in1: 0, in2: 0 }, label: "OR-S" },
      { id: "g_6", type: "NOT",    x: 500, y: 380, output: 1, inputs: { in1: 0 },         label: "Q" },
      { id: "g_7", type: "LED",    x: 740, y: 140, output: 0, inputs: { in1: 0 },         label: "Q'" },
      { id: "g_8", type: "LED",    x: 740, y: 380, output: 0, inputs: { in1: 1 },         label: "Q" }
    ],
    wires: [
      { id: "w_1", from: "g_1", fromPin: "out", to: "g_3", toPin: "in1", value: 0 },
      { id: "w_2", from: "g_6", fromPin: "out", to: "g_3", toPin: "in2", value: 1 },
      { id: "w_3", from: "g_3", fromPin: "out", to: "g_4", toPin: "in1", value: 1 },
      { id: "w_4", from: "g_2", fromPin: "out", to: "g_5", toPin: "in2", value: 0 },
      { id: "w_5", from: "g_4", fromPin: "out", to: "g_5", toPin: "in1", value: 0 },
      { id: "w_6", from: "g_5", fromPin: "out", to: "g_6", toPin: "in1", value: 0 },
      { id: "w_7", from: "g_4", fromPin: "out", to: "g_7", toPin: "in1", value: 0 },
      { id: "w_8", from: "g_6", fromPin: "out", to: "g_8", toPin: "in1", value: 1 }
    ]
  };
}
