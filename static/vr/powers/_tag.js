// Small words that float in the graph beside what a power shows, and how to turn something there to the wearer.
// All of it is in the space of the graph, so it goes with the graph in the same frame.
const FONT = 'GXRoboto, Roboto, system-ui, sans-serif', DEG = Math.PI / 180;

/** Right, up and forward of a card that faces the head and stays level, in the space of the graph. update() once per frame. */
export function createFacing(kit) {
  const { THREE } = kit, head = new THREE.Vector3(), up = new THREE.Vector3(), r = new THREE.Vector3(), u = new THREE.Vector3(), f = new THREE.Vector3(), m = new THREE.Matrix4();
  return { head, r, u, f,
    update() { m.copy(kit.graph.matrixWorld).invert(); head.copy(kit.head.pos).applyMatrix4(m); up.set(0, 1, 0).transformDirection(m); },
    at(p) { f.copy(head).sub(p); const d = f.length() || 1e-6; f.divideScalar(d); r.crossVectors(up, f); if (r.length() < 0.02) r.set(1, 0, 0); r.normalize(); u.crossVectors(f, r); return d; },
  };
}

/** A pill with a word, as high as `deg` degrees of the view. */
export function createTag(kit, text, { edge = '#2dd4bf', deg = 2.1 } = {}) {
  const { THREE } = kit, dark = kit.theme !== 'light', cv = document.createElement('canvas'), g = cv.getContext('2d'), font = `500 44px ${FONT}`, m = new THREE.Matrix4();
  g.font = font; cv.width = Math.ceil(g.measureText(text).width) + 60; cv.height = 76; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.beginPath(); g.roundRect(3, 3, cv.width - 6, 70, 35); g.fillStyle = dark ? '#121418' : '#ffffff'; g.fill(); g.strokeStyle = edge; g.lineWidth = 4; g.stroke(); g.fillStyle = dark ? '#f0f0f0' : '#303030'; g.fillText(text, cv.width / 2, 41);
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(cv.width / 76, 1), new THREE.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); mesh.renderOrder = 6; mesh.frustumCulled = false; mesh.raycast = () => {}; kit.graph.add(mesh);
  return { mesh, text, /** Half its width and height, as tangents. */ half: [cv.width / 76 * deg * DEG / 2, deg * DEG / 2],
    /** p: a place in the graph. */ place(face, p) { const d = face.at(p); mesh.position.copy(p); mesh.quaternion.setFromRotationMatrix(m.makeBasis(face.r, face.u, face.f)); mesh.scale.setScalar(d * deg * DEG); },
    dispose() { mesh.removeFromParent(); map.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); } };
}
