/**
 * 树身：装饰物（方块 / 球 / 拐杖糖）、顶端的星星、悬浮金尘。
 *
 * 装饰物和金尘全部走 InstancedMesh：同一种「几何体 + 材质」的组合只提交一次
 * draw call。合起来 3500 个粒子从 3500 次 draw call 降到 6 次，
 * 这是中低端设备能跑满帧的关键。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup, camera, clock } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';
import { createCaneTexture } from './utils.js';

let star = null;
let treeMaterials = null;
let activeTheme = 'christmas';
const themeGroups = {};

export function createTree() {
    const caneCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.5, 0),
        new THREE.Vector3(0, 0.3, 0),
        new THREE.Vector3(0.1, 0.5, 0),
        new THREE.Vector3(0.3, 0.4, 0),
    ]);

    const geo = {
        dust: new THREE.TetrahedronGeometry(0.16, 0),
        glow: new THREE.SphereGeometry(0.32, 12, 10),
        sphere: new THREE.SphereGeometry(0.46, 18, 14),
        box: new THREE.BoxGeometry(0.38, 0.38, 0.38),
        focus: new THREE.OctahedronGeometry(0.42, 0),
        cane: new THREE.TubeGeometry(caneCurve, 16, 0.08, 8, false),
    };

    const mat = {
        gold: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.champagneGold,
            metalness: 1.0, roughness: 0.1,
            envMapIntensity: 2.0,
            emissive: 0x443300, emissiveIntensity: 0.3,
        }),
        green: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.deepGreen,
            metalness: 0.2, roughness: 0.8,
            emissive: 0x002200, emissiveIntensity: 0.2,
        }),
        red: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.accentRed,
            metalness: 0.3, roughness: 0.2, clearcoat: 1.0,
            emissive: 0x330000,
        }),
        cane: new THREE.MeshStandardMaterial({ map: createCaneTexture(), roughness: 0.4 }),
        stardust: new THREE.MeshStandardMaterial({ color: 0x75a889, roughness: 0.72, metalness: 0.08, transparent: true, opacity: 0.82 }),
        softGlow: new THREE.MeshBasicMaterial({ color: 0xffe5a6, transparent: true, opacity: 0.68, blending: THREE.AdditiveBlending, depthWrite: false }),
        focus: new THREE.MeshStandardMaterial({ color: 0xfff1ce, emissive: 0xd9b46a, emissiveIntensity: 0.55, metalness: 0.55, roughness: 0.22 }),
    };
    treeMaterials = mat;

    // 每种装饰物的出现权重，加起来是 1
    const kinds = [
        { type: 'STARDUST',     geo: geo.dust,   mat: mat.stardust, weight: 0.55, scale: [0.22, 0.48] },
        { type: 'SOFT_GLOW',    geo: geo.glow,   mat: mat.softGlow, weight: 0.25, scale: [0.24, 0.62] },
        { type: 'METAL',        geo: geo.sphere, mat: mat.gold,     weight: 0.12, scale: [0.35, 0.76] },
        { type: 'THEME_ORNAMENT', geo: geo.cane, mat: mat.cane,     weight: 0.06, scale: [0.42, 0.78] },
        { type: 'FOCUS_LIGHT',  geo: geo.focus,  mat: mat.focus,    weight: 0.02, scale: [0.55, 0.9] },
    ];

    // InstancedMesh 的容量必须提前确定，所以先掷骰子决定每种各有几个
    const assignments = rollKinds(kinds, CONFIG.particles.count);

    kinds.forEach((kind, k) => {
        const total = assignments[k];
        if (!total) return;

        const instanced = makeInstancedMesh(kind.geo, kind.mat, total);

        for (let i = 0; i < total; i++) {
            const holder = new THREE.Object3D();
            const [minScale, maxScale] = kind.scale;
            holder.scale.setScalar(minScale + Math.random() * (maxScale - minScale));
            holder.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
            particleSystem.push(new Particle(holder, kind.type, false, { mesh: instanced, index: i }));
        }
    });

    star = createStar();
    mainGroup.add(star);
    createThemeDecorations();
    applyTreeTheme('christmas');
}

/** 按权重把 total 个名额分配给各种装饰物。 */
function rollKinds(kinds, total) {
    const counts = new Array(kinds.length).fill(0);

    for (let i = 0; i < total; i++) {
        let r = Math.random();
        let k = 0;
        while (k < kinds.length - 1 && (r -= kinds[k].weight) >= 0) k++;
        counts[k]++;
    }

    return counts;
}

function makeInstancedMesh(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // 粒子散开后会远超初始包围球，交给 GPU 画就好，不值得每帧重算
    mesh.frustumCulled = false;
    mainGroup.add(mesh);
    return registerInstancedMesh(mesh);
}

/**
 * 让星星始终正对镜头。
 *
 * 星星是一个沿 Z 轴挤出的扁平五角星，而整棵树是持续自转的 —— 每转过 90°
 * 就会看到它的侧面，变成一块没有形状的金片。做成 billboard 之后，
 * 无论树怎么转、用户怎么拖动视角，星星都保持完整的五角形。
 */
export function updateStar() {
    if (!star) return;

    star.lookAt(camera.position);

    // 轻微的明暗呼吸，让树顶不至于死板
    star.material.emissiveIntensity = 1.0 + 0.35 * Math.sin(clock.elapsedTime * 1.6);
    const group = themeGroups[activeTheme];
    if (group) {
        group.rotation.y += activeTheme === 'cosmos' ? 0.0025 : 0.0008;
        group.children.forEach((child, index) => {
            if (child.userData.float) child.position.y += Math.sin(clock.elapsedTime * 1.3 + index) * 0.0015;
        });
    }
}

function createThemeDecorations() {
    themeGroups.christmas = createChristmasDecor();
    themeGroups.birthday = createBirthdayDecor();
    themeGroups.newyear = createNewYearDecor();
    themeGroups.cosmos = createCosmosDecor();
    Object.values(themeGroups).forEach((group) => mainGroup.add(group));
}

function createChristmasDecor() {
    const group = new THREE.Group();
    const ribbonMat = new THREE.MeshBasicMaterial({ color: 0xffc85c, transparent: true, opacity: 0.8 });
    for (let i = 0; i < 5; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2 + i * 0.8, 0.055, 8, 96), ribbonMat);
        ring.rotation.x = Math.PI / 2.4;
        ring.position.y = -7 + i * 3.2;
        ring.scale.x = 1.3;
        group.add(ring);
    }
    return group;
}

function createBirthdayDecor() {
    const group = new THREE.Group();
    const colors = [0xff8fb7, 0xffd76a, 0x8fd8ff, 0xc9a7ff, 0xffb56b];
    for (let i = 0; i < 18; i++) {
        const angle = (i / 18) * Math.PI * 2;
        const radius = 8.5 + (i % 3) * 1.2;
        const balloon = new THREE.Mesh(
            new THREE.SphereGeometry(0.55, 16, 20),
            new THREE.MeshPhysicalMaterial({ color: colors[i % colors.length], roughness: 0.25, clearcoat: 1, emissive: colors[i % colors.length], emissiveIntensity: 0.08 })
        );
        balloon.scale.y = 1.25;
        balloon.position.set(Math.cos(angle) * radius, -7 + (i % 6) * 3.3, Math.sin(angle) * radius);
        balloon.userData.float = true;
        const stringGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -0.7, 0), new THREE.Vector3(0, -2.1, 0)]);
        balloon.add(new THREE.Line(stringGeo, new THREE.LineBasicMaterial({ color: 0xffe8c9, transparent: true, opacity: 0.55 })));
        group.add(balloon);
    }
    return group;
}

function createNewYearDecor() {
    const group = new THREE.Group();
    const red = new THREE.MeshPhysicalMaterial({ color: 0xb51417, emissive: 0x4d0000, emissiveIntensity: 0.35, roughness: 0.25, clearcoat: 1 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd060, emissive: 0x5a3000, emissiveIntensity: 0.45, metalness: 0.8, roughness: 0.2 });
    for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2;
        const lantern = new THREE.Group();
        const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), red);
        body.scale.y = 1.25;
        const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.14, 16), gold); capTop.position.y = 0.72;
        const capBottom = capTop.clone(); capBottom.position.y = -0.72;
        const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 6), gold); tassel.position.y = -1.15;
        lantern.add(body, capTop, capBottom, tassel);
        lantern.position.set(Math.cos(angle) * (8 + i % 2), -7 + (i % 5) * 4, Math.sin(angle) * (8 + i % 2));
        lantern.userData.float = true;
        group.add(lantern);
    }
    for (let burst = 0; burst < 4; burst++) {
        const points = [];
        for (let ray = 0; ray < 28; ray++) {
            const a = (ray / 28) * Math.PI * 2;
            const r = 2.2 + (ray % 3) * 0.35;
            points.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
        }
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        const sparks = new THREE.Points(geometry, new THREE.PointsMaterial({ color: burst % 2 ? 0xff3b2f : 0xffd060, size: 0.22, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }));
        sparks.position.set((burst - 1.5) * 7, 7 + (burst % 2) * 6, -7);
        group.add(sparks);
    }
    return group;
}

function createCosmosDecor() {
    const group = new THREE.Group();
    const planetColors = [0x6e73ff, 0xff8bc7, 0x47d8ff, 0xc8a1ff, 0xffb35a];
    for (let i = 0; i < 5; i++) {
        const planet = new THREE.Group();
        const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.65 + i * 0.1, 24, 18), new THREE.MeshStandardMaterial({ color: planetColors[i], emissive: planetColors[i], emissiveIntensity: 0.18, roughness: 0.65 }));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0 + i * 0.12, 0.06, 8, 48), new THREE.MeshBasicMaterial({ color: 0xb6c7ff, transparent: true, opacity: 0.7 }));
        ring.rotation.x = Math.PI / 2.8;
        planet.add(sphere, ring);
        const angle = (i / 5) * Math.PI * 2;
        planet.position.set(Math.cos(angle) * (9 + i), -5 + i * 4, Math.sin(angle) * (9 + i));
        group.add(planet);
    }
    const count = 1800;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const core = new THREE.Color(0xffe1a6), edge = new THREE.Color(0x665cff), color = new THREE.Color();
    for (let i = 0; i < count; i++) {
        const radius = Math.pow(Math.random(), 0.65) * 15;
        const branch = (i % 4) / 4 * Math.PI * 2;
        const angle = branch + radius * 0.55 + (Math.random() - 0.5) * 0.7;
        positions[i*3] = Math.cos(angle) * radius;
        positions[i*3+1] = (Math.random() - 0.5) * (1 + radius * 0.08);
        positions[i*3+2] = Math.sin(angle) * radius;
        color.copy(core).lerp(edge, radius / 15);
        colors[i*3] = color.r; colors[i*3+1] = color.g; colors[i*3+2] = color.b;
    }
    const galaxyGeo = new THREE.BufferGeometry();
    galaxyGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    galaxyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const galaxy = new THREE.Points(galaxyGeo, new THREE.PointsMaterial({ size: 0.13, vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    galaxy.rotation.x = 0.35;
    galaxy.position.y = 1;
    group.add(galaxy);
    return group;
}

const TREE_THEME_STYLES = {
    christmas: { gold: 0xe8c78a, green: 0x102d28, red: 0x990000, star: 0xffdd88, emissive: 0xffaa00 },
    birthday: { gold: 0xffc4d8, green: 0xffdfb8, red: 0xff7eaa, star: 0xffd76a, emissive: 0xff8cb8 },
    newyear: { gold: 0xffcf58, green: 0x5b090b, red: 0xcf161b, star: 0xffd14a, emissive: 0xff3a18 },
    cosmos: { gold: 0x9bc8ff, green: 0x17134e, red: 0xa14fff, star: 0xb8d7ff, emissive: 0x5e64ff },
};

export function applyTreeTheme(name) {
    activeTheme = themeGroups[name] ? name : 'christmas';
    Object.entries(themeGroups).forEach(([key, group]) => { group.visible = key === activeTheme; });
    const style = TREE_THEME_STYLES[activeTheme];
    treeMaterials?.gold.color.setHex(style.gold);
    treeMaterials?.green.color.setHex(style.green);
    treeMaterials?.red.color.setHex(style.red);
    treeMaterials?.stardust.color.setHex(style.green);
    treeMaterials?.softGlow.color.setHex(style.star);
    treeMaterials?.focus.color.setHex(style.star);
    treeMaterials?.focus.emissive.setHex(style.emissive);
    if (star) {
        // 五角星只属于圣诞树；其他独立主题使用各自顶部/核心装饰。
        star.visible = activeTheme === 'christmas';
        star.material.color.setHex(style.star);
        star.material.emissive.setHex(style.emissive);
    }
}

function createStar() {
    const shape = new THREE.Shape();
    const points = 5;
    const outerRadius = 1.5;
    const innerRadius = 0.7;

    for (let i = 0; i < points * 2; i++) {
        const angle = (i * Math.PI) / points + Math.PI / 2;
        const r = i % 2 === 0 ? outerRadius : innerRadius;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 0.4,
        bevelEnabled: true,
        bevelThickness: 0.1,
        bevelSize: 0.1,
        bevelSegments: 2,
    });
    geometry.center();

    const material = new THREE.MeshStandardMaterial({
        color: 0xffdd88,
        emissive: 0xffaa00, emissiveIntensity: 1.0,
        metalness: 1.0, roughness: 0,
    });

    const star = new THREE.Mesh(geometry, material);
    star.position.set(0, CONFIG.particles.treeHeight / 2 + 1.2, 0);
    return star;
}

/** 悬浮的金色尘埃，只在「散开」状态下可见。 */
export function createDust() {
    const count = CONFIG.particles.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.08, 0);
    const material = new THREE.MeshBasicMaterial({ color: 0xffeebb, transparent: true, opacity: 0.8 });
    const instanced = makeInstancedMesh(geometry, material, count);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.5 + Math.random());
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}
