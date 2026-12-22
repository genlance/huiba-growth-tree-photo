/**
 * 全局配置与运行时状态。
 * 想调效果基本只改这一个文件就够了。
 */

export const CONFIG = {
    colors: {
        bg: 0x081522,
        fog: 0x081522,
        champagneGold: 0xe8c78a,
        deepGreen: 0x102d28,
        accentRed: 0x990000,
    },

    /**
     * 粒子数量按设备能力分档。
     * 全部装饰物 + 金尘都走 InstancedMesh，所以数量再大也只有个位数 draw call，
     * 真正的瓶颈是每帧要在 JS 里合成多少个矩阵 —— 手机上降档就是降这个。
     */
    quality: {
        high:   { count: 1500, dustCount: 2000, snowCount: 1000, pixelRatio: 2 },
        medium: { count: 1000, dustCount: 1200, snowCount: 600,  pixelRatio: 1.5 },
        low:    { count: 700,  dustCount: 700,  snowCount: 400,  pixelRatio: 1 },
    },

    particles: {
        // count / dustCount / snowCount 由 applyQuality() 在启动时按设备填入
        treeHeight: 24,
        treeRadius: 8,
    },

    render: {
        // pixelRatio 同样由 applyQuality() 填入
    },

    camera: {
        z: 50,
        minDistance: 15,
        maxDistance: 120,
    },

    photos: {
        maxCount: 120,           // 上限，防止选中一个上千张的文件夹后显存爆掉
        loops: 3,                // 照片沿树身螺旋绕几圈
        placeholderCount: 5,     // 一张照片都加载不到时挂几张占位图
    },

    preload: {
        /**
         * 把照片放进 ./images/，再建一个 images/manifest.json 列出文件名即可自动加载。
         * 参考 images/manifest.example.json。没有这个文件就静默跳过 —— 不会产生 404 刷屏。
         */
        manifest: './images/manifest.json',

        // 没有任何本地照片时的兜底示例图（来自 Unsplash）
        fallbackImages: [],
    },

    gestures: {
        fistExtensionRatio: 1.5,   // 低于此值判定为握拳
        openExtensionRatio: 1.7,   // 高于此值判定为张开
        pinchRatio: 0.35,          // 低于此值判定为捏合
        minHandSize: 0.02,         // 手太小（太远）时忽略，避免抖动
    },
};

/**
 * V2.1 配色不再依附于主题。主题决定叙事和形态，配色决定背景、材质、光效与 UI。
 * 后续新增配色只需扩展此表，不需要改形态生成器。
 */
export const PALETTES = {
    pineGold: { name: '松绿暖金', bg: 0x061d18, fog: 0x061d18, primary: 0x164d39, secondary: 0x45866a, metal: 0xd9b46a, light: 0xfff1ce, exposure: 1.42, bloom: 0.2 },
    iceBlue: { name: '冰雪星蓝', bg: 0x08142a, fog: 0x08142a, primary: 0x274a78, secondary: 0x7eb7d8, metal: 0xc7e7f5, light: 0xf5faff, exposure: 1.72, bloom: 0.38 },
    peachCream: { name: '奶油蜜桃', bg: 0x563a47, fog: 0x563a47, primary: 0xb67d88, secondary: 0xe6acaa, metal: 0xf4d4c1, light: 0xfff0df, exposure: 1.48, bloom: 0.24 },
    orientalGold: { name: '东方鎏金', bg: 0x261219, fog: 0x261219, primary: 0x731d28, secondary: 0xbe413a, metal: 0xddb66f, light: 0xf6e6ca, exposure: 1.72, bloom: 0.36 },
    dreamGalaxy: { name: '梦幻星河', bg: 0x050b1c, fog: 0x050b1c, primary: 0x172c59, secondary: 0x6854a6, metal: 0x78d9e7, light: 0xeacb90, exposure: 1.62, bloom: 0.48 },
    blackGold: { name: '黑金典藏', bg: 0x080808, fog: 0x080808, primary: 0x29251e, secondary: 0x887044, metal: 0xd8b66f, light: 0xfff0c9, exposure: 1.68, bloom: 0.32 },
};

export const THEME_DEFAULT_PALETTE = {
    christmas: 'pineGold', birthday: 'peachCream', newyear: 'orientalGold', cosmos: 'dreamGalaxy',
};

/** 运行时状态，模块之间共享读写。 */
export const STATE = {
    mode: 'TREE',                  // TREE | SCATTER | FOCUS | WALL
    focusTarget: null,
    hand: { detected: false, x: 0, y: 0 },
    rotation: { x: 0, y: 0 },
    userControllingCamera: false,  // 鼠标拖拽期间暂停自转
    palette: 'pineGold',
    spreadProgress: 0,
    spreadActive: false,
    gestureControlMode: 'classic',
};

/**
 * 按设备能力挑一档画质，并把结果写回 CONFIG.particles。
 *
 * 判断依据有意保守：手机上跑满 1500 个装饰物 + 2000 粒金尘 + Bloom 会直接掉到
 * 十几帧，宁可少一点也要保证顺滑 —— 卡顿比粒子少更劝退。
 * 想强制某一档可以加 URL 参数：?quality=high|medium|low
 */
export function applyQuality() {
    const forced = new URLSearchParams(location.search).get('quality');
    // 必须用 hasOwnProperty：CONFIG.quality 是普通对象字面量，?quality=toString
    // 之类会顺着原型链取到函数，通过真值判断后解构出一堆 undefined，
    // 最终 setPixelRatio(NaN) 把画布尺寸变成 0，用户看到的是一片空白。
    const valid = forced !== null && Object.prototype.hasOwnProperty.call(CONFIG.quality, forced);
    const tier = valid ? forced : detectTier();

    const { count, dustCount, snowCount, pixelRatio } = CONFIG.quality[tier];
    Object.assign(CONFIG.particles, { count, dustCount, snowCount });
    Object.assign(CONFIG.render, { pixelRatio });
    CONFIG.activeQuality = tier;

    return tier;
}

function detectTier() {
    // 粗略指针 = 触摸屏，基本等同于手机 / 平板
    const isTouch = window.matchMedia?.('(pointer: coarse)').matches;
    const cores = navigator.hardwareConcurrency || 4;
    const narrow = Math.min(window.innerWidth, window.innerHeight) < 500;

    if (isTouch && (narrow || cores <= 4)) return 'low';
    if (isTouch || cores <= 4) return 'medium';
    return 'high';
}
