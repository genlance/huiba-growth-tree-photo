import * as THREE from 'three';
import { mainGroup, clock } from './scene.js';

let root, candle, flame, celebration, stageGlow, numberHero;
let active = false;
let profile = { nickname: '宝宝', age: 1, blessing: '祝宝宝生日快乐', candleColor: '#FFD76A' };

export function initBirthdayExperience() {
    root = new THREE.Group();
    root.visible = false;
    mainGroup.add(root);

    const platformMat = new THREE.MeshPhysicalMaterial({ color: 0xebcb95, emissive: 0x8a5a25, emissiveIntensity: 0.35, metalness: 0.55, roughness: 0.26, transparent: true, opacity: 0.88 });
    const platform = new THREE.Mesh(new THREE.CylinderGeometry(9.8, 10.4, 0.55, 72), platformMat);
    platform.position.y = -10;
    root.add(platform);
    [10.6, 11.4, 12.3].forEach((radius, index) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.06 - index * 0.01, 8, 96), new THREE.MeshBasicMaterial({ color: index === 1 ? 0xf2c5d3 : 0xebcb95, transparent: true, opacity: 0.7 - index * 0.12 }));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -9.65 - index * 0.03;
        root.add(ring);
    });
    stageGlow = new THREE.PointLight(0xffc8d8, 4.5, 28);
    stageGlow.position.set(0, -7, 2);
    root.add(stageGlow);

    candle = createCandle(profile.age, profile.candleColor);
    candle.position.set(0, 5.8, 0);
    root.add(candle);

    numberHero = createNumberSprite(profile.age, profile.candleColor);
    numberHero.scale.set(13.5, 13.5, 1);
    numberHero.position.set(0, 0, -2.2);
    numberHero.material.opacity = 0.34;
    numberHero.visible = profile.shape === 'number';
    root.add(numberHero);

    celebration = createCelebration();
    celebration.visible = false;
    root.add(celebration);
}

function createCandle(age, color) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 2.3, 18), new THREE.MeshPhysicalMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 0.18, roughness: 0.35, clearcoat: 1 }));
    group.add(body);
    const label = createNumberSprite(age, color);
    label.position.set(0, 0, 0.38);
    group.add(label);
    flame = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.95 }));
    flame.scale.set(0.65, 1.45, 0.65);
    flame.position.y = 1.45;
    group.add(flame);
    const light = new THREE.PointLight(0xffa832, 5, 12);
    light.position.y = 1.6;
    group.add(light);
    return group;
}

function createNumberSprite(age, color) {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    ctx.font = '900 180px Arial Black'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 18; ctx.strokeStyle = '#fff0e2'; ctx.strokeText(String(age), 128, 135);
    ctx.fillStyle = color; ctx.fillText(String(age), 128, 135);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    sprite.scale.set(2.4, 2.4, 1);
    return sprite;
}

function createCelebration() {
    const group = new THREE.Group();
    const colors = [0xffc65c, 0xff7faf, 0x93d9ff, 0xc3a6ff, 0xffffff];
    for (let burst = 0; burst < 6; burst++) {
        const count = 90;
        const points = new Float32Array(count * 3);
        const rgb = new Float32Array(count * 3);
        const color = new THREE.Color(colors[burst % colors.length]);
        for (let i = 0; i < count; i++) {
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const radius = 2 + Math.random() * 3.5;
            points[i*3] = Math.sin(phi) * Math.cos(theta) * radius + (burst - 2.5) * 5;
            points[i*3+1] = Math.sin(phi) * Math.sin(theta) * radius + 7 + (burst % 2) * 5;
            points[i*3+2] = Math.cos(phi) * radius - 5;
            rgb[i*3] = color.r; rgb[i*3+1] = color.g; rgb[i*3+2] = color.b;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(points, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
        group.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.24, vertexColors: true, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false })));
    }
    for (let i = 0; i < 70; i++) {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.75), new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
        strip.position.set((Math.random() - 0.5) * 24, (Math.random() - 0.2) * 22, (Math.random() - 0.5) * 12);
        strip.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
        strip.userData.confetti = true;
        group.add(strip);
    }
    return group;
}

export function setBirthdayActive(value) {
    active = value;
    if (root) root.visible = value;
}

export function setBirthdayProfile(next) {
    profile = { ...profile, ...next };
    if (!root) return;
    root.remove(candle);
    candle = createCandle(profile.age, profile.candleColor);
    candle.position.set(0, 5.8, 0);
    root.add(candle);
    if (numberHero) root.remove(numberHero);
    numberHero = createNumberSprite(profile.age, profile.candleColor);
    numberHero.scale.set(13.5, 13.5, 1);
    numberHero.position.set(0, 0, -2.2);
    numberHero.material.opacity = 0.34;
    numberHero.visible = profile.shape === 'number';
    root.add(numberHero);
}

export function setBirthdayStage(stage) {
    if (!root) return;
    candle.visible = profile.shape !== 'number' && stage >= 2;
    if (flame) flame.visible = stage >= 2 && stage < 5;
    celebration.visible = stage >= 6;
    stageGlow.intensity = stage >= 2 ? 6 : 3.5;
    window.dispatchEvent(new CustomEvent('huiba:birthday-stage', { detail: { stage, profile } }));
}

export function updateBirthdayExperience(dt) {
    if (!active || !root) return;
    const t = clock.elapsedTime;
    if (flame?.visible) {
        flame.scale.y = 1.35 + Math.sin(t * 11) * 0.18;
        flame.material.opacity = 0.82 + Math.sin(t * 8) * 0.12;
    }
    celebration?.children.forEach((item, index) => {
        if (!item.userData.confetti) return;
        item.position.y -= dt * (1.5 + (index % 5) * 0.35);
        item.rotation.x += dt * 1.7;
        item.rotation.z += dt * 1.2;
        if (item.position.y < -10) item.position.y = 14;
    });
}

export async function playBirthdayCeremony(speed = 1) {
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms / Math.max(0.5, speed)));
    for (let stage = 1; stage <= 7; stage++) {
        setBirthdayStage(stage);
        await delay(stage === 4 ? 2200 : 1500);
    }
}
