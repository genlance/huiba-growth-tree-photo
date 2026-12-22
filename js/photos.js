/**
 * 照片：加载、做成金框拍立得、沿树身螺旋排布。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup } from './scene.js';
import { Particle, particleSystem } from './particle.js';
import { createPlaceholderTexture } from './utils.js';
import { listPhotoRecords, savePhotoFile } from './growth-data.js';

/**
 * 黄金角。照片沿螺旋排布时只按高度算角度会退化：
 * 当照片数正好是 loops 的倍数（例如 3 张 / 3 圈），每张相差整圈，
 * 结果所有照片叠在同一条竖线上。叠加黄金角可以保证任意数量都均匀散开。
 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const photoMeshGroup = new THREE.Group();
const textureLoader = new THREE.TextureLoader();

// 框体几何/材质共享，每张照片只新建一个平面
const FRAME_GEO = new THREE.BoxGeometry(1.4, 1.4, 0.05);
const FRAME_MAT = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.champagneGold,
    metalness: 1.0,
    roughness: 0.1,
});

let layoutQueued = false;
let photoLayoutTheme = 'tree';
let ornamentTheme = 'christmas';

/** PhotoOrnament 的轻量实现：照片平面始终保持原比例，主题外壳只包围、不裁切照片。 */
function createOrnamentSet(width, height) {
    const sets = {};
    const makeMat = (color, opacity = 1) => new THREE.MeshStandardMaterial({ color, metalness: .72, roughness: .2, transparent: opacity < 1, opacity });
    const ring = (radius, tube, color) => new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 48), makeMat(color));

    const christmas = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.SphereGeometry(Math.max(width, height) * .72, 22, 18), new THREE.MeshPhysicalMaterial({ color: 0xdff7ef, transparent: true, opacity: .065, roughness: .16, metalness: .02, clearcoat: .65, depthWrite: false }));
    glass.scale.z = .24; glass.position.z = .01;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.18, .22, .22, 16), makeMat(0xd9b46a)); cap.position.y = height * .63 + .24;
    const loop = ring(.19, .035, 0xd9b46a); loop.position.y = height * .63 + .46;
    christmas.add(glass, cap, loop);

    const birthday = new THREE.Group();
    const heart = new THREE.Shape(); heart.moveTo(0, -.34); heart.bezierCurveTo(-.78, -.82, -.9, .32, 0, .78); heart.bezierCurveTo(.9, .32, .78, -.82, 0, -.34);
    const heartLine = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(heart.getSpacedPoints(52).map(p => new THREE.Vector3(p.x * width, p.y * height, .02))), new THREE.LineBasicMaterial({ color: 0xf4d4c1, transparent: true, opacity: .9 }));
    birthday.add(heartLine);

    const newyear = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(width * 1.34, .12, .09), makeMat(0xddb66f)); top.position.y = height * .72;
    const bottom = top.clone(); bottom.position.y = -height * .72;
    const tassel = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .5, 6), makeMat(0xddb66f)); tassel.position.y = -height * .95;
    newyear.add(top, bottom, tassel);

    const cosmos = new THREE.Group();
    const planetRing = ring(Math.max(width, height) * .78, .025, 0x78d9e7); planetRing.rotation.x = 1.12; planetRing.scale.y = .36;
    const halo = ring(Math.max(width, height) * .66, .018, 0xeacb90); halo.material.transparent = true; halo.material.opacity = .65;
    cosmos.add(planetRing, halo);

    Object.assign(sets, { christmas, birthday, newyear, cosmos });
    Object.entries(sets).forEach(([key, value]) => { value.name = `ornament-${key}`; value.visible = key === ornamentTheme; });
    return sets;
}

export function applyPhotoOrnamentTheme(theme) {
    ornamentTheme = ['christmas', 'birthday', 'newyear', 'cosmos'].includes(theme) ? theme : 'christmas';
    photoMeshGroup.children.forEach((group) => {
        Object.entries(group.userData.ornaments || {}).forEach(([key, ornament]) => { ornament.visible = key === ornamentTheme; });
    });
}

export function initPhotos() {
    mainGroup.add(photoMeshGroup);
}

export function photoCount() {
    return photoMeshGroup.children.length;
}

/**
 * 启动时加载照片。
 *
 * 旧版本会盲扫 `./images/(1..200).jpg`，失败再试 `.png` —— 每次打开页面最多
 * 400 个 404，控制台和 Network 面板直接被刷满。现在改成读一个可选的
 * manifest.json：文件不存在就静默回退到示例图。
 */
export async function loadInitialPhotos() {
    const saved = await listPhotoRecords();
    if (saved.length) {
        for (const record of saved) await loadRecord(record);
        return;
    }
    const local = await readManifest();

    if (local.length) {
        await Promise.all(local.map((name) => loadPhoto(`./images/${name}`)));
    } else {
        await Promise.all(CONFIG.preload.fallbackImages.map((url) => loadPhoto(url)));
    }

    // 一张都没加载成功（离线、或者外链图床挂了）就用本地生成的占位图兜底
    if (photoCount() === 0) {
        console.info('[tree] 未加载到任何照片，已挂上占位图。把照片放进 ./images/ 并列进 manifest.json 即可替换。');
        for (let i = 0; i < CONFIG.photos.placeholderCount; i++) {
            addPhotoToScene(createPlaceholderTexture(i));
        }
    }
}

function announceRecord(record, url) {
    window.dispatchEvent(new CustomEvent('huiba:photo-ready', {
        detail: { ...record, previewUrl: url },
    }));
}

function loadRecord(record) {
    return new Promise((resolve) => {
        const url = URL.createObjectURL(record.blob);
        textureLoader.load(url, (texture) => {
            texture.colorSpace = THREE.SRGBColorSpace;
            addPhotoToScene(texture);
            announceRecord(record, url);
            resolve(true);
        }, undefined, () => {
            URL.revokeObjectURL(url);
            resolve(false);
        });
    });
}

async function readManifest() {
    try {
        const res = await fetch(CONFIG.preload.manifest, { cache: 'no-cache' });
        if (!res.ok) return [];
        const list = await res.json();
        return Array.isArray(list) ? list.filter((n) => typeof n === 'string') : [];
    } catch {
        // 没有 manifest 是完全正常的情况，不值得打扰用户
        return [];
    }
}

/** 加载一张图；无论成功失败都 resolve，这样调用方可以等「全部尝试完毕」。 */
function loadPhoto(url) {
    return new Promise((resolve) => {
        textureLoader.load(
            url,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                addPhotoToScene(texture);
                resolve(true);
            },
            undefined,
            () => {
                console.warn(`[tree] 照片加载失败：${url}`);
                resolve(false);
            }
        );
    });
}

export function addPhotoToScene(texture) {
    if (photoCount() >= CONFIG.photos.maxCount) {
        texture.dispose();
        return false;
    }

    // 按原图比例缩放，长边固定 1.2，避免照片被拉变形
    let width = 1.2;
    let height = 1.2;
    if (texture.image) {
        const aspect = texture.image.width / texture.image.height;
        if (aspect > 1) height = width / aspect;
        else width = height * aspect;
    }

    const frame = new THREE.Mesh(FRAME_GEO, FRAME_MAT);
    frame.scale.set(width / 1.2, height / 1.2, 1);

    const photo = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, toneMapped: false })
    );
    photo.position.z = 0.04;

    const group = new THREE.Group();
    group.add(frame, photo);
    group.userData.frame = frame;
    group.userData.ornaments = createOrnamentSet(width, height);
    group.userData.ornamentRoot = new THREE.Group();
    Object.values(group.userData.ornaments).forEach((ornament) => group.userData.ornamentRoot.add(ornament));
    group.add(group.userData.ornamentRoot);
    group.scale.setScalar(0.8);

    photoMeshGroup.add(group);
    particleSystem.push(new Particle(group, 'PHOTO'));

    queueLayout();
    return true;
}

/**
 * 沿树的锥面把照片排成螺旋。
 * 每加一张就重排一次是 O(n²)，所以合并到下一个微任务里只跑一次。
 */
function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    queueMicrotask(() => {
        layoutQueued = false;
        updatePhotoLayout();
    });
}

export function updatePhotoLayout() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    if (!photos.length) return;

    if (photoLayoutTheme !== 'tree') {
        const count = photos.length;
        photos.forEach((p, i) => {
            const t = count <= 1 ? 0.5 : i / (count - 1);
            const angle = i * GOLDEN_ANGLE + t * Math.PI * 4;
            const cakeLike = photoLayoutTheme === 'cake';
            const flatOrbit = ['saturn', 'galaxy', 'solarSystem'].includes(photoLayoutTheme);
            const radius = cakeLike ? 9.3 - t * 2.4 : flatOrbit ? 10.2 + (i % 3) * .8 : 8.6 + (i % 3) * .7;
            const y = flatOrbit ? Math.sin(angle * 1.3) * 2.2 : -7 + t * 14;
            p.posTree.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
        });
        return;
    }

    const fullH = CONFIG.particles.treeHeight;
    const h = fullH * 0.9;
    const stepY = h / photos.length;

    photos.forEach((p, i) => {
        const y = -h / 2 + stepY * i + stepY / 2;
        const normalizedH = (y + fullH / 2) / fullH;

        // 比树身半径再外扩 3，让照片浮在装饰物外面
        const r = Math.max(CONFIG.particles.treeRadius * (1.0 - normalizedH), 1.0) + 3.0;
        const angle = normalizedH * Math.PI * 2 * CONFIG.photos.loops + i * GOLDEN_ANGLE;

        p.posTree.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    });
}

/** 将全部照片排成自适应的弧形照片墙，适合作为庆祝 Ending。 */
export function updatePhotoWallLayout() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    if (!photos.length) return;
    const aspect = Math.max(1.25, window.innerWidth / Math.max(window.innerHeight, 1));
    const columns = Math.max(4, Math.ceil(Math.sqrt(photos.length * aspect)));
    const rows = Math.ceil(photos.length / columns);
    const gapX = Math.min(4.15, 30 / columns);
    const gapY = Math.min(3.05, 17 / rows);
    photos.forEach((p, i) => {
        const row = Math.floor(i / columns);
        const col = i % columns;
        const used = row === rows - 1 ? photos.length - row * columns : columns;
        const x = (col - (used - 1) / 2) * gapX;
        const y = (rows - 1) * gapY / 2 - row * gapY + 2.2;
        const z = 4.5 - Math.abs(x) * .035;
        p.posWall.set(x, y, z);
    });
}

export function setPhotoWall(enabled) {
    if (enabled) updatePhotoWallLayout();
    window.dispatchEvent(new CustomEvent('huiba:photo-wall', { detail: { enabled } }));
}

export function setPhotoLayoutTheme(theme) {
    photoLayoutTheme = theme;
    updatePhotoLayout();
    const colors = { cake: 0xebcb95, number: 0xebcb95, lantern: 0xddb66f, fortune: 0xddb66f, wishingTree: 0xddb66f, saturn: 0xd9ecff, galaxy: 0xd9ecff, solarSystem: 0xd9ecff };
    FRAME_MAT.color.setHex(colors[theme] || CONFIG.colors.champagneGold);
    const themeMap = { cake: 'birthday', number: 'birthday', lantern: 'newyear', fortune: 'newyear', wishingTree: 'newyear', saturn: 'cosmos', galaxy: 'cosmos', solarSystem: 'cosmos' };
    applyPhotoOrnamentTheme(themeMap[theme] || 'christmas');
}

export async function handleImageUpload(event) {
    const files = Array.from(event.target.files || []).filter((f) => f.type.startsWith('image/'));

    // 必须在任何早退之前清空：否则用户选了一个筛完为空的文件夹（比如里面都是
    // 浏览器报不出 MIME 的 .heic），再选同一个文件夹时 change 事件根本不会触发，
    // 按钮看起来就像坏了。
    event.target.value = '';

    if (!files.length) return;

    const room = CONFIG.photos.maxCount - photoCount();
    if (room <= 0) {
        console.warn(`[tree] 已达到 ${CONFIG.photos.maxCount} 张上限，忽略本次选择`);
        return;
    }
    if (files.length > room) {
        console.warn(`[tree] 选中 ${files.length} 张，只加载前 ${room} 张（上限 ${CONFIG.photos.maxCount}）`);
    }

    for (const file of files.slice(0, room)) {
        // 用 object URL 而不是 FileReader 的 base64：后者会把整张图以字符串
        // 形式多留一份在内存里，选文件夹时很容易把内存吃满。
        const record = await savePhotoFile(file);
        const url = URL.createObjectURL(file);
        textureLoader.load(
            url,
            (texture) => {
                texture.colorSpace = THREE.SRGBColorSpace;
                addPhotoToScene(texture);
                announceRecord(record, url);
            },
            undefined,
            () => {
                console.warn(`[tree] 无法读取 ${file.name}`);
                URL.revokeObjectURL(url);
            }
        );
    }
}
