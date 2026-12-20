/**
 * Discrete, feedback-safe, double-buffered tick simulation engine.
 * Never uses recursive evaluation — feedback loops (e.g. SR-Latch)
 * settle cleanly across successive ticks without overflowing the call stack.
 */

import { GATE_DEFS, circuit, uiState } from "./circuit.js";

export function evaluateGate(type, inputs) {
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

export function stepSimulation() {
  const nextTick = uiState.simTick + 1;

  // PHASE 1 — Snapshot previous tick's wire values
  const prevWireValues = new Map();
  for (const [wireId, wire] of circuit.wires) {
    prevWireValues.set(wireId, wire.value ? 1 : 0);
  }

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
      inputValues.push(prevInputByPin.get(`${gate.id}:${pin}`) ?? 0);
    }

    if (gate.type === "TOGGLE") {
      nextGateOutputs.set(gate.id, gate.output ? 1 : 0);
    } else if (gate.type === "CLOCK") {
      const period = gate.period || 4;
      const half = Math.max(1, Math.floor(period / 2));
      nextGateOutputs.set(gate.id, (nextTick % period) >= half ? 1 : 0);
    } else if (gate.type === "LED") {
      nextGateOutputs.set(gate.id, 0);
    } else {
      nextGateOutputs.set(gate.id, evaluateGate(gate.type, inputValues));
    }
  }

  // PHASE 3 — Compute next wire values & displayed pin states from source outputs
  const nextWireValues = new Map();
  const nextInputByPin = new Map();
  for (const [wireId, wire] of circuit.wires) {
    const nextVal = nextGateOutputs.get(wire.from) ?? 0;
    nextWireValues.set(wireId, nextVal);
    nextInputByPin.set(`${wire.to}:${wire.toPin}`, nextVal);
  }

  // PHASE 4 — Commit atomically after ALL evaluations are complete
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
  return nextTick;
}
