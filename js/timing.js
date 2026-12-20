/**
 * Live DPR-aware Canvas square-wave timing diagram (bounded 48-tick history).
 * Records actual committed simulation values — never invented waveforms.
 */

import { circuit, uiState } from "./circuit.js";

export const MAX_TIMING_TICKS = 48;
const MAX_TIMING_CHANNELS = 5;
const ROW_HEIGHT_PX = 22;
const CHANNEL_COLORS = ["#38bdf8", "#4ade80", "#f59e0b", "#a78bfa", "#f472b6"];

export function createTimingDiagram(canvasEl, legendEl) {
  const history = new Map(); // Map<gateId, number[]>
  const recentSelectedIds = []; // Most recently selected distinct gates (newest first)

  function getTrackedChannels() {
    const picked = [];
    const add = (gate) => {
      if (!gate || picked.length >= MAX_TIMING_CHANNELS || picked.some((c) => c.id === gate.id)) return;
      picked.push({
        id: gate.id,
        label: gate.label ? `${gate.label}(${gate.id})` : `${gate.type}(${gate.id})`,
        color: CHANNEL_COLORS[picked.length % CHANNEL_COLORS.length]
      });
    };

    // 1. Most recently selected distinct gates on top
    for (const id of recentSelectedIds) {
      if (circuit.gates.has(id)) add(circuit.gates.get(id));
    }
    // 2. Fill remaining slots (up to 5) with CLOCK, LEDs, and other gates
    for (const gate of circuit.gates.values()) {
      if (gate.type === "CLOCK") add(gate);
    }
    for (const gate of circuit.gates.values()) {
      if (gate.type === "LED") add(gate);
    }
    for (const gate of circuit.gates.values()) {
      add(gate);
    }

    return picked;
  }

  return {
    trackSelection(gateId) {
      if (!gateId || !circuit.gates.has(gateId)) return;
      const idx = recentSelectedIds.indexOf(gateId);
      if (idx === 0) return;
      if (idx !== -1) recentSelectedIds.splice(idx, 1);
      recentSelectedIds.unshift(gateId);
      if (recentSelectedIds.length > MAX_TIMING_CHANNELS) {
        recentSelectedIds.length = MAX_TIMING_CHANNELS;
      }
    },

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
      const idx = recentSelectedIds.indexOf(gateId);
      if (idx !== -1) recentSelectedIds.splice(idx, 1);
    },

    clear() {
      history.clear();
      recentSelectedIds.length = 0;
    },

    draw() {
      if (!canvasEl || !canvasEl.getContext) return;
      const ctx = canvasEl.getContext("2d");

      const channels = getTrackedChannels();
      const cssWidth = Math.max(200, Math.round(canvasEl.clientWidth || 900));
      const cssHeight = Math.max(48, channels.length * ROW_HEIGHT_PX);
      canvasEl.style.height = `${cssHeight}px`;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvasEl.width !== Math.round(cssWidth * dpr) || canvasEl.height !== Math.round(cssHeight * dpr)) {
        canvasEl.width = Math.round(cssWidth * dpr);
        canvasEl.height = Math.round(cssHeight * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      if (channels.length === 0) {
        legendEl.textContent = "Place components to trace all signal waveforms";
        return;
      }

      legendEl.textContent = `${channels.length}/${MAX_TIMING_CHANNELS} recent signals (newest selected on top)`;

      const labelPad = 82;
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
        ctx.fillText(ch.label.slice(0, 11), 8, (topY + botY) / 2);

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
