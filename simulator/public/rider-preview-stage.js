import * as THREE from './vendor/three.module.js?v=0.1.0-alpha.3-outland';
import {Bicycle} from './bicycle.js?v=ride-balance1';

export async function createRiderPreviewStage(stage, fit) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#9bb3a3');
  scene.add(new THREE.HemisphereLight('#fffaf0', '#59685c', 2.1));
  const sun = new THREE.DirectionalLight('#fff9ec', 2.6);
  sun.position.set(3, 5, -4);
  scene.add(sun);
  const renderer = new THREE.WebGLRenderer({antialias: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  stage.append(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(40, 1, .03, 40);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({color: '#697f65'}));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.025;
  scene.add(floor);
  const bike = new Bicycle(scene, renderer);
  try {
    await bike.load(fit,{studioReflections:true,instantAppearance:true});
  } catch (error) {
    bike.dispose();
    floor.geometry.dispose();
    floor.material.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    throw error;
  }
  return {bike, renderer, camera, scene};
}
