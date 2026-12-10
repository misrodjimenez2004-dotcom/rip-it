import { inspectionSpectrum } from './foil-spectrum.js';
import { paintInspectionFace, CARD_HEIGHT, CARD_WIDTH } from './card-view.js';

export function perspectiveCard(scene, record, worldX, worldY, width, onTilt, onClose) {
  const rig = document.createElement('div');
  rig.className = 'inspection-rig';
  rig.setAttribute('aria-label', 'Drag to tilt the card');
  const face = inspectionFace(scene, record);
  rig.append(face);
  if (onClose) {
    const close = document.createElement('button');
    close.className = 'game-button raw-inspection-close';
    close.type = 'button';
    close.textContent = 'PUT CARD BACK';
    close.addEventListener('pointerdown', event => event.stopPropagation());
    close.addEventListener('click', onClose);
    rig.append(close);
  }
  scene.game.canvas.parentElement.append(rig);

  function layout() {
    const bounds = scene.game.canvas.getBoundingClientRect();
    const parent = rig.parentElement.getBoundingClientRect();
    const scale = bounds.height / scene.scale.gameSize.height;
    const pixels = width * scale;
    rig.style.width = pixels + 'px';
    rig.style.height = pixels * CARD_HEIGHT / CARD_WIDTH + 'px';
    rig.style.left = bounds.left - parent.left + (worldX() - scene.cameras.main.scrollX) * scale + 'px';
    rig.style.top = bounds.top - parent.top + worldY() * scale + 'px';
    rig.style.perspective = pixels * 2.8 + 'px';
  }

  const resize = new ResizeObserver(layout);
  resize.observe(scene.game.canvas);
  scene.scale.on('resize', layout);
  layout();

  enableCardTilt(rig, face, onTilt);

  return () => {
    scene.scale.off('resize', layout);
    resize.disconnect();
    rig.remove();
  };
}

export function inspectionFace(scene, record) {
  const face = document.createElement('div');
  face.className = 'inspection-face';
  const surface = document.createElement('canvas');
  surface.setAttribute('aria-hidden', 'true');
  paintInspectionFace(scene, surface, record);
  face.append(surface);
  if (record.foil) {
    const reflection = document.createElement('span');
    reflection.className = 'inspection-foil';
    reflection.style.setProperty('--spectral-stops', inspectionSpectrum);
    const stamp = document.createElement('span');
    stamp.className = 'inspection-foil-stamp';
    stamp.textContent = 'FOIL';
    face.append(reflection, stamp);
  }
  return face;
}

export function enableCardTilt(rig, face, onTilt) {
  let drag;
  function angles(pitch, yaw) {
    face.style.transform = 'rotateX(' + pitch + 'deg) rotateY(' + yaw + 'deg)';
    face.style.setProperty('--light-x', (yaw * 1.17) + 'px');
    face.style.setProperty('--light-y', (-pitch * 1.2) + 'px');
    face.style.setProperty('--light-angle', (122 + yaw * 0.46 - pitch * 0.31) + 'deg');
  }
  rig.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    rig.setPointerCapture(event.pointerId);
    rig.classList.add('grabbing');
  });
  rig.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const range = Math.max(28, rig.clientWidth * 0.43);
    const angle = distance => 57 * Math.tanh(distance / range);
    const pitch = -angle(event.clientY - drag.y);
    const yaw = angle(event.clientX - drag.x);
    angles(pitch, yaw);
    if (Math.hypot(pitch, yaw) > 8) drag.tilted = true;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    rig.addEventListener(type, event => {
      if (drag?.id !== event.pointerId) return;
      if (drag.tilted && type === 'pointerup') onTilt?.();
      drag = null;
      rig.classList.remove('grabbing');
      angles(0, 0);
    });
  }

}
