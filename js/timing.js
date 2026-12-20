/**
 * Live DPR-aware Canvas square-wave timing diagram (bounded 48-tick history).
 * Records actual committed simulation values — never invented waveforms.
 */

import { circuit, uiState } from "./circuit.js";

export const MAX_TIMING_TICKS = 48;
const CHANNEL_COLORS = ["#38bdf8", "#4ade80", "#f59e0b"];

export function createTimingDiagram(canvasEl, legendEl) {
  const history = new Map(); // Map<gateId, number[]>

  function getTrackedChannels() {
    const picked = [];

    for (const gate of circuit.gates.values()) {
      if (gate.type === "CLOCK") {
        picked.push({ id: gate.id, label: gate.label || gate.id, color: CHANNEL_COLORS[picked.length] });
        break;
      }
    }

    if (
      uiState.selectedGateId &&
      circuit.gates.has(uiState.selectedGateId) &&
      !picked.some((c) => c.id === uiState.selectedGateId)
    ) {
      const g = circuit.gates.get(uiState.selectedGateId);
      picked.push({ id: g.id, label: g.label || g.id, color: CHANNEL_COLORS[picked.length] });
    }

    for (const gate of circuit.gates.values()) {
      if (picked.length >= 3) break;
      if (gate.type === "LED" && !picked.some((c) => c.id === gate.id)) {
        picked.push({ id: gate.id, label: gate.label || gate.id, color: CHANNEL_COLORS[picked.length] });
      }
    }

    return picked;
  }

  return {
    recordSample() {
      for (const gate of circuit.gates.values()) {
        const val = gate.type === "LED" ? (gate.inputs.in1 ? 1 : 0) : (gate.output ? 1 : 0);
        let arr = history.get(gate.id);
        if (!arr) {
          arr = [];
          history.set(gate.id, arr);
        }
        arr.push(val);
        if (arr.length > MAX_TIMING_TICKS) {
          arr.shift();
        }
      }
    },

    deleteGate(gateId) {
      history.delete(gateId);
    },

    clear() {
      history.clear();
    },

    draw() {
      if (!canvasEl || !canvasEl.getContext) return;
      const ctx = canvasEl.getContext("2d");

      const cssWidth = Math.max(200, Math.round(canvasEl.clientWidth || 900));
      const cssHeight = Math.max(48, Math.round(canvasEl.clientHeight || 68));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (canvasEl.width !== Math.round(cssWidth * dpr) || canvasEl.height !== Math.round(cssHeight * dpr)) {
        canvasEl.width = Math.round(cssWidth * dpr);
        canvasEl.height = Math.round(cssHeight * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      const channels = getTrackedChannels();
      if (channels.length === 0) {
        legendEl.textContent = "Add a Clock, LED, or select a gate to trace signals";
        return;
      }

      legendEl.textContent = channels.map((c) => c.label).join(" · ");

      const labelPad = 56;
      const plotW = Math.max(40, cssWidth - labelPad - 10);
      const rowH = cssHeight / channels.length;
      const stepX = plotW / (MAX_TIMING_TICKS - 1);

      channels.forEach((ch, idx) => {
        const samples = history.get(ch.id) || [];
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
  };
}
