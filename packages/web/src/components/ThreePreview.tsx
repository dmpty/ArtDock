import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { Box, Grid3X3, Pause, Play, RotateCcw, Sun } from 'lucide-react';
import { SUPPORTED_3D_EXTS } from '../utils/previewFormats';

interface ThreePreviewProps {
  url: string;
  ext: string;
  compact?: boolean;
}

export function ThreePreview({ url, ext, compact = false }: ThreePreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [showGrid, setShowGrid] = useState(!compact);
  const [brightLight, setBrightLight] = useState(false);
  const [stats, setStats] = useState<{ meshes: number; triangles: number } | null>(null);
  const [animNames, setAnimNames] = useState<string[]>([]);
  const [playingAnim, setPlayingAnim] = useState(true);

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rootObjectRef = useRef<THREE.Object3D | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const dirLightRef = useRef<THREE.DirectionalLight | null>(null);
  const ambLightRef = useRef<THREE.AmbientLight | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const playingRef = useRef(true);

  useEffect(() => {
    playingRef.current = playingAnim;
  }, [playingAnim]);

  useEffect(() => {
    if (gridRef.current) gridRef.current.visible = showGrid;
  }, [showGrid]);

  useEffect(() => {
    if (dirLightRef.current) dirLightRef.current.intensity = brightLight ? 3.2 : 1.8;
    if (ambLightRef.current) ambLightRef.current.intensity = brightLight ? 1.5 : 0.75;
  }, [brightLight]);

  useEffect(() => {
    if (!rootObjectRef.current) return;
    rootObjectRef.current.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && 'wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = wireframe;
          }
        }
      }
    });
  }, [wireframe]);

  useEffect(() => {
    const lower = ext.toLowerCase();
    if (!SUPPORTED_3D_EXTS.has(lower)) {
      setLoading(false);
      const formats = Array.from(SUPPORTED_3D_EXTS, (value) => value.slice(1).toUpperCase()).join(' / ');
      setError(`当前浏览器 WebGL 暂不支持直接渲染 ${ext.toUpperCase()} 格式（支持 ${formats}）`);
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    setLoading(true);
    setError(null);
    setStats(null);
    setAnimNames([]);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f0d1c');

    const width = Math.max(container.clientWidth, 240);
    const height = Math.max(container.clientHeight, 200);

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 5000);
    camera.position.set(3, 2.2, 3.8);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controlsRef.current = controls;

    const amb = new THREE.AmbientLight(0xffffff, 0.75);
    scene.add(amb);
    ambLightRef.current = amb;

    const dir = new THREE.DirectionalLight(0xffffff, 1.8);
    dir.position.set(6, 10, 8);
    scene.add(dir);
    dirLightRef.current = dir;

    const rim = new THREE.DirectionalLight(0x9578ff, 0.8);
    rim.position.set(-6, 4, -6);
    scene.add(rim);

    const grid = new THREE.GridHelper(10, 20, 0x3a3656, 0x221f36);
    grid.visible = showGrid;
    scene.add(grid);
    gridRef.current = grid;

    let disposed = false;
    let rafId = 0;
    const clock = new THREE.Clock();

    const fitObject = (obj: THREE.Object3D, clips: THREE.AnimationClip[] = []) => {
      if (disposed) return;
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 2.6 / maxDim;
      obj.scale.multiplyScalar(scale);
      obj.position.sub(center.multiplyScalar(scale));
      // Place bottom on grid plane y=0
      const box2 = new THREE.Box3().setFromObject(obj);
      obj.position.y -= box2.min.y;

      let meshes = 0;
      let triangles = 0;
      obj.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          meshes += 1;
          const geom = (child as THREE.Mesh).geometry;
          if (geom) {
            if (geom.index) triangles += geom.index.count / 3;
            else if (geom.attributes.position) triangles += geom.attributes.position.count / 3;
          }
        }
      });

      rootObjectRef.current = obj;
      scene.add(obj);
      setStats({ meshes, triangles: Math.round(triangles) });

      camera.position.set(3.2, 2.4, 3.8);
      controls.target.set(0, (box2.max.y - box2.min.y) * 0.45, 0);
      controls.update();

      if (clips.length > 0) {
        const mixer = new THREE.AnimationMixer(obj);
        mixerRef.current = mixer;
        clips.forEach((c) => mixer.clipAction(c).play());
        setAnimNames(clips.map((c, idx) => c.name || `动画 ${idx + 1}`));
      }

      setLoading(false);
    };

    const onErr = (err: unknown) => {
      if (disposed) return;
      setLoading(false);
      setError(`3D 模型加载失败：${err instanceof Error ? err.message : '文件格式损坏或缺少外部贴图'}`);
    };

    if (lower === '.glb' || lower === '.gltf') {
      new GLTFLoader().load(
        url,
        (gltf) => fitObject(gltf.scene, gltf.animations ?? []),
        undefined,
        onErr
      );
    } else if (lower === '.obj') {
      new OBJLoader().load(url, (obj) => fitObject(obj), undefined, onErr);
    } else if (lower === '.fbx') {
      new FBXLoader().load(url, (fbx) => fitObject(fbx, fbx.animations ?? []), undefined, onErr);
    } else if (lower === '.stl') {
      new STLLoader().load(
        url,
        (geom) => {
          geom.computeVertexNormals();
          const mesh = new THREE.Mesh(
            geom,
            new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.25, roughness: 0.55 })
          );
          fitObject(mesh);
        },
        undefined,
        onErr
      );
    }

    const animate = () => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);
      const delta = clock.getDelta();
      if (mixerRef.current && playingRef.current) {
        mixerRef.current.update(delta);
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = Math.max(container.clientWidth, 100);
      const h = Math.max(container.clientHeight, 100);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      renderer.dispose();
      rootObjectRef.current = null;
      mixerRef.current = null;
    };
  }, [url, ext]);

  const resetCamera = () => {
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(3.2, 2.4, 3.8);
      controlsRef.current.target.set(0, 1, 0);
      controlsRef.current.update();
    }
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      <div ref={containerRef} className="h-full w-full" />

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-slate-300">
          <Box className="mb-2 h-8 w-8 animate-spin text-brand-400" />
          <span className="text-xs">正在加载 3D 场景...</span>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 p-6 text-center text-slate-300">
          <Box className="mb-3 h-10 w-10 text-slate-500" />
          <p className="max-w-md text-sm text-slate-300">{error}</p>
        </div>
      )}

      {!compact && !error && (
        <>
          <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/85 p-1 backdrop-blur">
            <button
              onClick={() => setWireframe((v) => !v)}
              className={`rounded px-2 py-1 text-xs transition ${
                wireframe ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
              title="切换线框模式"
            >
              线框
            </button>
            <button
              onClick={() => setShowGrid((v) => !v)}
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs transition ${
                showGrid ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-slate-800'
              }`}
              title="显示/隐藏地面网格"
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              网格
            </button>
            <button
              onClick={() => setBrightLight((v) => !v)}
              className={`flex items-center gap-1 rounded px-2 py-1 text-xs transition ${
                brightLight ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
              }`}
              title="强光照明"
            >
              <Sun className="h-3.5 w-3.5" />
              光照
            </button>
            <button
              onClick={resetCamera}
              className="flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
              title="重置视角"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </button>
            {animNames.length > 0 && (
              <button
                onClick={() => setPlayingAnim((v) => !v)}
                className="flex items-center gap-1 rounded bg-emerald-600/80 px-2 py-1 text-xs text-white hover:bg-emerald-500"
              >
                {playingAnim ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                动画 ({animNames.length})
              </button>
            )}
          </div>

          {stats && (
            <div className="absolute bottom-3 left-3 rounded-md border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-[13px] text-slate-400 backdrop-blur">
              网格: {stats.meshes} · 三角面: {stats.triangles.toLocaleString()} · 拖拽旋转 / 滚轮缩放
            </div>
          )}
        </>
      )}
    </div>
  );
}
