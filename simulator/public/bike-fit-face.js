import {captureFaceView, createFaceCanvas, drawFaceProjection, makeFaceTexture, readRiderFace, saveRiderFace} from './rider-face.js?v=0.1.0-alpha.3-outland';
import {alignFacePhoto, detectFaceFeatures, loadFaceDetector} from './rider-face-alignment.js?v=0.1.0-alpha.3-outland';

export function createBikeFitFace(panel, {onPreview, onSave, onCloseUp}) {
  const control = name => panel.querySelector('#face-' + name);
  const start = control('start');
  const remove = control('remove');
  const capture = control('capture');
  const video = control('video');
  const camera = control('camera');
  const review = control('review');
  const save = control('save');
  const cancel = control('cancel');
  const share = control('share');
  const status = control('status');
  const adjustmentInputs = ['eye-spacing', 'eye-mouth-spacing', 'vertical'].map(control);
  const adjustments = () => {
    const [eyeSpacing, eyeMouthSpacing, raise] = adjustmentInputs.map(input => input.valueAsNumber / 100);
    return {eyeSpacing, eyeMouthSpacing, raise};
  };
  let saved = readRiderFace();
  let stream, photo, draft, projectionTimer;
  let editing = false, aligning = false, cameraRequest = 0;

  function update() {
    start.hidden = editing;
    remove.hidden = share.hidden = !saved || editing;
    share.textContent = saved?.share ? 'Stop sharing face' : 'Share face with riders';
    cancel.hidden = !editing;
    camera.hidden = !editing || Boolean(draft) || aligning;
    panel.classList.toggle('face-camera-active', !camera.hidden);
    control('adjustments').hidden = !editing || aligning;
    review.hidden = !draft;
  }

  function stopCamera() {
    cameraRequest++;
    clearInterval(projectionTimer);
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    capture.disabled = true;
  }

  function reset() {
    stopCamera();
    editing = aligning = false;
    photo = draft = null;
    onPreview(saved?.texture);
    status.textContent = saved?.share ? 'Other riders can see your face while you ride online.' :
      saved ? 'Face texture saved in this browser.' : '';
    onCloseUp(false);
    update();
  }

  function startLiveProjection() {
    const captureCanvas = createFaceCanvas();
    const projection = createFaceCanvas(96);
    const redraw = () => {
      if (video.readyState < 2 || !video.videoWidth) return;
      drawFaceProjection(projection, captureFaceView(video, captureCanvas), adjustments());
      onPreview(projection);
    };
    redraw();
    projectionTimer = setInterval(redraw, 1000 / 12);
  }

  async function openCamera() {
    stopCamera();
    const request = cameraRequest;
    photo = draft = null;
    editing = true;
    update();
    status.textContent = 'Waiting for camera permission…';
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error('Use HTTPS or localhost to access the camera.');
      const granted = await navigator.mediaDevices.getUserMedia({
        audio: false, video: {facingMode: 'user', width: {ideal: 640}, height: {ideal: 480}}
      });
      if (request !== cameraRequest) {
        granted.getTracks().forEach(track => track.stop());
        return;
      }
      stream = granted;
      video.srcObject = stream;
      await video.play();
      if (request !== cameraRequest) return;
      onCloseUp(true);
      startLiveProjection();
      loadFaceDetector().catch(() => {});
      status.textContent = 'Look straight at the camera. Fit your face inside the outline and line up your eyes and lips.';
      capture.disabled = false;
      capture.focus();
    } catch (error) {
      if (request !== cameraRequest) return;
      reset();
      status.textContent = error.name === 'NotAllowedError' ? 'Camera access was denied. Allow it in your browser and try again.' :
        error.name === 'NotFoundError' ? 'No camera was found.' : error.message;
      start.focus();
    }
  }

  function commit(face) {
    try {
      saveRiderFace(face);
    } catch {
      status.textContent = 'This browser could not save the face texture.';
      return false;
    }
    saved = face;
    onSave(face);
    return true;
  }

  const readSlider = input => { panel.querySelector('#' + input.id + '-value').value = input.value + '%'; };
  start.onclick = () => {
    for (const input of adjustmentInputs) {
      input.value = input.defaultValue;
      readSlider(input);
    }
    openCamera();
  };
  for (const input of adjustmentInputs) {
    input.oninput = () => {
      readSlider(input);
      if (!draft) return;
      try {
        draft = makeFaceTexture(photo, adjustments());
        onPreview(draft);
      } catch (error) {
        status.textContent = error.message;
      }
    };
  }
  capture.onclick = async () => {
    if (!video.videoWidth || !video.videoHeight) return;
    const captured = captureFaceView(video, createFaceCanvas(384));
    stopCamera();
    const request = cameraRequest;
    aligning = true;
    update();
    status.textContent = 'Aligning eyes and lips…';
    let features = null;
    try { features = await detectFaceFeatures(captured); } catch {}
    if (request !== cameraRequest) return;
    aligning = false;
    try {
      photo = features ? alignFacePhoto(captured, features) : captured;
      draft = makeFaceTexture(photo, adjustments());
      onPreview(draft);
      update();
      status.textContent = features ? 'Eyes and lips aligned. Fine-tune, save, or retake the photo.' :
        'Use the sliders to align the photo, then save or retake it.';
      save.focus();
    } catch (error) {
      reset();
      status.textContent = error.message;
    }
  };
  control('retake').onclick = openCamera;
  save.onclick = () => {
    const revision = [...crypto.getRandomValues(new Uint8Array(12))]
      .map(byte => byte.toString(16).padStart(2, '0')).join('');
    if (!draft || !commit({texture: draft, revision, share: false})) return;
    reset();
    onCloseUp(true);
    share.focus();
  };
  cancel.onclick = () => { reset(); start.focus(); };
  remove.onclick = () => {
    if (commit(null)) {
      reset();
      status.textContent = 'Face texture removed.';
      start.focus();
    }
  };
  share.onclick = () => {
    if (!saved || !commit({...saved, share: !saved.share})) return;
    update();
    status.textContent = saved.share ? 'Other riders can see your face while you ride online.' :
      'Face texture visible only to you.';
  };
  window.addEventListener('pagehide', reset);
  reset();
  return {close: reset};
}
