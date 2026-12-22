import { STATE } from './config.js';
import { particleSystem } from './particle.js';
import { handleImageUpload, setPhotoWall, photoCount } from './photos.js';
import { isDemoMode } from './demo.js';
import { updatePhotoRecord } from './growth-data.js';
import { initGestures, stopGestures } from './gestures.js';
import { applySceneTheme } from './scene.js';
import { applyTreeTheme } from './tree.js';
import { applyAtmosphereTheme } from './snow.js';
import { setAggregateShape } from './shapes.js';
import { setPhotoLayoutTheme } from './photos.js';
import { setBirthdayActive, setBirthdayProfile, setBirthdayStage, playBirthdayCeremony } from './birthday-theme.js';

const SEEN_KEY = 'huiba-growth-tree:onboarded';
const THEMES = ['christmas', 'birthday', 'newyear', 'cosmos'];
const THEME_NAMES = ['圣诞星光', '生日成长树', '新年许愿树', '宇宙成长树'];
const BIRTHDAY_KEY = 'huiba-growth-tree:birthday-profile';
const CAPTION_LAYOUTS = ['starlight', 'cinema', 'glass', 'polaroid'];
const CAPTION_LAYOUT_NAMES = ['星空悬浮', '电影故事', '玻璃卡片', '成长拍立得'];
const WALL_COPY_KEY = 'huiba-growth-tree:wall-copy';
let statusEl, debugEl, onboardingEl, currentIndex = 0;
let cameraEnabled = true;
let presentationRequested = false;
const memories = [];
let birthdayProfile = loadBirthdayProfile();
let birthdayStage = 1;
let birthdayAudio = null;
const THEME_SHAPES = { christmas: ['tree', 'wreath', 'heart', 'starCloud'], birthday: ['cake', 'number'], newyear: ['lantern', 'fortune', 'wishingTree'], cosmos: ['saturn', 'galaxy', 'solarSystem'] };
const SHAPE_NAMES = { tree: '完整圣诞树', wreath: '圣诞花环', heart: '星光爱心', starCloud: '星光云', cake: '三层生日蛋糕', number: '年龄数字', lantern: '新春宫灯', fortune: '完整福字', wishingTree: '新春许愿树', saturn: '土星成长环', galaxy: '螺旋成长银河', solarSystem: '宝宝太阳系' };

export function initUI() {
    statusEl = document.getElementById('status-info');
    debugEl = document.getElementById('debug-info');
    onboardingEl = document.getElementById('onboarding');
    const gestureMode = document.getElementById('gesture-mode');
    // 经典模式必须是每次启动的安全默认值：双掌张开首先应可靠进入照片墙。
    // 魔法连续控制仍可在本次体验中主动选择，但不跨会话悄悄改变双掌含义。
    STATE.gestureControlMode = 'classic';
    localStorage.setItem('huiba-growth-tree:gesture-mode', 'classic');
    gestureMode.value = STATE.gestureControlMode;
    gestureMode.addEventListener('change', () => {
        STATE.gestureControlMode = gestureMode.value;
        STATE.spreadActive = false;
        localStorage.setItem('huiba-growth-tree:gesture-mode', gestureMode.value);
        toast(gestureMode.value === 'magic' ? '魔法模式：双手距离连续控制聚散' : '经典模式：双掌张开进入照片墙');
    });
    document.getElementById('file-input').addEventListener('change', handleImageUpload);
    document.getElementById('folder-input').addEventListener('change', handleImageUpload);
    document.getElementById('import-btn').addEventListener('click', () => {
        const menu = document.getElementById('import-menu');
        menu.hidden = !menu.hidden;
    });
    document.getElementById('help-btn').addEventListener('click', () => toggleOnboarding(true));
    document.getElementById('onboarding-close').addEventListener('click', () => toggleOnboarding(false));
    document.getElementById('card-collapse').addEventListener('click', () => document.getElementById('memory-card').classList.toggle('collapsed'));
    document.getElementById('card-close').addEventListener('click', () => document.getElementById('memory-card').classList.add('collapsed'));
    document.getElementById('memories-btn').addEventListener('click', () => document.getElementById('memory-card').classList.toggle('collapsed'));
    document.getElementById('photo-wall-btn').addEventListener('click', togglePhotoWall);
    document.getElementById('caption-layout-btn').addEventListener('click', cycleCaptionLayout);
    document.getElementById('prev-memory').addEventListener('click', () => moveMemory(-1));
    document.getElementById('next-memory').addEventListener('click', () => moveMemory(1));
    document.getElementById('save-memory').addEventListener('click', saveMemory);
    ['memory-title', 'memory-date', 'memory-age', 'memory-story'].forEach((id) => {
        document.getElementById(id).addEventListener('input', renderDraftCaption);
    });
    document.getElementById('theme-btn').addEventListener('click', cycleTheme);
    document.getElementById('theme-shape-btn').addEventListener('click', cycleThemeShape);
    document.getElementById('fullscreen-btn').addEventListener('click', toggleFullscreen);
    document.getElementById('exit-presentation').addEventListener('click', exitPresentation);
    document.getElementById('camera-btn').addEventListener('click', toggleCamera);
    initBirthdayUI();
    document.addEventListener('fullscreenchange', syncPresentationMode);
    window.addEventListener('huiba:photo-ready', onPhotoReady);
    window.addEventListener('huiba:camera-state', (event) => {
        cameraEnabled = event.detail.enabled;
        document.querySelector('#camera-btn b').textContent = cameraEnabled ? '关闭摄像头' : '开启摄像头';
    });
    window.addEventListener('huiba:photo-wall-request', () => enterPhotoWall());
    window.addEventListener('huiba:photo-wall-exit', () => exitPhotoWall());
    window.addEventListener('huiba:focus-memory', onFocusMemory);
    window.addEventListener('resize', () => { if (STATE.mode === 'WALL') setPhotoWall(true); });
    initWallUI();
    window.addEventListener('keydown', onKeyDown);
    applyTheme(localStorage.getItem('huiba-growth-tree:theme') || 'christmas', false);
    applyCaptionLayout(localStorage.getItem('huiba-growth-tree:caption-layout') || 'starlight');
    if (!isDemoMode() && !hasSeenOnboarding()) toggleOnboarding(true);
}

function initWallUI() {
    let copy = { title: '祝宝宝生日快乐', subtitle: '每一个成长瞬间，都值得被点亮。' };
    try { copy = { ...copy, ...JSON.parse(localStorage.getItem(WALL_COPY_KEY) || '{}') }; } catch {}
    document.getElementById('wall-title').textContent = copy.title;
    document.getElementById('wall-subtitle').textContent = copy.subtitle;
    document.getElementById('wall-title-input').value = copy.title;
    document.getElementById('wall-subtitle-input').value = copy.subtitle;
    document.getElementById('wall-caption-settings').addEventListener('click', () => { document.getElementById('wall-settings').hidden = false; });
    document.getElementById('wall-settings-close').addEventListener('click', () => { document.getElementById('wall-settings').hidden = true; });
    document.getElementById('wall-settings-save').addEventListener('click', saveWallCopy);
    document.getElementById('wall-exit').addEventListener('click', exitPhotoWall);
}

function saveWallCopy() {
    const copy = {
        title: document.getElementById('wall-title-input').value.trim() || '我们的成长瞬间',
        subtitle: document.getElementById('wall-subtitle-input').value.trim(),
    };
    localStorage.setItem(WALL_COPY_KEY, JSON.stringify(copy));
    document.getElementById('wall-title').textContent = copy.title;
    document.getElementById('wall-subtitle').textContent = copy.subtitle;
    document.getElementById('wall-settings').hidden = true;
    enterPhotoWall();
}

function togglePhotoWall() { if (STATE.mode === 'WALL') exitPhotoWall(); else enterPhotoWall(); }
function renderPhotoWallGrid() {
    const grid = document.getElementById('photo-wall-grid');
    grid.replaceChildren();
    const count = memories.length;
    const columns = Math.max(3, Math.ceil(Math.sqrt(count * (window.innerWidth / Math.max(window.innerHeight, 1)))));
    grid.style.setProperty('--wall-cols', columns);
    memories.forEach((item, index) => {
        const tile = document.createElement('figure');
        tile.className = 'photo-wall-tile';
        tile.style.animationDelay = `${Math.min(index * 18, 420)}ms`;
        const image = document.createElement('img');
        image.src = item.previewUrl;
        image.alt = displayEvent(item.event);
        image.loading = 'eager';
        tile.append(image);
        grid.append(tile);
    });
}
function enterPhotoWall() {
    if (!photoCount()) return toast('请先导入照片');
    STATE.mode = 'WALL'; STATE.focusTarget = null;
    setPhotoWall(true);
    renderPhotoWallGrid();
    if (document.documentElement.dataset.theme === 'birthday') setBirthdayActive(false);
    document.body.classList.add('wall-mode');
    document.getElementById('photo-wall-stage').hidden = false;
    document.getElementById('wall-caption').hidden = false;
    document.querySelector('#photo-wall-btn b').textContent = '退出照片墙';
}
function exitPhotoWall() {
    STATE.mode = 'TREE'; STATE.focusTarget = null;
    setPhotoWall(false);
    if (document.documentElement.dataset.theme === 'birthday') setBirthdayActive(true);
    document.body.classList.remove('wall-mode');
    document.getElementById('photo-wall-stage').hidden = true;
    document.getElementById('wall-caption').hidden = true;
    document.getElementById('wall-settings').hidden = true;
    document.querySelector('#photo-wall-btn b').textContent = '照片墙';
}

function cycleCaptionLayout() {
    const current = document.body.dataset.captionLayout || 'starlight';
    const next = CAPTION_LAYOUTS[(CAPTION_LAYOUTS.indexOf(current) + 1) % CAPTION_LAYOUTS.length];
    applyCaptionLayout(next);
    toast(`字幕布局：${CAPTION_LAYOUT_NAMES[CAPTION_LAYOUTS.indexOf(next)]}`);
}

function applyCaptionLayout(layout) {
    document.body.dataset.captionLayout = CAPTION_LAYOUTS.includes(layout) ? layout : 'starlight';
    localStorage.setItem('huiba-growth-tree:caption-layout', document.body.dataset.captionLayout);
}

function onPhotoReady(event) {
    if (memories.some((item) => item.id === event.detail.id)) return;
    memories.push(event.detail);
    currentIndex = memories.length - 1;
    renderMemory();
    if (STATE.mode === 'WALL') renderPhotoWallGrid();
    toast('照片已保存在这台设备');
}

function renderMemory() {
    const item = memories[currentIndex];
    document.getElementById('memory-count').textContent = item ? `${currentIndex + 1} / ${memories.length}` : '0 / 0';
    const image = document.getElementById('memory-preview');
    const placeholder = document.getElementById('memory-placeholder');
    if (!item) { image.hidden = true; placeholder.hidden = false; renderCaption(null); return; }
    image.src = item.previewUrl; image.hidden = false; placeholder.hidden = true;
    document.getElementById('memory-title').value = displayEvent(item.event);
    document.getElementById('memory-date').value = item.captureDate || '';
    document.getElementById('memory-age').value = item.age || '';
    document.getElementById('memory-story').value = item.story || '';
    renderCaption(STATE.mode === 'FOCUS' ? item : null);
}

function displayEvent(value) {
    const text = (value || '').trim();
    const fileLike = /^(?:IMG|DSC|PXL|MVIMG|VID|Screenshot|微信图片|照片|og-image|image|photo)[-_ ]?\d*/i.test(text)
        || /^\d{8}[-_]?\d{4,6}$/.test(text)
        || /\.(?:jpe?g|png|webp|heic)$/i.test(text);
    return fileLike ? '成长瞬间' : (text || '成长瞬间');
}

function moveMemory(step) {
    if (!memories.length) return;
    currentIndex = (currentIndex + step + memories.length) % memories.length;
    renderMemory();
}

async function saveMemory() {
    const item = memories[currentIndex];
    if (!item) return toast('请先导入照片');
    const patch = {
        event: document.getElementById('memory-title').value.trim(),
        captureDate: document.getElementById('memory-date').value,
        age: document.getElementById('memory-age').value.trim(),
        story: document.getElementById('memory-story').value.trim(),
    };
    Object.assign(item, patch);
    await updatePhotoRecord(item.id, patch);
    renderCaption(item);
    toast('成长信息已保存在本机');
}

function renderCaption(item) {
    const caption = document.getElementById('story-caption');
    const customTitle = displayEvent(item?.event) !== '成长瞬间' ? displayEvent(item.event) : '';
    const hasCopy = !!item && !!(customTitle || item.captureDate || item.age || item.story?.trim());
    if (!hasCopy || STATE.mode !== 'FOCUS') { caption.hidden = true; return; }
    document.getElementById('caption-meta').textContent = [item.captureDate, item.age].filter(Boolean).join(' · ');
    document.getElementById('caption-title').textContent = customTitle;
    document.getElementById('caption-story').textContent = item.story || '';
    caption.hidden = false;
    caption.classList.remove('caption-enter');
    requestAnimationFrame(() => caption.classList.add('caption-enter'));
}

function onFocusMemory(event) {
    if (!event.detail?.active || !event.detail.mesh) return renderCaption(null);
    const photos = particleSystem.filter((particle) => particle.type === 'PHOTO').map((particle) => particle.mesh);
    const index = photos.indexOf(event.detail.mesh);
    if (index < 0 || !memories[index]) return renderCaption(null);
    currentIndex = index;
    renderMemory();
}

function renderDraftCaption() {
    if (!memories[currentIndex]) return;
    renderCaption({
        ...memories[currentIndex],
        event: document.getElementById('memory-title').value.trim(),
        captureDate: document.getElementById('memory-date').value,
        age: document.getElementById('memory-age').value.trim(),
        story: document.getElementById('memory-story').value.trim(),
    });
}

function cycleTheme() {
    const current = THEMES.indexOf(document.documentElement.dataset.theme);
    const next = (current + 1) % THEMES.length;
    applyTheme(THEMES[next], true);
}

function cycleThemeShape() {
    const theme = document.documentElement.dataset.theme;
    const shapes = THEME_SHAPES[theme];
    if (!shapes) return;
    if (theme === 'birthday') {
        const current = birthdayProfile.shape || 'cake';
        const next = shapes[(shapes.indexOf(current) + 1) % shapes.length];
        birthdayProfile = { ...birthdayProfile, shape: next };
        localStorage.setItem(BIRTHDAY_KEY, JSON.stringify(birthdayProfile));
        setBirthdayProfile(birthdayProfile);
        setAggregateShape(next, birthdayProfile.age);
        setPhotoLayoutTheme(next);
        toast(`聚合形态：${SHAPE_NAMES[next]}`);
        return;
    }
    const current = localStorage.getItem(`huiba-growth-tree:${theme}-shape`) || shapes[0];
    const next = shapes[(shapes.indexOf(current) + 1) % shapes.length];
    localStorage.setItem(`huiba-growth-tree:${theme}-shape`, next);
    setAggregateShape(next, birthdayProfile.age);
    setPhotoLayoutTheme(next);
    toast(`聚合形态：${SHAPE_NAMES[next]}`);
}

function applyTheme(name, announce) {
    const index = Math.max(0, THEMES.indexOf(name));
    const key = THEMES[index];
    STATE.spreadActive = false;
    STATE.spreadProgress = 0;
    document.documentElement.dataset.theme = key;
    applySceneTheme(key);
    applyTreeTheme(key);
    applyAtmosphereTheme(key);
    const isBirthday = key === 'birthday';
    setBirthdayActive(isBirthday);
    const birthdayShape = birthdayProfile.shape || 'cake';
    const themeShape = isBirthday ? birthdayShape : key === 'christmas' ? (localStorage.getItem('huiba-growth-tree:christmas-shape') || 'tree') : key === 'newyear' ? (localStorage.getItem('huiba-growth-tree:newyear-shape') || 'lantern') : key === 'cosmos' ? (localStorage.getItem('huiba-growth-tree:cosmos-shape') || 'saturn') : 'tree';
    setAggregateShape(themeShape, birthdayProfile.age);
    setPhotoLayoutTheme(themeShape);
    const subtitles = ['宝宝的成长圣诞树', '宝宝的生日成长派对', '宝宝的新年许愿树', '宝宝的宇宙成长树'];
    document.querySelector('.brand-block p').textContent = subtitles[index];
    document.querySelector('.brand-block h1').textContent = key === 'newyear' ? '把成长写进新年' : key === 'cosmos' ? '你是我们宇宙中最闪耀的那颗星' : '把成长挂在星光里';
    try { localStorage.setItem('huiba-growth-tree:theme', key); } catch {}
    if (announce) toast(`已进入：${THEME_NAMES[index]}`);
}

function loadBirthdayProfile() {
    const fallback = { nickname: '宝宝', age: 1, date: '', candleColor: '#FFD76A', shape: 'cake', blessing: '祝宝宝生日快乐', familyBlessing: '', speed: 1, intensity: 'medium' };
    try { return { ...fallback, ...JSON.parse(localStorage.getItem(BIRTHDAY_KEY) || '{}') }; }
    catch { return fallback; }
}

function initBirthdayUI() {
    const panel = document.getElementById('birthday-settings');
    const bind = (id, value) => { document.getElementById(id).value = value ?? ''; };
    bind('birthday-nickname', birthdayProfile.nickname);
    bind('birthday-age', birthdayProfile.age);
    bind('birthday-date', birthdayProfile.date);
    bind('birthday-candle-color', birthdayProfile.candleColor);
    bind('birthday-shape', birthdayProfile.shape);
    bind('birthday-blessing', birthdayProfile.blessing);
    bind('birthday-family-blessing', birthdayProfile.familyBlessing);
    bind('birthday-speed', birthdayProfile.speed);
    bind('birthday-intensity', birthdayProfile.intensity);
    setBirthdayProfile(birthdayProfile);
    document.getElementById('birthday-settings-btn').addEventListener('click', () => { panel.hidden = false; });
    document.getElementById('birthday-settings-close').addEventListener('click', () => { panel.hidden = true; });
    document.getElementById('birthday-apply').addEventListener('click', applyBirthdaySettings);
    document.getElementById('birthday-autoplay').addEventListener('click', runBirthdayCeremony);
    document.getElementById('ceremony-btn').addEventListener('click', showCeremony);
    document.getElementById('ceremony-next').addEventListener('click', nextBirthdayStage);
    document.getElementById('ceremony-close').addEventListener('click', closeBirthdayCeremony);
    document.getElementById('birthday-music').addEventListener('change', loadBirthdayMusic);
    document.getElementById('birthday-music-toggle').addEventListener('click', toggleBirthdayMusic);
    window.addEventListener('huiba:birthday-stage', renderBirthdayStage);
}

function applyBirthdaySettings() {
    birthdayProfile = {
        nickname: document.getElementById('birthday-nickname').value.trim() || '宝宝',
        age: Math.max(0, Math.min(99, Number(document.getElementById('birthday-age').value) || 1)),
        date: document.getElementById('birthday-date').value,
        candleColor: document.getElementById('birthday-candle-color').value,
        shape: document.getElementById('birthday-shape').value,
        blessing: document.getElementById('birthday-blessing').value.trim() || '祝宝宝生日快乐',
        familyBlessing: document.getElementById('birthday-family-blessing').value.trim(),
        speed: Number(document.getElementById('birthday-speed').value) || 1,
        intensity: document.getElementById('birthday-intensity').value,
    };
    localStorage.setItem(BIRTHDAY_KEY, JSON.stringify(birthdayProfile));
    setBirthdayProfile(birthdayProfile);
    if (document.documentElement.dataset.theme === 'birthday') {
        setAggregateShape(birthdayProfile.shape, birthdayProfile.age);
        setPhotoLayoutTheme(birthdayProfile.shape);
    }
    document.getElementById('birthday-settings').hidden = true;
    toast(`已切换为${birthdayProfile.shape === 'cake' ? '三层生日蛋糕' : `数字 ${birthdayProfile.age}`}`);
}

function showCeremony() {
    birthdayStage = 1;
    setBirthdayStage(birthdayStage);
    document.getElementById('ceremony-overlay').hidden = false;
}

function nextBirthdayStage() {
    birthdayStage = birthdayStage >= 7 ? 1 : birthdayStage + 1;
    setBirthdayStage(birthdayStage);
}

function closeBirthdayCeremony() {
    document.getElementById('ceremony-overlay').hidden = true;
    document.getElementById('birthday-settings').hidden = true;
    if (birthdayAudio && !birthdayAudio.paused) birthdayAudio.pause();
    setBirthdayStage(1);
}

async function runBirthdayCeremony() {
    applyBirthdaySettings();
    document.getElementById('ceremony-overlay').hidden = false;
    await playBirthdayCeremony(birthdayProfile.speed);
}

function renderBirthdayStage(event) {
    birthdayStage = event.detail.stage;
    const stages = [
        ['01 · 星光聚合', '成长蛋糕正在形成', '每一粒星光，都是成长留下的印记。'],
        ['02 · 点亮蜡烛', `${birthdayProfile.age} 岁星光已点亮`, '把这一岁的勇气与快乐，放进烛光里。'],
        ['03 · 家庭祝福', birthdayProfile.blessing, `${birthdayProfile.nickname}，${birthdayProfile.familyBlessing || '愿你健康、快乐、自在地长大。'}`],
        ['04 · 生日许愿', '闭上眼睛，许一个愿望', '准备好后，轻轻点击下一步。'],
        ['05 · 吹灭蜡烛', '愿望已经被星光听见', '蜡烛熄灭，新的成长旅程开始了。'],
        ['06 · 星光庆典', '成长照片，飞向星光', '烟花、彩带和所有祝福一起亮起。'],
        ['07 · 生日快乐', `祝 ${birthdayProfile.nickname} 生日快乐`, birthdayProfile.familyBlessing || '愿新的一岁，平安、好奇、闪闪发光。'],
    ];
    const [step, title, message] = stages[birthdayStage - 1];
    document.getElementById('ceremony-step').textContent = step;
    document.getElementById('ceremony-title').textContent = title;
    document.getElementById('ceremony-message').textContent = message;
    document.getElementById('ceremony-next').textContent = birthdayStage === 7 ? '重新播放' : '下一步';
}

function loadBirthdayMusic(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (birthdayAudio) birthdayAudio.pause();
    birthdayAudio = new Audio(URL.createObjectURL(file));
    birthdayAudio.loop = true;
    birthdayAudio.volume = 0.55;
    document.getElementById('birthday-music-toggle').disabled = false;
    toast('本地音乐已载入，默认保持静音');
}

function toggleBirthdayMusic() {
    if (!birthdayAudio) return;
    const button = document.getElementById('birthday-music-toggle');
    if (birthdayAudio.paused) { birthdayAudio.play(); button.textContent = '暂停音乐'; }
    else { birthdayAudio.pause(); button.textContent = '播放音乐'; }
}

async function toggleFullscreen() {
    if (document.body.classList.contains('presentation-mode')) return exitPresentation();
    presentationRequested = true;
    document.body.classList.add('presentation-mode');
    document.querySelector('#fullscreen-btn b').textContent = '退出全屏';
    try {
        await document.documentElement.requestFullscreen();
    } catch (error) {
        console.warn('[huiba] 无法进入全屏', error);
        toast('已进入沉浸展示；按 F11 可使用浏览器全屏');
    }
}

async function exitPresentation() {
    presentationRequested = false;
    if (document.fullscreenElement) await document.exitFullscreen();
    document.body.classList.remove('presentation-mode');
    document.querySelector('#fullscreen-btn b').textContent = '全屏';
}

function syncPresentationMode() {
    const active = Boolean(document.fullscreenElement);
    if (active) document.body.classList.add('presentation-mode');
    else if (!presentationRequested) document.body.classList.remove('presentation-mode');
    document.querySelector('#fullscreen-btn b').textContent = active ? '退出全屏' : '全屏';
}

async function toggleCamera() {
    const wrapper = document.getElementById('webcam-wrapper');
    const label = document.querySelector('#camera-btn b');
    if (cameraEnabled) {
        stopGestures();
        cameraEnabled = false;
        wrapper.style.display = 'none';
        label.textContent = '开启摄像头';
        toast('摄像头资源已释放');
        return;
    }
    label.textContent = '正在开启';
    wrapper.style.display = '';
    const ok = await Promise.race([
        initGestures(),
        new Promise((resolve) => setTimeout(() => resolve(false), 15000)),
    ]);
    cameraEnabled = ok;
    label.textContent = ok ? '关闭摄像头' : '开启摄像头';
    if (ok) toast('摄像头已重新开启');
    else { stopGestures(); wrapper.style.display = 'none'; toast('摄像头开启失败，请重试'); }
}

function hasSeenOnboarding() {
    try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; }
}
function toggleOnboarding(show) {
    onboardingEl.hidden = !show;
    if (!show) try { localStorage.setItem(SEEN_KEY, '1'); } catch {}
}

function onKeyDown(event) {
    if (/INPUT|TEXTAREA/.test(event.target.tagName) || event.metaKey || event.ctrlKey || event.altKey || isDemoMode()) return;
    if (event.key === 'Escape') {
        if (!document.getElementById('ceremony-overlay').hidden || !document.getElementById('birthday-settings').hidden) closeBirthdayCeremony();
        else if (document.body.classList.contains('presentation-mode')) exitPresentation();
        else toggleOnboarding(false);
        return;
    }
    if (event.key.toLowerCase() === 'h') document.body.classList.toggle('ui-hidden-all');
    if (event.key.toLowerCase() === 'd') document.body.classList.toggle('debug-visible');
    if (event.key.toLowerCase() === 't') { STATE.mode = 'TREE'; STATE.focusTarget = null; }
    if (event.key.toLowerCase() === 's') { STATE.mode = 'SCATTER'; STATE.focusTarget = null; }
    if (event.key.toLowerCase() === 'w') togglePhotoWall();
}

function toast(text) {
    const el = document.getElementById('toast');
    el.textContent = text; el.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 1800);
}

export function setStatus(text) { if (statusEl) statusEl.textContent = text; }
export function setDebug(text) { if (debugEl) debugEl.textContent = text; }
export function hideLoader() {
    const loader = document.getElementById('loader');
    if (!loader) return;
    loader.style.opacity = '0'; setTimeout(() => loader.remove(), 800);
}
