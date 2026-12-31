import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {createRiderPreviewStage} from './rider-preview-stage.js?v=ride-balance1';

import {createRiderOutfit} from './rider-outfit.js?v=0.1.0-alpha.3-outland';
import {attachHelmet, positionHelmet, foreverRiderFit} from './rider-fit.js?v=0.1.0-alpha.3-outland';

export async function showRiderPreview() {
  const stage = document.querySelector('#rider-stage');
  const {bike, renderer, camera, scene} = await createRiderPreviewStage(stage, null);
  const helmetMount = attachHelmet(bike.cyclist.bones.get(42));
  const outfit = createRiderOutfit(bike.cyclist.root);
  const handSettings = {};
  const view = document.querySelector('#rider-view'), compare = document.querySelector('#rider-compare');
  const steer = document.querySelector('#rider-steer');
  const fit = document.querySelector('#helmet-fit');
  const size = document.querySelector('#helmet-size');
  const height = document.querySelector('#helmet-height');
  const forward = document.querySelector('#helmet-forward');
  const headTilt = document.querySelector('#head-tilt');
  const helmetTilt = document.querySelector('#helmet-tilt');
  const handFit = document.querySelector('#hand-fit');
  const handControls = [...handFit.querySelectorAll('input')];
  const fitControls = [...fit.querySelectorAll('input'), ...handControls];
  const save = document.querySelector('#save-rider-fit');
  const saveStatus = document.querySelector('#save-rider-status');
  const savedControls = [steer, ...fitControls];
  const gameValues = {
    'helmet-size': foreverRiderFit.size,
    'helmet-height': foreverRiderFit.height,
    'helmet-forward': foreverRiderFit.forward,
    'head-tilt': foreverRiderFit.headTilt,
    'helmet-tilt': foreverRiderFit.helmetTilt,
    ...Object.fromEntries(Object.entries(foreverRiderFit.hands).map(([axis, value]) => ['hand-' + axis, value]))
  };
  for (const control of fitControls) control.defaultValue = control.value = gameValues[control.id];
  const storageKey = 'wow-bike-forever-rider-fit';
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    for (const control of savedControls) {
      const value = saved?.[control.id];
      if (Number.isFinite(value)) control.value = value;
    }
  } catch {
    // The preview still works when browser storage is unavailable.
  }
  save.addEventListener('click', () => {
    saveStatus.hidden = false;
    try {
      const fitValues = Object.fromEntries(savedControls.map(control => [control.id, control.valueAsNumber]));
      localStorage.setItem(storageKey, JSON.stringify(fitValues));
      saveStatus.textContent = 'Fit saved in this browser.';
    } catch {
      saveStatus.textContent = 'Browser storage is unavailable. Fit could not be saved.';
    }
  });
  const cameras = {
    rider: [[1.55, 1.48, -2.55], [0, .83, -.13]],
    helmet: [[.55, 1.65, -.9], [0, 1.54, -.2]],
    jersey: [[.06, 2.22, 1.12], [0, 1.26, .12]],
    grip: [[.20, 1.62, -1.05], [0, .98, -.43]]
  };
  function render() {
    const proposed = compare.value === 'proposed';
    helmetMount.visible = proposed;
    fit.disabled = handFit.disabled = save.disabled = !proposed;
    for (const slider of handControls) handSettings[slider.id.slice(5)] = Number(slider.value);
    const riderFit = {
      size: size.valueAsNumber, height: height.valueAsNumber, forward: forward.valueAsNumber,
      headTilt: headTilt.valueAsNumber, helmetTilt: helmetTilt.valueAsNumber, hands: handSettings
    };
    positionHelmet(helmetMount, riderFit);
    bike.cyclist.fit = proposed ? riderFit : null;
    for (const slider of fitControls) {
      const value = Number(slider.value);
      const suffix = slider.dataset.unit === 'mm' ? ' mm' : slider.dataset.unit;
      const label = (slider !== size && value > 0 ? '+' : '') + value + suffix;
      slider.closest('fieldset').querySelector(`output[for="${slider.id}"]`).value = label;
      slider.setAttribute('aria-valuetext', label);
    }
    for (const [mesh, materials] of outfit) mesh.material = proposed ? materials.proposed : materials.original;
    bike.root.visible = true;
    bike.steering.quaternion.setFromAxisAngle(bike.steeringAxis, Number(steer.value) * Math.PI / 180);
    bike.cyclist.update();
    const [position, target] = cameras[view.value];
    camera.zoom = view.value === 'grip' ? Math.min(.85, camera.aspect) : Math.min(1, 1.15 * camera.aspect);
    camera.updateProjectionMatrix();
    camera.position.set(...position);
    camera.lookAt(...target);
    renderer.render(scene, camera);
  }
  const helmetDetails = document.querySelector('#helmet-controls');
  const handDetails = document.querySelector('#hand-controls');
  view.addEventListener('input', () => {
    if (view.value === 'helmet' || view.value === 'grip') {
      helmetDetails.open = view.value === 'helmet';
      handDetails.open = view.value === 'grip';
    }
  });
  for (const control of savedControls) control.addEventListener('input', () => { saveStatus.hidden = true; });
  for (const control of [view, compare, ...savedControls]) control.addEventListener('input', render);
  for (const group of [fit, handFit]) {
    group.querySelector('button').addEventListener('click', () => {
      for (const slider of group.querySelectorAll('input')) slider.value = slider.defaultValue;
      saveStatus.hidden = true;
      render();
    });
  }
  new ResizeObserver(() => {
    camera.aspect = stage.clientWidth / stage.clientHeight;
    renderer.setSize(stage.clientWidth, stage.clientHeight);
    render();
  }).observe(stage);
  document.querySelector('#rider-status').textContent = 'Turn the bars to inspect the grip at different steering angles.';
  render();
}
