import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {createRiderPreviewStage} from './rider-preview-stage.js?v=ride-balance1';

export async function createBikeFitPreview(stage) {
  const {bike, renderer, camera, scene} = await createRiderPreviewStage(stage);
  camera.position.set(3.15, 1.29, -.28);
  const wideTarget = new THREE.Vector3(0, .86, 0);
  const target = wideTarget.clone();
  const wideOrbit = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
  const orbit = wideOrbit.clone();
  const head = bike.cyclist?.bones.get(42);
  const faceTarget = new THREE.Vector3();
  const minRadius = .31;
  const faceRadius = .59;
  let closeUp = false;
  stage.tabIndex = 0;
  stage.setAttribute('aria-label', 'Bike preview. Drag or use arrow keys to rotate. Scroll or use plus and minus to zoom.');
  const hint = document.createElement('span');
  hint.className = 'bike-fit-orbit-hint';
  hint.textContent = 'Drag to rotate · Scroll to zoom';
  hint.setAttribute('aria-hidden', 'true');
  stage.append(hint);
  const position = new THREE.Vector3();
  let lastWidth, lastHeight;
  function render() {
    const {clientWidth: width, clientHeight: height} = stage;
    if (!width || !height) return;
    bike.update(position, 0, 0, 0, 0, 0, true, 0, false);
    target.copy(wideTarget);
    if (head) {
      head.localToWorld(faceTarget.set(0, .014, -.085));
      const focus = 1 - THREE.MathUtils.smoothstep(orbit.radius, 1.2, wideOrbit.radius);
      target.lerp(faceTarget, focus);
    }
    camera.position.setFromSpherical(orbit).add(target);
    camera.lookAt(target);
    if (width !== lastWidth || height !== lastHeight) {
      lastWidth = width;
      lastHeight = height;
      camera.aspect = width / height;
      camera.zoom = Math.min(1, camera.aspect);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }
    renderer.render(scene, camera);
  }
  function rotate(horizontal, vertical) {
    orbit.theta -= horizontal;
    orbit.phi = THREE.MathUtils.clamp(orbit.phi - vertical, .6, 1.8);
    render();
  }
  function zoom(delta) {
    orbit.radius = THREE.MathUtils.clamp(orbit.radius * Math.exp(delta), minRadius, wideOrbit.radius);
    render();
  }
  stage.addEventListener('wheel', event => {
    if (event.ctrlKey || event.deltaY === 0) return;
    event.preventDefault();
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
    zoom(THREE.MathUtils.clamp(event.deltaY * units * .0015, -.4, .4));
  }, {passive: false});
  let drag;
  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || drag) return;
    stage.focus({preventScroll: true});
    stage.setPointerCapture(event.pointerId);
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
  });
  stage.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    rotate((event.clientX - drag.x) * .008, (event.clientY - drag.y) * .008);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  stage.addEventListener('lostpointercapture', () => { drag = null; });
  const steps = new Map([
    ['ArrowLeft', [-.15, 0]], ['ArrowRight', [.15, 0]],
    ['ArrowUp', [0, -.1]], ['ArrowDown', [0, .1]]
  ]);
  stage.addEventListener('keydown', event => {
    if (['+', '=', '-'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      zoom(event.key === '-' ? .18 : -.18);
      return;
    }
    const step = steps.get(event.key);
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    rotate(...step);
  });
  new ResizeObserver(render).observe(stage);
  if (bike.cyclist) bike.cyclist.face.onChange = render;
  return (aero,paint,face,showFace = false) => {
    bike.aero = aero;
    bike.setPaint(paint);
    bike.cyclist?.face.set(face);
    if (showFace !== closeUp) {
      closeUp = showFace;
      if (closeUp) orbit.set(faceRadius, 1.68, 3.02);
      else orbit.copy(wideOrbit);
    }
    render();
  };
}
