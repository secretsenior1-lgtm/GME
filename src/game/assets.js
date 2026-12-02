import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { game, mapBounds, spawnAnchor, mapSurfaces, customModels, animations } from './state.js';
import { battleMap, findSafeSpawnPoint, resetSafeZone, maxAnisotropy } from './world.js';

const gltfLoader = new GLTFLoader();
const fbxLoader = new FBXLoader();

// Add exact filenames here if any texture image only exists in /berm/source/ instead of /berm/textures/
const SOURCE_TEXTURES = new Set([
  // e.g. 'ground_diff.png',
]);

const textureManager = new THREE.LoadingManager();
textureManager.setURLModifier((url) => {
  if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('http')) {
    return url;
  }
  const cleanName = url.split('/').pop().split('\\').pop();
  if (/\.(png|jpg|jpeg|webp|tga|bmp)$/i.test(cleanName)) {
    return SOURCE_TEXTURES.has(cleanName)
      ? `/berm/source/${cleanName}`
      : `/berm/textures/${cleanName}`;
  }
  return url;
});

const mapFbxLoader = new FBXLoader(textureManager);

const ASSET_CACHE_NAME = 'ff-all-assets-berm-v1';
const MAP_URL = '/berm/source/map.fbx';

const ANIM_SPECS = [
  { key: 'idle', url: '/models/animations/idle.fbx' },
  { key: 'run', url: '/models/animations/Running_joystick.fbx' },
  { key: 'sprint', url: '/models/animations/sprint.fbx' },
  { key: 'crouchIdle', url: '/models/animations/crouch_stable.fbx' },
  { key: 'crouchWalk', url: '/models/animations/crouch_walk.fbx' },
  { key: 'stableJump', url: '/models/animations/stable_jump.fbx' },
  { key: 'runningJump', url: '/models/animations/running_jump.fbx' },
  { key: 'fire', url: '/models/animations/fire.fbx' },
  { key: 'crouchFire', url: '/models/animations/crouchFire.fbx' },
  { key: 'jumpFire', url: '/models/animations/jumpFire.fbx' }
];

const CUSTOM_MODEL_SPECS = [
  { key: 'ak47', url: '/models/ak47.glb', mode: 'maxDim', targetSize: 0.92, yLift: 0.05 },
  { key: 'm1887', url: '/models/m1887.glb', mode: 'maxDim', targetSize: 0.88, yLift: 0.05 },
  { key: 'awm', url: '/models/awm.glb', mode: 'maxDim', targetSize: 1.12, yLift: 0.05 },
  { key: 'ammo', url: '/models/ammo.glb', mode: 'maxDim', targetSize: 0.52, yLift: 0.02 },
  { key: 'coins', url: '/models/coins.glb', mode: 'maxDim', targetSize: 0.42, yLift: 0.02 },
  { key: 'medkit', url: '/models/medkit.glb', mode: 'maxDim', targetSize: 0.55, yLift: 0.02 },
  { key: 'gloo_pickup', url: '/models/gloo_pickup.glb', mode: 'maxDim', targetSize: 0.5, yLift: 0.02 },
  { key: 'gloo_wall', url: '/models/gloo_wall.glb', mode: 'height', targetSize: 2.35, yLift: 0.0 }
];

async function fetchWithCache(url, onProgress) {
  let cache = null;
  if ('caches' in window) {
    try {
      cache = await caches.open(ASSET_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) return await cached.blob();
    } catch (e) { console.warn('Cache read skipped:', e); }
  }

  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);

  let blob;
  if (onProgress && resp.body) {
    const total = Number(resp.headers.get('Content-Length')) || 0;
    const reader = resp.body.getReader();
    const chunks = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      onProgress(received, total);
    }
    blob = new Blob(chunks);
  } else {
    blob = await resp.blob();
  }

  if (cache) {
    try { await cache.put(url, new Response(blob)); } catch (e) { console.warn('Cache write skipped:', e); }
  }
  return blob;
}

function normalizeModelTemplate(rawScene, mode, targetSize, yLift, isGlooWall = false) {
  const wrapper = new THREE.Group();
  rawScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawScene);
  const size = box.getSize(new THREE.Vector3());
  const refDim = mode === 'height' ? size.y : Math.max(size.x, size.y, size.z);
  const scale = refDim > 0.0001 ? targetSize / refDim : 1.0;

  rawScene.scale.setScalar(scale);
  rawScene.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(rawScene);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  rawScene.position.set(-scaledCenter.x, -scaledBox.min.y + yLift, -scaledCenter.z);

  rawScene.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = !game.mobileMode && game.ultraGraphics && !isGlooWall;
      child.receiveShadow = !game.mobileMode && game.ultraGraphics;
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          if (m.map) {
            m.map.anisotropy = maxAnisotropy;
            m.map.needsUpdate = true;
          }
        });
      }
      if (isGlooWall) { child.userData.isObstacle = true; child.userData.isGloo = true; }
    }
  });

  wrapper.add(rawScene);
  return wrapper;
}

function registerMapObject(object) {
  mapSurfaces.length = 0;
  battleMap.clear();
  if (window.__zoneWallMesh) battleMap.add(window.__zoneWallMesh);

  object.updateMatrixWorld(true);
  const preBox = new THREE.Box3().setFromObject(object);
  const preSize = preBox.getSize(new THREE.Vector3());
  const maxSpan = Math.max(preSize.x, preSize.z);
  const unitScale = maxSpan > 1200 ? 0.01 : maxSpan > 450 ? 0.05 : 1.0;

  object.scale.setScalar(unitScale);
  object.position.set(0, 0, 0);
  object.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(object);
  const center = rawBox.getCenter(new THREE.Vector3());
  object.position.set(-center.x, -rawBox.min.y, -center.z);
  object.updateMatrixWorld(true);

  let largestMesh = null;
  let largestArea = 0;

  object.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = false;
      child.receiveShadow = !game.mobileMode && game.ultraGraphics;
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          if (m.color) m.color.offsetHSL(0, 0.18, 0.03);
          if (m.map) {
            m.map.anisotropy = maxAnisotropy;
            m.map.needsUpdate = true;
          }
        });
      }
      mapSurfaces.push(child);

      const mBox = new THREE.Box3().setFromObject(child);
      const mSize = mBox.getSize(new THREE.Vector3());
      const area = mSize.x * mSize.z;
      if (area > largestArea) {
        largestArea = area;
        largestMesh = child;
      }
    }
  });

  battleMap.add(object);

  const box = new THREE.Box3().setFromObject(object);
  if (isFinite(box.min.x) && (box.max.x - box.min.x) > 10) {
    const margin = 3.5;
    mapBounds.minX = box.min.x + margin;
    mapBounds.maxX = box.max.x - margin;
    mapBounds.minY = box.min.y;
    mapBounds.maxY = box.max.y;
    mapBounds.minZ = box.min.z + margin;
    mapBounds.maxZ = box.max.z - margin;
  }

  if (largestMesh) {
    const tBox = new THREE.Box3().setFromObject(largestMesh);
    const tCenter = tBox.getCenter(new THREE.Vector3());
    spawnAnchor.copy(findSafeSpawnPoint(tCenter.x, tCenter.z));
  } else {
    spawnAnchor.copy(findSafeSpawnPoint(0, 0));
  }

  resetSafeZone();
}

function loadMapFbxFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const blobUrl = URL.createObjectURL(blob);
    mapFbxLoader.load(
      blobUrl,
      (fbx) => {
        URL.revokeObjectURL(blobUrl);
        registerMapObject(fbx);
        resolve();
      },
      undefined,
      (err) => {
        URL.revokeObjectURL(blobUrl);
        reject(err);
      }
    );
  });
}

function parseFbxBlob(blob) {
  return new Promise((resolve, reject) => {
    const blobUrl = URL.createObjectURL(blob);
    fbxLoader.load(
      blobUrl,
      (fbx) => { URL.revokeObjectURL(blobUrl); resolve(fbx); },
      undefined,
      (err) => { URL.revokeObjectURL(blobUrl); reject(err); }
    );
  });
}

function parseGlbBlob(blob) {
  return new Promise((resolve, reject) => {
    const blobUrl = URL.createObjectURL(blob);
    gltfLoader.load(
      blobUrl,
      (gltf) => { URL.revokeObjectURL(blobUrl); resolve(gltf); },
      undefined,
      (err) => { URL.revokeObjectURL(blobUrl); reject(err); }
    );
  });
}

export function buildRealisticLootModel(def) {
  const modelKey = def.type === 'gun'
    ? (def.weaponIdx === 0 ? 'ak47' : def.weaponIdx === 1 ? 'm1887' : 'awm')
    : def.type === 'ammo' ? 'ammo'
    : def.type === 'coin' ? 'coins'
    : def.type === 'medkit' ? 'medkit'
    : def.type === 'gloo' ? 'gloo_pickup'
    : null;

  if (modelKey && customModels[modelKey]) return customModels[modelKey].clone(true);

  const g = new THREE.Group();
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e242b, metalness: 0.8, roughness: 0.3 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 0.7 });

  if (def.type === 'gun' && def.weaponIdx === 0) {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.08), darkMetal);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.45, 8), darkMetal);
    barrel.rotation.z = Math.PI / 2; barrel.position.set(0.45, 0.02, 0);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.07), woodMat);
    stock.position.set(-0.4, -0.04, 0); stock.rotation.z = 0.15;
    g.add(receiver, barrel, stock);
  } else if (def.type === 'gun' && def.weaponIdx === 1) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.09), darkMetal);
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.52, 8), darkMetal);
    b1.rotation.z = Math.PI / 2; b1.position.set(0.36, 0.03, 0.022);
    g.add(body, b1);
  } else if (def.type === 'gun' && def.weaponIdx === 2) {
    const olive = new THREE.MeshStandardMaterial({ color: 0x2e5e32, roughness: 0.55 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.13, 0.09), olive);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.65, 8), darkMetal);
    barrel.rotation.z = Math.PI / 2; barrel.position.set(0.62, 0.03, 0);
    g.add(body, barrel);
  } else if (def.type === 'medkit') {
    const caseMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.38), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444 });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.07), redMat); c1.position.y = 0.12;
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.22), redMat); c2.position.y = 0.12;
    g.add(caseMesh, c1, c2);
  } else if (def.type === 'ammo') {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.32), new THREE.MeshStandardMaterial({ color: 0x2f4f38 })));
  } else if (def.type === 'gloo') {
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7 })));
  } else {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 16), new THREE.MeshStandardMaterial({ color: 0xffd600, metalness: 0.9 })));
  }
  return g;
}

export function buildTacticalGlooWallModel() {
  if (customModels.gloo_wall) {
    const clone = customModels.gloo_wall.clone(true);
    clone.traverse((child) => { if (child.isMesh) { child.userData.isObstacle = true; child.userData.isGloo = true; } });
    return clone;
  }
  const group = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(1.85, 1.95, 2.35, 18, 1, true, Math.PI - 1.12, 2.24),
    new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x0891b2, emissiveIntensity: 0.48, side: THREE.DoubleSide })
  );
  core.position.y = 1.18; core.userData = { isObstacle: true, isGloo: true };
  group.add(core);
  return group;
}

export function initAssetSystem({ onCharacterReady, onAllReady }) {
  const mapDownloadBox = document.getElementById('mapDownloadBox');
  const downloadMapBtn = document.getElementById('downloadMapBtn');
  const mapProgressFill = document.getElementById('mapProgressFill');
  const mapProgressText = document.getElementById('mapProgressText');
  const startMatchBtn = document.getElementById('startMatchBtn');

  async function downloadAllAssetsAndBuild() {
    if (game.allAssetsReady) return;
    downloadMapBtn.disabled = true;
    mapDownloadBox.style.display = 'flex';

    const totalSteps = 1 + ANIM_SPECS.length + CUSTOM_MODEL_SPECS.length;
    let completedSteps = 0;

    const setProgress = (label, subPct = 0) => {
      const overall = Math.min(100, Math.round(((completedSteps + subPct) / totalSteps) * 100));
      mapProgressFill.style.width = `${overall}%`;
      mapProgressText.textContent = `${label} (${overall}%)`;
    };

    try {
      setProgress('Downloading Berm Map');
      const mapBlob = await fetchWithCache(MAP_URL, (rec, tot) => {
        setProgress('Downloading Berm Map', tot > 0 ? rec / tot : 0.5);
      });
      setProgress('Building 3D Map', 0.9);
      await loadMapFbxFromBlob(mapBlob);
      completedSteps++;

      let baseCharacterFbx = null;
      for (const spec of ANIM_SPECS) {
        setProgress(`Loading ${spec.key}`);
        try {
          const blob = await fetchWithCache(spec.url);
          const fbx = await parseFbxBlob(blob);
          if (fbx.animations && fbx.animations.length > 0) animations[spec.key] = fbx.animations[0];
          if (!baseCharacterFbx && spec.key === 'idle') {
            let hasMesh = false;
            fbx.traverse((c) => { if (c.isMesh) hasMesh = true; });
            if (hasMesh) baseCharacterFbx = fbx;
          }
        } catch (e) { console.warn(`Animation ${spec.url} skipped:`, e); }
        completedSteps++;
      }

      if (!baseCharacterFbx) {
        for (const key of Object.keys(animations)) {
          if (animations[key]) break;
        }
      }
      if (baseCharacterFbx && onCharacterReady) onCharacterReady(baseCharacterFbx);

      for (const spec of CUSTOM_MODEL_SPECS) {
        setProgress(`Loading ${spec.key}`);
        try {
          const blob = await fetchWithCache(spec.url);
          const gltf = await parseGlbBlob(blob);
          customModels[spec.key] = normalizeModelTemplate(
            gltf.scene, spec.mode, spec.targetSize, spec.yLift, spec.key === 'gloo_wall'
          );
        } catch (e) { console.warn(`Optional model ${spec.url} skipped:`, e); }
        completedSteps++;
      }

      if (onAllReady) onAllReady();
      localStorage.setItem('ff_assets_cached_berm_v1', '1');
      game.allAssetsReady = true;
      mapProgressFill.style.width = '100%';
      mapProgressText.textContent = 'All Assets Ready!';
      downloadMapBtn.style.display = 'none';
      startMatchBtn.textContent = 'START';
      startMatchBtn.disabled = false;
      startMatchBtn.classList.add('start-ready');
      setTimeout(() => { mapDownloadBox.style.display = 'none'; }, 800);
    } catch (err) {
      console.error('Asset download failed:', err);
      mapProgressText.textContent = 'Download failed. Tap to retry.';
      downloadMapBtn.style.display = 'block';
      downloadMapBtn.disabled = false;
    }
  }

  startMatchBtn.disabled = true;
  startMatchBtn.classList.remove('start-ready');

  const alreadyCached = localStorage.getItem('ff_assets_cached_berm_v1') === '1';
  if (alreadyCached || !game.mobileMode) {
    startMatchBtn.textContent = 'LOADING...';
    downloadMapBtn.style.display = 'none';
    downloadAllAssetsAndBuild();
  } else {
    mapDownloadBox.style.display = 'flex';
    mapProgressText.textContent = 'Download All Assets to Start Match';
    downloadMapBtn.textContent = '⬇ DOWNLOAD ALL ASSETS';
    downloadMapBtn.style.display = 'block';
    downloadMapBtn.addEventListener('click', downloadAllAssetsAndBuild);
  }
}