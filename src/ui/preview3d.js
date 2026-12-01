import * as THREE from 'three';
import { buildCharacter } from '../main.js'; // We will export this from main.js next

export function create3DPreview(canvas, type, options = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10182a);

  // Setup Camera
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10);
  camera.position.set(0, 1.5, 3.5);
  camera.lookAt(0, 1.2, 0);

  // Setup Renderer
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Lights
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.2);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffffff, 1.5);
  dir.position.set(2, 5, 3);
  dir.castShadow = true;
  dir.shadow.mapSize.width = 512; dir.shadow.mapSize.height = 512;
  scene.add(dir);

  // Floor
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(2, 16),
    new THREE.MeshStandardMaterial({ color: 0x1b2235, roughness: 0.8 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  let modelGroup;
  if (type === 'character') {
    // Reusing your existing character builder from main.js
    const char = buildCharacter(options.color || 0x1e88e5);
    modelGroup = char.group;
    modelGroup.scale.set(1.2, 1.2, 1.2);
  } else if (type === 'weapon') {
    // Simple procedural gun preview
    modelGroup = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: options.color || 0x222222, metalness: 0.8, roughness: 0.3 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.15, 0.8), mat);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.12), mat); mag.position.set(0, -0.2, 0);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 8), mat); scope.rotation.x = Math.PI/2; scope.position.set(0, 0.15, -0.1);
    modelGroup.add(body, mag, scope);
    modelGroup.position.y = 1.2;
    modelGroup.rotation.x = 0.2;
  }
  scene.add(modelGroup);

  // Resize handler (for full screen changes)
  const resizeObserver = new ResizeObserver(() => {
    if (canvas.clientWidth && canvas.clientHeight) {
      camera.aspect = canvas.clientWidth / canvas.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    }
  });
  resizeObserver.observe(canvas);

  // Animation loop
  function animate() {
    if (!canvas.isConnected) return; // Stop if card is removed
    requestAnimationFrame(animate);
    if (modelGroup) modelGroup.rotation.y += 0.01;
    renderer.render(scene, camera);
  }
  animate();
}