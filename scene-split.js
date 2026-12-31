// Keep native keyboard controls. Handle pointers on the frame, because
// a range input otherwise jumps on first contact, before Safari starts a pan.
function bindSceneSplit(slider, update, onDrag) {
  const frame = slider.closest('.scene-frame');
  let pointer = null;
  function move(event) {
    if (pointer?.id !== event.pointerId) return;
    if (!pointer.active) {
      if (event.pointerType === 'touch') {
        const dx = Math.abs(event.clientX - pointer.x);
        const dy = Math.abs(event.clientY - pointer.y);
        if (Math.max(dx, dy) < 8) {
          if (event.type !== 'pointerup') return;
        } else if (dy > dx) {
          pointer = null;
          return;
        }
      }
      pointer.active = true;
      onDrag?.(true);
    }
    const rect = frame.getBoundingClientRect();
    slider.value = String(100 * (event.clientX - rect.left) / rect.width);
    update(slider.valueAsNumber);
  }
  frame.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    pointer = {id: event.pointerId, x: event.clientX, y: event.clientY, active: false};
    frame.setPointerCapture(event.pointerId);
    if (event.pointerType !== 'touch') {
      slider.focus({preventScroll: true});
      move(event);
    }
  });
  frame.addEventListener('pointermove', move);
  frame.addEventListener('pointerup', move);
  frame.addEventListener('lostpointercapture', event => {
    if (pointer?.id !== event.pointerId) return;
    if (pointer.active) onDrag?.(false);
    pointer = null;
  });
  slider.addEventListener('input', () => update(slider.valueAsNumber));
}
