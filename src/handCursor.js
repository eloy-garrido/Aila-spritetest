// Hand cursor: uses the system "drag" hands so touching Aila feels natural.
//   over Aila (head, cheeks, butterfly, body) -> open hand  (cursor: grab)
//   while the button is held on her           -> closed hand (cursor: grabbing)
//   anywhere else on the canvas               -> normal arrow
//   pivot edit mode                           -> crosshair

export class HandCursor {
  constructor(rig, canvas) {
    this.rig = rig;
    this.canvas = canvas;
    this.pressing = false;
    this.overAila = false;
    this._bind();
  }

  _bind() {
    window.addEventListener('pointermove', (e) => {
      if (e.target !== this.canvas && !this.pressing) return;
      const pt = this.rig._clientToModel(e.clientX, e.clientY);
      this.overAila = !!this.rig.getInteractionZone(pt);
      this._apply();
    });

    // Registered after the rig's own listener
    this.canvas.addEventListener('pointerdown', (e) => {
      const pt = this.rig._clientToModel(e.clientX, e.clientY);
      this.overAila = !!this.rig.getInteractionZone(pt);
      this.pressing = this.overAila;
      this._apply();
    });

    const release = () => {
      this.pressing = false;
      this._apply();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
  }

  _apply() {
    let cursor = '';
    if (this.rig.pivotEditMode) cursor = 'crosshair';
    else if (this.pressing) cursor = 'grabbing';
    else if (this.overAila) cursor = 'grab';
    if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
  }
}
