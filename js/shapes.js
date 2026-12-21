import * as THREE from 'three';
import { CONFIG } from './config.js';
import { particleSystem } from './particle.js';

/** 主题聚合目标统一接口。实现类只负责返回第 index 个粒子的目标坐标。 */
export class ShapeGenerator {
    generate(index, total) { throw new Error('ShapeGenerator.generate() must be implemented'); }
}

export class TreeShapeGenerator extends ShapeGenerator {
    generate(index, total) {
        const h = CONFIG.particles.treeHeight;
        const t = (index + 0.5) / total;
        const y = t * h - h / 2;
        const radius = Math.max(CONFIG.particles.treeRadius * (1 - t), 0.45);
        const angle = index * 2.399963229728653 + t * 12;
        const layerNoise = 0.82 + ((index * 37) % 19) / 50;
        return new THREE.Vector3(Math.cos(angle) * radius * layerNoise, y, Math.sin(angle) * radius * layerNoise);
    }
}

export class CakeShapeGenerator extends ShapeGenerator {
    constructor() {
        super();
        this.tiers = [
            { y: -7.2, radius: 8.2, height: 4.8, share: 0.46 },
            { y: -2.0, radius: 6.1, height: 4.0, share: 0.34 },
            { y: 2.4, radius: 4.1, height: 3.4, share: 0.20 },
        ];
    }

    generate(index, total) {
        const ratio = index / total;
        let tier = this.tiers[0];
        let local = ratio / tier.share;
        if (ratio >= this.tiers[0].share) {
            tier = ratio < this.tiers[0].share + this.tiers[1].share ? this.tiers[1] : this.tiers[2];
            const before = tier === this.tiers[1] ? this.tiers[0].share : this.tiers[0].share + this.tiers[1].share;
            local = (ratio - before) / tier.share;
        }

        const angle = index * 2.399963229728653;
        const piping = index % 9 < 3;
        const topPearl = index % 17 === 0;
        let y;
        let radius;
        if (piping) {
            const top = index % 2 === 0;
            y = tier.y + (top ? tier.height / 2 : -tier.height / 2);
            radius = tier.radius * (0.94 + (index % 5) * 0.012);
        } else if (topPearl) {
            const radial = Math.sqrt(((index * 47) % 101) / 101);
            radius = tier.radius * radial * 0.9;
            y = tier.y + tier.height / 2 + 0.15;
        } else {
            y = tier.y - tier.height / 2 + ((index * 53) % 100) / 100 * tier.height;
            radius = tier.radius * (0.93 + ((index * 29) % 13) / 180);
        }
        return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    }
}

export class NumberShapeGenerator extends ShapeGenerator {
    constructor(value = 1) {
        super();
        this.value = Math.max(0, Math.min(99, Number(value) || 1));
        this.points = sampleNumberPoints(String(this.value));
    }

    generate(index) {
        const point = this.points[index % this.points.length];
        const depth = (((index * 31) % 17) / 16 - 0.5) * 2.8;
        const jitter = ((index * 13) % 7 - 3) * 0.025;
        return new THREE.Vector3(point.x + jitter, point.y, depth);
    }
}

/** 八角宫灯：灯身、上下檐、骨架与流苏共同构成轮廓。 */
export class LanternShapeGenerator extends ShapeGenerator {
    generate(index, total) {
        const t = index / total;
        const angle = index * 2.3999632297;
        if (t > .92) {
            const strand = index % 13;
            return new THREE.Vector3((strand - 6) * .22, -8 - ((index * 17) % 100) / 28, Math.sin(strand) * .35);
        }
        const y = -6.2 + ((index * 43) % 100) / 100 * 13.2;
        const body = Math.abs(y) < 4.8;
        const facet = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        const radius = body ? 5.7 + .55 * Math.cos(y * .55) : 6.7 - Math.abs(y) * .16;
        const a = index % 7 === 0 ? facet : angle;
        return new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius);
    }
}

export class FortuneShapeGenerator extends ShapeGenerator {
    constructor() { super(); this.points = sampleTextPoints('福', '900 500px "Microsoft YaHei", sans-serif'); }
    generate(index) {
        const p = this.points[index % this.points.length];
        return new THREE.Vector3(p.x, p.y, (((index * 23) % 19) / 18 - .5) * 2.5);
    }
}

/** 中国祈福树：明确树干、向两侧舒展的枝桠和梅花冠层。 */
export class WishingTreeShapeGenerator extends ShapeGenerator {
    generate(index, total) {
        const t = index / total;
        if (t < .24) {
            const y = -9 + t / .24 * 15;
            const r = 1.25 * (1 - t / .3) + .35;
            const a = index * 2.4;
            return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
        }
        const branch = index % 11;
        const u = ((index * 37) % 100) / 100;
        const side = branch % 2 ? 1 : -1;
        const baseY = -1 + (branch % 6) * 1.25;
        return new THREE.Vector3(side * (1.2 + u * 8.2), baseY + u * (3.7 + branch * .12), Math.sin(branch * 1.7 + u * 4) * (1.2 + u * 2.4));
    }
}

export class SaturnShapeGenerator extends ShapeGenerator {
    generate(index, total) {
        const t = index / total;
        const a = index * 2.3999632297;
        if (t < .56) {
            const z = 1 - 2 * ((index * 41) % 997) / 997;
            const r = Math.sqrt(1 - z * z);
            return new THREE.Vector3(Math.cos(a) * r * 6.2, z * 6.2, Math.sin(a) * r * 6.2);
        }
        const u = (t - .56) / .44;
        const radius = 8.2 + (index % 7) * .48 + u * .9;
        return new THREE.Vector3(Math.cos(a) * radius, Math.sin(a * 3) * .28, Math.sin(a) * radius).applyAxisAngle(new THREE.Vector3(1,0,0), .42);
    }
}

export class GalaxyShapeGenerator extends ShapeGenerator {
    generate(index, total) {
        const arm = index % 4;
        const u = Math.sqrt(index / total);
        const angle = arm * Math.PI / 2 + u * Math.PI * 5 + ((index * 17) % 31) / 31 * .6;
        const r = .4 + u * 11.5;
        return new THREE.Vector3(Math.cos(angle) * r, (((index * 29) % 100) / 100 - .5) * (1.8 - u), Math.sin(angle) * r);
    }
}

export class SolarSystemShapeGenerator extends ShapeGenerator {
    generate(index, total) {
        const orbit = index % 9;
        const a = index * 2.3999632297;
        if (orbit === 0) {
            const z = 1 - 2 * ((index * 41) % 997) / 997;
            const r = Math.sqrt(1-z*z) * 2.2;
            return new THREE.Vector3(Math.cos(a)*r,z*2.2,Math.sin(a)*r);
        }
        const radius = 2.8 + orbit * 1.1;
        return new THREE.Vector3(Math.cos(a) * radius, Math.sin(a * 2 + orbit) * .14, Math.sin(a) * radius);
    }
}

function sampleNumberPoints(text) {
    return sampleTextPoints(text, `900 ${text.length > 1 ? 430 : 520}px Arial Black, sans-serif`);
}

function sampleTextPoints(text, font) {
    const canvas = document.createElement('canvas');
    canvas.width = 520; canvas.height = 620;
    const context = canvas.getContext('2d');
    context.fillStyle = '#000'; context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#fff';
    context.font = font;
    context.textAlign = 'center'; context.textBaseline = 'middle';
    context.fillText(text, canvas.width / 2, canvas.height / 2 + 15);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const points = [];
    for (let y = 0; y < canvas.height; y += 5) {
        for (let x = 0; x < canvas.width; x += 5) {
            if (pixels[(y * canvas.width + x) * 4] > 120) {
                points.push(new THREE.Vector2((x / canvas.width - 0.5) * 17, (0.5 - y / canvas.height) * 22));
            }
        }
    }
    return points.length ? points : [new THREE.Vector2(0, 0)];
}

const generators = {
    tree: new TreeShapeGenerator(), cake: new CakeShapeGenerator(), lantern: new LanternShapeGenerator(),
    fortune: new FortuneShapeGenerator(), wishingTree: new WishingTreeShapeGenerator(), saturn: new SaturnShapeGenerator(),
    galaxy: new GalaxyShapeGenerator(), solarSystem: new SolarSystemShapeGenerator(),
};
let activeShape = 'tree';
let activeAge = 1;

export function setAggregateShape(name, age = activeAge) {
    activeShape = name;
    activeAge = age;
    const generator = name === 'number' ? new NumberShapeGenerator(age) : generators[name] || generators.tree;
    const particles = particleSystem.filter((particle) => particle.type !== 'PHOTO' && !particle.isDust);
    particles.forEach((particle, index) => {
        particle.posTree.copy(generator.generate(index, particles.length));
        particle.shapeScale = name === 'number' ? 0.38 : name === 'fortune' ? 0.5 : 1;
    });
    window.dispatchEvent(new CustomEvent('huiba:shape-changed', { detail: { shape: activeShape, age: activeAge } }));
}

export function getActiveShape() { return activeShape; }
