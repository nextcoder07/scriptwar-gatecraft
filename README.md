<div align="center">

# GateCraft (Lite) — Digital Logic Simulator

### *Wire gates. Simulate feedback loops safely. Save circuits as JSON.*

A compact, dark-mode digital logic workbench built with pure Vanilla HTML5, CSS3, SVG, Canvas, and ES6+ JavaScript — featuring a discrete double-buffered tick engine (feedback-safe for SR-Latches), JSON import/export, `localStorage` auto-save, Half Adder & SR-Latch presets, Clock Pulse, Undo/Redo, and a live square-wave timing diagram.

<p>
  <kbd>TASK_05 · DIFFICULT</kbd>
  &nbsp;
  <kbd>400 POINTS</kbd>
  &nbsp;
  <kbd>3 CHECKPOINTS</kbd>
  &nbsp;
  <kbd>VANILLA JS</kbd>
  &nbsp;
  <kbd>SVG + CANVAS</kbd>
</p>

<br>

**[Overview](#overview)** &nbsp;·&nbsp;
**[Features](#features)** &nbsp;·&nbsp;
**[Screenshots](#screenshots)** &nbsp;·&nbsp;
**[Double-Buffered Engine](#double-buffered-tick-engine)** &nbsp;·&nbsp;
**[JSON Schema](#json-schema)** &nbsp;·&nbsp;
**[Run Locally](#run-locally)** &nbsp;·&nbsp;
**[Technical Q&A](#technical-qa)**

<br>

<img src="./assets/screenshots/01-half-adder.png" alt="GateCraft Half Adder with A=1, B=0 lighting SUM LED and live square-wave Timing Diagram" width="900">

</div>

---

## Overview

**GateCraft (Lite)** lets you place, drag, snap (20 px grid), wire, and simulate digital logic circuits directly on a fixed `1000 × 600` SVG board. Every gate evaluates strictly against the **previous tick's wire snapshot**, so stateful feedback circuits like a cross-coupled **SR-Latch** run deterministically across ticks without ever triggering `Maximum call stack size exceeded`.

---

## Features

<table>
  <thead>
    <tr>
      <th>Feature</th>
      <th>Checkpoint</th>
      <th>What It Does</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><b>Fixed-Grid SVG Workspace &amp; Zoom</b></td>
      <td><code>CP 1 · 150 PTS</code></td>
      <td>Place, drag (pointer capture), snap to 20 px grid, zoom (<code>50%–250%</code> via mouse wheel or <code>+/−/Reset</code>), and delete <code>AND</code>, <code>OR</code>, <code>NOT</code>, <code>XOR</code>, <code>Toggle Input</code>, and <code>LED Output</code> components.</td>
    </tr>
    <tr>
      <td><b>Wiring &amp; Live Signals</b></td>
      <td><code>CP 1 · 150 PTS</code></td>
      <td>Two-click or drag output pin → input pin with orthogonal right-angle SVG routing, live preview, validation (no input→input, duplicates, or multi-driver inputs), and clear <code>HIGH (1)</code> / <code>LOW (0)</code> visual indicators.</td>
    </tr>
    <tr>
      <td><b>Double-Buffered Tick Engine</b></td>
      <td><code>CP 2 · 150 PTS</code></td>
      <td>4-phase discrete simulation loop (snapshot → evaluate gates → compute wires → commit) with zero recursion, safe for SR-Latch feedback loops.</td>
    </tr>
    <tr>
      <td><b>Simulation Controls</b></td>
      <td><code>CP 2 · 150 PTS</code></td>
      <td>Single interval timer supporting <b>Play</b>, <b>Pause</b>, <b>Single-Step</b>, adjustable speed (<code>1–20 Hz</code>), and live tick counter.</td>
    </tr>
    <tr>
      <td><b>JSON Export / Import</b></td>
      <td><code>CP 3 · 100 PTS</code></td>
      <td>Download/upload versioned JSON circuits with full schema, pin, direction, duplicate, and multi-driver validation plus collision-safe ID recalculation.</td>
    </tr>
    <tr>
      <td><b>localStorage Auto-Save &amp; Presets</b></td>
      <td><code>CP 3 · 100 PTS</code></td>
      <td>Versioned auto-save under <code>gatecraft-circuit-v1</code> plus non-destructive <b>Load Half Adder</b> and <b>Load SR-Latch</b> presets that insert cleanly into your current circuit.</td>
    </tr>
    <tr>
      <td><b>Clock Pulse Component</b></td>
      <td><code>OPTIONAL</code></td>
      <td>Tick-driven oscillator (configurable period: <code>2 / 4 / 6 / 8</code> ticks) that pauses automatically with the simulation timer.</td>
    </tr>
    <tr>
      <td><b>Undo / Redo</b></td>
      <td><code>OPTIONAL</code></td>
      <td>Snapshot-based history (<code>MAX_HISTORY = 30</code>, <code>Ctrl+Z</code> / <code>Ctrl+Y</code>) capturing meaningful edits — never every drag pixel or tick.</td>
    </tr>
    <tr>
      <td><b>Live Timing Diagram</b></td>
      <td><code>OPTIONAL</code></td>
      <td>DPR-aware scrollable HTML5 Canvas plotting up to 5 recent distinct signals (48 ticks of real square-wave history, newest selected on top).</td>
    </tr>
  </tbody>
</table>

---

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/screenshots/01-half-adder.png" alt="Half Adder preset with A=1, B=0 lighting SUM LED and live Timing Diagram" width="100%">
      <br><sub><b>1. Half Adder Preset</b> — <code>A=1, B=0</code> lights <code>SUM=1</code> green with live Timing Diagram</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/screenshots/02-clock-and-wiring.png" alt="Clock Pulse driving LED with dashed orange live wire preview" width="100%">
      <br><sub><b>2. Clock Pulse &amp; Live Wiring Preview</b> — <code>CLK (P=4)</code> square wave + dashed orange preview wire</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/screenshots/03-json-export.png" alt="JSON circuit export with XOR gate driven by Clock and Toggle" width="100%">
      <br><sub><b>3. JSON Export &amp; Multi-Signal Trace</b> — Exported <code>gatecraft-circuit.json</code> with live <code>CLK/XOR/LED</code> waves</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/screenshots/04-zoom-and-paused.png" alt="Workspace zoomed out to 56% showing dashed board boundary and PAUSED simulation" width="100%">
      <br><sub><b>4. Workspace Zoom (56%) &amp; Pause</b> — <code>viewBox</code> zoom controls with <code>TICK 492 · PAUSED</code></sub>
    </td>
  </tr>
</table>

---

## Double-Buffered Tick Engine

```mermaid
flowchart LR
  P1["Phase 1<br/>Snapshot prevWireValues"] --> P2["Phase 2<br/>Evaluate gates into<br/>nextGateOutputs"]
  P2 --> P3["Phase 3<br/>Compute nextWireValues<br/>from nextGateOutputs"]
  P3 --> P4["Phase 4<br/>Commit all state,<br/>increment tick &amp; render"]
```

### Gate Truth Tables
| Gate | Inputs | Behavior |
| :--- | :---: | :--- |
| `AND` | 2 (`in1`, `in2`) | `1` only when both inputs are `1` (`a & b`) |
| `OR` | 2 (`in1`, `in2`) | `1` when either input is `1` (`a \| b`) |
| `NOT` | 1 (`in1`) | Inverts input (`a ? 0 : 1`) |
| `XOR` | 2 (`in1`, `in2`) | `1` when inputs differ (`a ^ b`) |
| `TOGGLE` | 0 | Retains user-toggled `0` / `1` output |
| `CLOCK` | 0 | Oscillates from `nextTick` (`(nextTick % period) >= half ? 1 : 0`) |
| `LED` | 1 (`in1`) | Visual indicator reflecting incoming wire value |

### SR-Latch Preset (Feedback-Safe)
Built from two cross-coupled **NOR** pairs (`OR` + `NOT`):
- `Q' = NOT(S OR Q)` (`g_3` → `g_4`)
- `Q  = NOT(R OR Q')` (`g_5` → `g_6`)
- Supports **Hold** (`S=0, R=0`), **Set** (`S=1, R=0` → `Q=1, Q'=0`), and **Reset** (`S=0, R=1` → `Q=0, Q'=1`) across successive ticks with zero recursion.

---

## JSON Schema

```json
{
  "version": 1,
  "gates": [
    { "id": "g_1", "type": "TOGGLE", "x": 140, "y": 180, "output": 0, "inputs": {}, "label": "A" },
    { "id": "g_3", "type": "XOR", "x": 420, "y": 180, "output": 0, "inputs": { "in1": 0, "in2": 0 } }
  ],
  "wires": [
    { "id": "w_1", "from": "g_1", "fromPin": "out", "to": "g_3", "toPin": "in1", "value": 0 }
  ]
}
```

---

## Project Structure

```text
scriptwar-gatecraft/
├── index.html          # Dark IDE layout: top toolbar, palette, 1000×600 SVG board, timing canvas & sim bar
├── style.css           # Crisp dark-mode IDE theme with HIGH (green glow) / LOW (grey) signal styling
├── js/
│   ├── app.js          # Initialization and event coordination
│   ├── circuit.js      # Gates, wires, circuit state, ID generation & presets
│   ├── simulation.js   # Double-buffered tick-based simulation engine
│   ├── renderer.js     # SVG rendering (gates, pins, wires, previews & getScreenCTM mapping)
│   ├── history.js      # Bounded snapshot Undo/Redo stack
│   ├── storage.js      # Strict JSON import/export validation & localStorage autosave
│   └── timing.js       # DPR-aware Canvas live square-wave timing diagram
├── assets/
│   └── screenshots/    # Application screenshots (Half Adder, Clock + preview wire, JSON export, Zoom + Pause)
├── README.md
└── .gitignore
```

---

## Run Locally

Serve over HTTP so browsers allow native ES module imports (`<script type="module">` is blocked over `file://`):

```bash
# Option 1: Python 3
python -m http.server 4177

# Option 2: Node.js
npx serve -l 4177 .
```

Then open **`http://127.0.0.1:4177`**.

<details>
<summary><b>Verification &amp; Automated Checks Executed (Node.js)</b></summary>

<br>

- `node --check` passed on all 7 ES modules under `js/`.
- All 33 DOM element IDs queried in `js/app.js` verified against `index.html`.
- Zero `innerHTML`, `document.write`, `eval(`, or external URLs/libraries.
- Node ES-module simulation test suite passed (`ALL 7 GATECRAFT ES MODULE TESTS PASSED`):
  - Truth tables for `AND`, `OR`, `NOT`, `XOR`.
  - **Half Adder** preset: all 4 `(A, B)` states produce exact `(SUM, CARRY)`.
  - **SR-Latch** feedback circuit: Initial Hold (`Q=1, Q'=0`), Reset (`Q=0, Q'=1`), Hold-after-Reset (`Q=0, Q'=1`), Set (`Q=1, Q'=0`), Hold-after-Set (`Q=1, Q'=0`) — zero stack overflow.
  - Deleting `g_6` (3 attached wires: `w_2`, `w_6`, `w_8`) leaves `0` dangling wires and `5` remaining wires.
  - JSON validator rejects unsupported version, duplicate gate IDs, and multi-driver input pins.
  - ID collision prevention verified: importing `g_1`, `g_9`, `custom_abc` yields next gate ID `g_10`.
  - `CLOCK` (`period = 4`) oscillates `[0, 1, 1, 0, 0, 1]` strictly on `stepSimulation()` ticks.
- **Note:** Automated checks above ran in Node.js; full live-browser testing (dragging, wiring, visual states, file import/export, and `0` Chrome Console errors) should be confirmed in a real browser.

</details>

---

## Technical Q&A

### Question 01 — Double-Buffered SR-Latch Walkthrough

> *"Open your stepSimulation function and walk me through two ticks of an SR-Latch using your actual variables. What would break in your code if you updated the wire values directly instead of using a second buffer?"*

`stepSimulation()` snapshots every wire into `prevWireValues`, maps input pins into `prevInputByPin`, evaluates every gate strictly against that previous-tick snapshot into `nextGateOutputs`, computes `nextWireValues` and `nextInputByPin` from those outputs, and only commits `circuit.gates` and `circuit.wires` in Phase 4 after every gate has been evaluated. Displayed input pins and LEDs therefore always match their newly committed wires (never lagging a tick behind), while calculations remain strictly double-buffered. If wires were updated directly mid-loop, a gate evaluated later in the `Map` iteration (like `g_5`) would read the **current tick's** output from an earlier gate (like `g_4`) instead of the previous tick's snapshot — breaking synchronous evaluation and making feedback behavior depend on gate insertion order.

**Two-Tick Walkthrough (SR-Latch preset, flipping `R` = `1` from initial `Q=1, Q'=0`):**

- **Tick 1 (input `S=0, R=1`):**
  - `prevWireValues` snapshots `w_2=1 (Q)`, `w_3=1 (OR-R)`, `w_4=0 (R)`, `w_5=0 (Q')`, `w_6=0 (OR-S)`.
  - `nextGateOutputs`: `g_2 (R) = 1`, `g_3 (OR-R) = OR(0, 1) = 1`, `g_4 (Q') = NOT(1) = 0`, `g_5 (OR-S) = OR(0, 0) = 0`, `g_6 (Q) = NOT(0) = 1`.
  - `nextWireValues` updates `w_4 = 1` (carrying `R=1` into `g_5`). All other values commit unchanged for Tick 1.
- **Tick 2 (wavefront advances into `OR-S`):**
  - `prevWireValues` now snapshots `w_4=1`.
  - `nextGateOutputs`: `g_5 (OR-S) = OR(0, 1) = 1` while `g_6 (Q)` still reads `w_6=0` → `1` for this tick.
  - `nextWireValues` updates `w_6 = 1`. On Tick 3, `g_6 (Q)` flips to `0`, which propagates around `w_2 → g_3 → w_3 → g_4 (Q'=1)` over the next ticks without ever recursing.

```js
// js/simulation.js — stepSimulation() Phases 1–4
const prevWireValues = new Map();
for (const [wireId, wire] of circuit.wires) {
  prevWireValues.set(wireId, wire.value ? 1 : 0);
}
const prevInputByPin = new Map();
for (const wire of circuit.wires.values()) {
  prevInputByPin.set(`${wire.to}:${wire.toPin}`, prevWireValues.get(wire.id) ?? 0);
}

const nextGateOutputs = new Map();
// ... evaluate every gate strictly from prevInputByPin ...

const nextWireValues = new Map();
const nextInputByPin = new Map();
for (const [wireId, wire] of circuit.wires) {
  const nextVal = nextGateOutputs.get(wire.from) ?? 0;
  nextWireValues.set(wireId, nextVal);
  nextInputByPin.set(`${wire.to}:${wire.toPin}`, nextVal);
}
// Commit only after all gates and wires have been computed
```

---

### Question 02 — Gate Deletion Cleanup & ID Collision Prevention

> *"When I delete a gate that has 3 wires attached, show me everything you clean up in your state and on the screen. Also, after I import a saved JSON file and place a new gate, how do you stop its ID from clashing with the imported ones?"*

`deleteGate(gateId)` removes the gate from `circuit.gates`, deletes every wire in `circuit.wires` where `wire.from === gateId || wire.to === gateId`, clears `uiState.selectedGateId`, `uiState.selectedWireId`, `uiState.wiringFrom` (plus `clearPreviewWire()`), removes its `timingHistory` entry, saves to `localStorage`, and re-renders the SVG board, inspector, and timing diagram. After importing JSON, `applyCircuitData()` calls `recalculateNextIds()` to scan all imported IDs and advance `circuit.nextGateId` / `circuit.nextWireId` past the highest numeric suffix — and `generateGateId()` loops `while (circuit.gates.has(id))` as a second guarantee against collisions.

```js
// js/app.js & js/circuit.js — deleteGate() / removeGateRecord() cleans up gate, wires, selection, preview & trace
circuit.gates.delete(gateId);
for (const [wireId, wire] of circuit.wires) {
  if (wire.from === gateId || wire.to === gateId) {
    if (wire.from === gateId) {
      const target = circuit.gates.get(wire.to);
      if (target && wire.toPin in target.inputs) target.inputs[wire.toPin] = 0;
    }
    circuit.wires.delete(wireId);
    removedWires += 1;
    if (uiState.selectedWireId === wireId) uiState.selectedWireId = null;
  }
}
if (uiState.selectedGateId === gateId) uiState.selectedGateId = null;
if (uiState.wiringFrom && uiState.wiringFrom.gateId === gateId) {
  uiState.wiringFrom = null;
  cancelledWiring = true; // triggers renderer.clearPreviewWire()
}
timing.deleteGate(gateId);

// js/circuit.js — collision-safe ID generation after JSON import
function recalculateNextIds() {
  let maxGate = 0;
  for (const id of circuit.gates.keys()) {
    const num = extractNumericSuffix(id);
    if (num > maxGate) maxGate = num;
  }
  circuit.nextGateId = maxGate + 1;
  // Same scan for circuit.wires → circuit.nextWireId
}

function generateGateId() {
  let id = `g_${circuit.nextGateId++}`;
  while (circuit.gates.has(id)) {
    id = `g_${circuit.nextGateId++}`;
  }
  return id;
}
```

---

<div align="center">

<sub>Built with pure Vanilla HTML, CSS &amp; JavaScript — <b>by nextcoder07</b></sub>

</div>
