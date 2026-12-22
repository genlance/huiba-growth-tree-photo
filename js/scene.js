/**
 * Three.js 场景搭建：渲染器、相机、灯光、环境贴图、Bloom 后期、鼠标轨道控制。
 *
 * 这里导出的 scene / camera / mainGroup 等是 ES Module 的 live binding，
 * 其他模块 import 后拿到的始终是 initScene() 赋值之后的实例。
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { CONFIG, STATE, PALETTES, THEME_DEFAULT_PALETTE } from './config.js';

export let scene;
export let camera;
export let renderer;
export let composer;
export let controls;
export let bloomPass;
/** 整棵树（装饰物 + 金尘 + 照片）都挂在这个 group 上，方便整体旋转。 */
export let mainGroup;

export const clock = new THREE.Clock();

export function initScene() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.background = new THREE.Color(CONFIG.colors.bg);
    scene.fog = new THREE.FogExp2(CONFIG.colors.fog, 0.015);

    camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 2, CONFIG.camera.z);

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, CONFIG.render.pixelRatio));
    renderer.toneMapping = THREE.ReinhardToneMapping;
    renderer.toneMappingExposure = 2.2;
    container.appendChild(renderer.domElement);

    mainGroup = new THREE.Group();
    scene.add(mainGroup);

    setupEnvironment();
    setupLights();
    setupControls();
    setupPostProcessing();

    window.addEventListener('resize', onResize);
}

function setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
}

function setupLights() {
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));

    const innerLight = new THREE.PointLight(0xffaa00, 2, 20);
    innerLight.position.set(0, 5, 0);
    mainGroup.add(innerLight);

    const spotGold = new THREE.SpotLight(0xffcc66, 680);
    spotGold.position.set(30, 40, 40);
    spotGold.angle = 0.5;
    spotGold.penumbra = 0.5;
    scene.add(spotGold);

    // 蓝色背光，营造月光感
    const spotBlue = new THREE.SpotLight(0x6688ff, 800);
    spotBlue.position.set(-30, 20, -30);
    scene.add(spotBlue);

    const fill = new THREE.DirectionalLight(0xffeebb, 0.8);
    fill.position.set(0, 0, 50);
    scene.add(fill);
}

/**
 * 鼠标 / 触摸控制。
 * 之前的版本 import 了 OrbitControls 却从未实例化，所以没有摄像头时整个项目是不能交互的。
 */
function setupControls() {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = CONFIG.camera.minDistance;
    controls.maxDistance = CONFIG.camera.maxDistance;
    controls.target.set(0, 2, 0);

    // 用户拖拽时暂停树的自转，松手后恢复，避免两种旋转叠加导致晕眩。
    controls.addEventListener('start', () => { STATE.userControllingCamera = true; });
    controls.addEventListener('end', () => { STATE.userControllingCamera = false; });

    controls.update();
}

function setupPostProcessing() {
    // Bloom 在所有档位都保留：这套「香槟金辉光」是项目的整个视觉基调，
    // 关掉之后画面会立刻发灰发平。它的开销主要跟分辨率走，
    // 所以低配档是靠降 pixelRatio 和粒子数来省，而不是砍掉辉光。
    bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        1.5, 0.4, 0.85
    );
    // 普通照片中的白衣/窗户不能进入 Bloom；主题发光材质使用 >1 的亮度，
    // 提高阈值后仍保留星光，但不会把宝宝照片烧成白斑。
    bloomPass.threshold = 1.04;
    bloomPass.strength = 0.5;
    bloomPass.radius = 0.4;

    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloomPass);
}

const SCENE_THEMES = {
    christmas: { bg: 0x081522, fog: 0x081522, fogDensity: 0.015, exposure: 2.2, bloom: 0.50 },
    birthday:  { bg: 0x2b1524, fog: 0x3a1b32, fogDensity: 0.012, exposure: 1.55, bloom: 0.26 },
    newyear:   { bg: 0x250405, fog: 0x180203, fogDensity: 0.018, exposure: 2.25, bloom: 0.62 },
    cosmos:    { bg: 0x020516, fog: 0x08052a, fogDensity: 0.009, exposure: 1.75, bloom: 0.72 },
};

export function applySceneTheme(name) {
    const theme = SCENE_THEMES[name] || SCENE_THEMES.christmas;
    const paletteKey = THEME_DEFAULT_PALETTE[name] || 'pineGold';
    const palette = PALETTES[paletteKey];
    STATE.palette = paletteKey;
    scene.background.setHex(palette.bg ?? theme.bg);
    scene.fog.color.setHex(palette.fog ?? theme.fog);
    scene.fog.density = theme.fogDensity;
    renderer.toneMappingExposure = palette.exposure ?? theme.exposure;
    if (bloomPass) bloomPass.strength = palette.bloom ?? theme.bloom;
    document.documentElement.style.setProperty('--bg', `#${palette.bg.toString(16).padStart(6, '0')}`);
    document.documentElement.style.setProperty('--deep', `#${palette.primary.toString(16).padStart(6, '0')}`);
    document.documentElement.style.setProperty('--gold', `#${palette.metal.toString(16).padStart(6, '0')}`);
    document.documentElement.style.setProperty('--cream', `#${palette.light.toString(16).padStart(6, '0')}`);
    const lightPalettes = {
        christmas: [0xffffff, 0xffaa00, 0xffcc66, 0x6688ff, 0xffeebb],
        birthday: [0xfff4ed, 0xff91bf, 0xffc6a3, 0xa78bff, 0xffe5cf],
        newyear: [0xffe7c0, 0xff2a18, 0xffc247, 0x8b0010, 0xffd66d],
        cosmos: [0xb7c7ff, 0x6b5cff, 0x4bbdff, 0x783dff, 0xaad7ff],
    };
    let lightIndex = 0;
    scene.traverse((object) => {
        if (!object.isLight) return;
        const palette = lightPalettes[name] || lightPalettes.christmas;
        object.color.setHex(palette[Math.min(lightIndex, palette.length - 1)]);
        lightIndex++;
    });
}

function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
}
