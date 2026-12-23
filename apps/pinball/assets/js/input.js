import { NUDGE_IMPULSE } from './config.js';

export function attachInput({
  canvas,
  touchLeft,
  touchRight,
  touchPlunger,
  onSelectTableIndex,
  onStart,
  onPauseToggle,
  onNewGame,
  onMuteToggle,
  onDebugToggle,
  onNudge,
  onUnlockAudio
}) {
  const input = { left: false, right: false, plunger: false };
  const activePointers = new Map();

  function refreshFromPointers() {
    let pLeft = false;
    let pRight = false;
    for (const side of activePointers.values()) {
      if (side === 'left') pLeft = true;
      if (side === 'right') pRight = true;
    }
    input.left = keyState.left || btnState.left || pLeft;
    input.right = keyState.right || btnState.right || pRight;
    input.plunger = keyState.plunger || btnState.plunger;
    touchLeft?.classList.toggle('is-active', input.left);
    touchRight?.classList.toggle('is-active', input.right);
    touchPlunger?.classList.toggle('is-active', input.plunger);
  }

  const keyState = { left: false, right: false, plunger: false };
  const btnState = { left: false, right: false, plunger: false };

  function onKeyDown(e) {
    onUnlockAudio?.();
    const k = e.key;

    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === ' ') {
      e.preventDefault();
    }

    if (k === 'z' || k === 'Z' || k === 'ArrowLeft') {
      keyState.left = true;
      refreshFromPointers();
    } else if (k === '/' || k === 'ArrowRight') {
      keyState.right = true;
      refreshFromPointers();
    } else if (k === ' ') {
      if (!e.repeat) {
        if (onStart?.()) return;
      }
      keyState.plunger = true;
      refreshFromPointers();
    } else if (k === 'Enter' && !e.repeat) {
      onStart?.();
    } else if ((k === 'x' || k === 'X') && !e.repeat) {
      onNudge?.(-NUDGE_IMPULSE, -60);
    } else if (k === '.' && !e.repeat) {
      onNudge?.(NUDGE_IMPULSE, -60);
    } else if (k === 'ArrowUp' && !e.repeat) {
      onNudge?.(0, -NUDGE_IMPULSE);
    } else if (k === '1' && !e.repeat) {
      onSelectTableIndex?.(0);
    } else if (k === '2' && !e.repeat) {
      onSelectTableIndex?.(1);
    } else if (k === '3' && !e.repeat) {
      onSelectTableIndex?.(2);
    } else if ((k === 'p' || k === 'P' || k === 'Escape') && !e.repeat) {
      onPauseToggle?.();
    } else if ((k === 'n' || k === 'N' || k === 'F2') && !e.repeat) {
      e.preventDefault();
      onNewGame?.();
    } else if ((k === 'm' || k === 'M') && !e.repeat) {
      onMuteToggle?.();
    } else if ((k === 'd' || k === 'D') && !e.repeat) {
      onDebugToggle?.();
    }
  }

  function onKeyUp(e) {
    const k = e.key;
    if (k === 'z' || k === 'Z' || k === 'ArrowLeft') {
      keyState.left = false;
      refreshFromPointers();
    } else if (k === '/' || k === 'ArrowRight') {
      keyState.right = false;
      refreshFromPointers();
    } else if (k === ' ') {
      keyState.plunger = false;
      refreshFromPointers();
    }
  }

  // Canvas pointer zones for multi-touch flippers + two-finger tap nudge
  let twoFingerNudgeArmed = true;
  function onCanvasPointerDown(e) {
    onUnlockAudio?.();
    const rect = canvas.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const side = relX < rect.width * 0.5 ? 'left' : 'right';
    activePointers.set(e.pointerId, side);
    if (activePointers.size >= 2 && twoFingerNudgeArmed) {
      // Only nudge on intentional multi-touch center zone? No, users hold both flippers simultaneously.
      twoFingerNudgeArmed = false;
    }
    canvas.setPointerCapture?.(e.pointerId);
    refreshFromPointers();
  }

  function onCanvasPointerUp(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) twoFingerNudgeArmed = true;
    refreshFromPointers();
  }

  function bindHoldButton(btn, key) {
    if (!btn) return () => {};
    const down = (e) => {
      e.preventDefault();
      onUnlockAudio?.();
      btnState[key] = true;
      btn.setPointerCapture?.(e.pointerId);
      refreshFromPointers();
    };
    const up = (e) => {
      e.preventDefault();
      btnState[key] = false;
      refreshFromPointers();
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
    return () => {
      btn.removeEventListener('pointerdown', down);
      btn.removeEventListener('pointerup', up);
      btn.removeEventListener('pointercancel', up);
      btn.removeEventListener('pointerleave', up);
    };
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onCanvasPointerDown);
  canvas.addEventListener('pointerup', onCanvasPointerUp);
  canvas.addEventListener('pointercancel', onCanvasPointerUp);

  const cleanups = [
    bindHoldButton(touchLeft, 'left'),
    bindHoldButton(touchRight, 'right'),
    bindHoldButton(touchPlunger, 'plunger')
  ];

  return {
    input,
    reset() {
      keyState.left = keyState.right = keyState.plunger = false;
      btnState.left = btnState.right = btnState.plunger = false;
      activePointers.clear();
      refreshFromPointers();
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      canvas.removeEventListener('pointerup', onCanvasPointerUp);
      canvas.removeEventListener('pointercancel', onCanvasPointerUp);
      cleanups.forEach((fn) => fn());
    }
  };
}
