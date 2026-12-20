/**
 * Pure SVG workspace renderer for GateCraft.
 * Renders gates, pins, orthogonal right-angle wires, and live wire previews
 * directly from the authoritative `circuit` state.
 */

import { BOARD_WIDTH, BOARD_HEIGHT, GATE_DEFS, circuit, uiState, getPinOffset } from "./circuit.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, String(val));
  }
  return el;
}

export function clientToSvgPoint(boardEl, clientX, clientY) {
  const ctm = boardEl.getScreenCTM && boardEl.getScreenCTM();
  if (ctm && typeof DOMPoint === "function") {
    const local = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: local.x, y: local.y };
  }
  const rect = boardEl.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * BOARD_WIDTH,
    y: ((clientY - rect.top) / rect.height) * BOARD_HEIGHT
  };
}

export function buildWirePathD(x1, y1, x2, y2) {
  const dx = Math.abs(x2 - x1);
  if (x2 >= x1 + 20) {
    const midX = x1 + Math.max(20, dx / 2);
    return `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;
  }
  // Feedback / backward wires route cleanly around below or between gates
  const offset = 24;
  const routeY = Math.abs(y2 - y1) < 30 ? y1 + 48 : (y1 + y2) / 2;
  return `M ${x1} ${y1} L ${x1 + offset} ${y1} L ${x1 + offset} ${routeY} L ${x2 - offset} ${routeY} L ${x2 - offset} ${y2} L ${x2} ${y2}`;
}

export function createRenderer({ wiresLayer, previewLayer, gatesLayer }) {
  function clearPreviewWire() {
    previewLayer.textContent = "";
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
    previewLayer.appendChild(svgEl("path", { class: "wire-preview", d }));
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

      const group = wiresLayer.querySelector(`[data-wire-id="${wire.id}"]`);
      if (group) {
        const hit = group.querySelector(".wire-hit");
        const line = group.querySelector(".wire-line");
        if (hit) hit.setAttribute("d", d);
        if (line) line.setAttribute("d", d);
      }
    }
  }

  function updateGatePosition(gate) {
    const group = gatesLayer.querySelector(`[data-gate-id="${gate.id}"]`);
    if (group) {
      group.setAttribute("transform", `translate(${gate.x}, ${gate.y})`);
    }
    updateConnectedWirePaths(gate.id);
  }

  function renderWires() {
    wiresLayer.textContent = "";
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

    wiresLayer.appendChild(frag);
  }

  function renderGates() {
    gatesLayer.textContent = "";
    const frag = document.createDocumentFragment();

    for (const gate of circuit.gates.values()) {
      const def = GATE_DEFS[gate.type];
      const isHigh = gate.type === "LED" ? gate.inputs.in1 === 1 : gate.output === 1;

      const classes = ["gate-group", `type-${gate.type}`];
      if (isHigh) classes.push("is-high");
      if (uiState.selectedGateId === gate.id) classes.push("is-selected");

      const g = svgEl("g", {
        class: classes.join(" "),
        "data-gate-id": gate.id,
        transform: `translate(${gate.x}, ${gate.y})`
      });

      g.appendChild(svgEl("rect", {
        class: "gate-body",
        x: 0,
        y: 0,
        width: def.width,
        height: def.height
      }));

      const titleText = gate.label || def.label;
      if (gate.type === "LED") {
        const bulb = svgEl("circle", { class: "led-bulb", cx: def.width / 2, cy: 17, r: 9 });
        const label = svgEl("text", { class: "gate-sub", x: def.width / 2, y: 33 });
        label.textContent = titleText;
        const state = svgEl("text", { class: "gate-state-text", x: def.width / 2, y: 42 });
        state.textContent = isHigh ? "1" : "0";
        g.append(bulb, label, state);
      } else if (gate.type === "TOGGLE") {
        const label = svgEl("text", { class: "gate-sub", x: def.width / 2, y: 14 });
        label.textContent = titleText;
        const state = svgEl("text", { class: "gate-state-text", x: def.width / 2, y: 31 });
        state.textContent = isHigh ? "1 · HIGH" : "0 · LOW";
        g.append(label, state);
      } else if (gate.type === "CLOCK") {
        const label = svgEl("text", { class: "gate-label", x: def.width / 2, y: 16 });
        label.textContent = titleText;
        const sub = svgEl("text", { class: "gate-sub", x: def.width / 2, y: 30 });
        sub.textContent = `P=${gate.period || 4} · ${isHigh ? "1" : "0"}`;
        g.append(label, sub);
      } else {
        const label = svgEl("text", { class: "gate-label", x: def.width / 2, y: def.height / 2 - 7 });
        label.textContent = titleText;
        const state = svgEl("text", { class: "gate-state-text", x: def.width / 2, y: def.height / 2 + 10 });
        state.textContent = `${def.symbol} · ${isHigh ? "1" : "0"}`;
        g.append(label, state);
      }

      // Input pins
      for (const pinName of def.inputPins) {
        const offset = getPinOffset({ ...gate, x: 0, y: 0 }, pinName);
        const val = gate.inputs[pinName] ? 1 : 0;
        const pin = svgEl("circle", {
          class: val === 1 ? "pin-circle is-high" : "pin-circle",
          cx: offset.x,
          cy: offset.y,
          r: 5
        });
        const hit = svgEl("circle", {
          class: "pin-hit",
          cx: offset.x,
          cy: offset.y,
          r: 11,
          "data-pin-role": "input",
          "data-gate-id": gate.id,
          "data-pin-name": pinName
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
        const pin = svgEl("circle", {
          class: pinClasses.join(" "),
          cx: offset.x,
          cy: offset.y,
          r: 5
        });
        const hit = svgEl("circle", {
          class: "pin-hit",
          cx: offset.x,
          cy: offset.y,
          r: 11,
          "data-pin-role": "output",
          "data-gate-id": gate.id,
          "data-pin-name": "out"
        });
        g.append(pin, hit);
      }

      frag.appendChild(g);
    }

    gatesLayer.appendChild(frag);
  }

  function renderCircuit() {
    renderWires();
    renderGates();
  }

  return {
    clearPreviewWire,
    updatePreviewWire,
    updateConnectedWirePaths,
    updateGatePosition,
    renderWires,
    renderGates,
    renderCircuit
  };
}
