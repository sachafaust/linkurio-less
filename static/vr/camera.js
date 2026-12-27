// Screenshots: what the wearer sees, as one flat picture. The scene is drawn once more from where the head is, into a
// target of its own, so the picture in the headset is never touched. The horizon is level however the head is held.
import * as THREE from 'three';
import { frameOf, FRAMED, upright } from './panels/shot.js';

export const FOV = 60; // degrees from top to bottom, about what a headset takes in
/** The same direction without the tilt of the head to a side. */
export function level(q, out = new THREE.Quaternion()) { const e = new THREE.Euler().setFromQuaternion(q, 'YXZ'); return out.setFromEuler(e.set(e.x, e.y, 0, 'YXZ')); }

export function createCamera({ renderer, scene }) {
  const eye = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.05, 60);
  /** What the eye at `pos` sees through a window in the world { at (its middle), right, up, w, h }, whether it stands straight in front of it or not. */
  function lookThrough(pos, { at, right, up, w, h }) {
    const back = new THREE.Vector3().crossVectors(right, up), to = new THREE.Vector3().subVectors(at, pos), far = Math.max(0.01, -to.dot(back)), k = eye.near / far, x = to.dot(right), y = to.dot(up);
    eye.position.copy(pos); eye.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, back)); eye.updateMatrixWorld(true);
    eye.projectionMatrix.makePerspective((x - w / 2) * k, (x + w / 2) * k, (y + h / 2) * k, (y - h / 2) * k, eye.near, eye.far, eye.coordinateSystem); eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
  }
  /** Call it right after the frame was drawn. hide: objects that are not to be in the picture. through: only what is seen through that window. Gives a canvas, a moment later. */
  async function take({ pos, quat, aspect, fov = FOV, hide = [], through = null }) {
    const { w, h } = through ? frameOf(through.w / through.h, FRAMED) : frameOf(aspect), target = new THREE.WebGLRenderTarget(w, h, { samples: 4 }), before = renderer.getRenderTarget(), xr = renderer.xr.enabled, away = hide.filter(o => o?.visible), pixels = new Uint8Array(w * h * 4);
    target.texture.colorSpace = THREE.SRGBColorSpace; target.texture.internalFormat = 'RGBA8'; target.isXRRenderTarget = true; // three.js writes the colours of the screen only into such a target. Both halves of it need the same format, or the smooth one is never copied to the one that is read
    if (through) lookThrough(pos, through); else { eye.fov = fov; eye.aspect = w / h; eye.updateProjectionMatrix(); eye.position.copy(pos); level(quat, eye.quaternion); eye.updateMatrixWorld(true); }
    try {
      let read; try { for (const o of away) o.visible = false; renderer.xr.enabled = false; renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, eye); read = renderer.readRenderTargetPixelsAsync(target, 0, 0, w, h, pixels); } finally { for (const o of away) o.visible = true; renderer.xr.enabled = xr; renderer.setRenderTarget(before); }
      await read;
    } finally { target.dispose(); }
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d'); if (!g) throw new Error('No room for a picture'); g.putImageData(new ImageData(upright(pixels, w, h), w, h), 0, 0); return c;
  }
  return { take };
}
