/**
 * Bounded snapshot-based Undo / Redo history for circuit-editing operations.
 * Captures JSON circuit data only (never DOM nodes, timers, or simulation ticks).
 */

import { serializeCircuit } from "./circuit.js";

export const MAX_HISTORY = 30;

export function createHistory() {
  const undoStack = [];
  let redoStack = [];

  return {
    captureSnapshot() {
      return JSON.stringify(serializeCircuit());
    },

    push(snapshotJson) {
      if (typeof snapshotJson !== "string") return;
      if (undoStack.length > 0 && undoStack[undoStack.length - 1] === snapshotJson) {
        return;
      }
      undoStack.push(snapshotJson);
      if (undoStack.length > MAX_HISTORY) {
        undoStack.shift();
      }
      redoStack = [];
    },

    undo(currentSnapshot) {
      if (undoStack.length === 0) return null;
      const prev = undoStack.pop();
      redoStack.push(currentSnapshot);
      return JSON.parse(prev);
    },

    redo(currentSnapshot) {
      if (redoStack.length === 0) return null;
      const next = redoStack.pop();
      undoStack.push(currentSnapshot);
      return JSON.parse(next);
    },

    clear() {
      undoStack.length = 0;
      redoStack = [];
    },

    canUndo() {
      return undoStack.length > 0;
    },

    canRedo() {
      return redoStack.length > 0;
    }
  };
}
