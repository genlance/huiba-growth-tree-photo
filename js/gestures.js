/**
 * MediaPipe 手势识别。
 *
 * 设计前提：这一整块都是「锦上添花」。没有摄像头、用户拒绝授权、CDN 连不上，
 * 都只会让手势失效，绝不能影响 3D 场景的渲染 —— 旧版本把 `await initMediaPipe()`
 * 放在 init() 里且没有兜底，模型下载一失败就永远停在 loading 界面。
 */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { CONFIG, STATE } from './config.js';
import { particleSystem } from './particle.js';
import { setStatus, setDebug } from './ui.js';

const WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm';
const MODEL_PATH =
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const MODE_LABEL = {
    TREE: '握拳 · 聚成树',
    SCATTER: '张开 · 星云',
    FOCUS: '捏合 · 看照片',
    WALL: '双手张开 · 照片墙',
};

// 连续出错多少帧才提示用户（偶发单帧失败不值得打扰）
const ERROR_LIMIT = 30;

let handLandmarker = null;
let video = null;
let lastVideoTime = -1;
let consecutiveErrors = 0;
let cameraActive = true;
let gestureSession = 0;
let twoHandOpenFrames = 0;
let wallCooldownUntil = 0;
let wallExitFrames = 0;
let wallEnteredAt = 0;

window.addEventListener('huiba:photo-wall', (event) => {
    if (event.detail?.enabled) {
        wallEnteredAt = performance.now();
        wallExitFrames = 0;
    }
});

/** @returns {Promise<boolean>} 手势是否成功启用 */
export async function initGestures() {
    const session = ++gestureSession;
    cameraActive = true;
    video = document.getElementById('webcam');

    try {
        const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
        handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numHands: 2,
        });
        if (!cameraActive || session !== gestureSession) {
            handLandmarker?.close?.();
            handLandmarker = null;
            return false;
        }
    } catch (err) {
        console.warn('[tree] 手势模型加载失败，仅鼠标模式可用', err);
        disableWebcamUI('手势模型加载失败 · 鼠标仍可操作');
        return false;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
        disableWebcamUI('此浏览器不支持摄像头 · 鼠标仍可操作');
        return false;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
        });
        if (!cameraActive || session !== gestureSession) {
            stream.getTracks().forEach((track) => track.stop());
            return false;
        }
        video.srcObject = stream;
        video.addEventListener('loadeddata', predictWebcam, { once: true });
        setStatus('摄像头已开启，伸手试试');
        return true;
    } catch (err) {
        console.warn('[tree] 摄像头不可用', err);
        disableWebcamUI('摄像头不可用 · 鼠标仍可操作');
        return false;
    }
}

function disableWebcamUI(message) {
    const wrapper = document.getElementById('webcam-wrapper');
    if (wrapper) wrapper.style.display = 'none';
    setStatus(message);
}

function predictWebcam() {
    // rAF 必须排在最前：一旦 detectForVideo 抛错（video 尚未就绪、GPU 上下文
    // 丢失、ROI 异常），循环就再也排不上队，手势会在余下的整个会话里静默失效。
    if (!cameraActive) return;
    requestAnimationFrame(predictWebcam);

    if (!handLandmarker || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    try {
        processGestures(handLandmarker.detectForVideo(video, performance.now()));
    } catch (err) {
        // 偶发一帧失败无所谓，下一帧再来；连续失败才值得提醒
        if (++consecutiveErrors === ERROR_LIMIT) {
            console.warn(`[tree] 手势识别连续 ${ERROR_LIMIT} 帧出错，已降级为鼠标操作`, err);
            setStatus('手势识别异常 · 鼠标仍可操作');
        }
        return;
    }

    consecutiveErrors = 0;
}

export function stopGestures() {
    gestureSession++;
    cameraActive = false;
    if (video?.srcObject) {
        video.srcObject.getTracks().forEach((track) => track.stop());
        video.srcObject = null;
    }
    handLandmarker?.close?.();
    handLandmarker = null;
    STATE.hand.detected = false;
}

/**
 * 用「相对比例」而非绝对像素距离判定手势，
 * 这样手离摄像头远近不同也能稳定识别。
 */
function processGestures(result) {
    if (!result.landmarks?.length) {
        STATE.hand.detected = false;
        STATE.spreadActive = false;
        STATE.spreadProgress = 0;
        twoHandOpenFrames = 0;
        setStatus('未检测到手');
        setDebug('—');
        return;
    }

    const openness = result.landmarks.slice(0, 2).map((points) => {
        const base = Math.hypot(points[9].x - points[0].x, points[9].y - points[0].y) || 1;
        return [points[8], points[12], points[16], points[20]].reduce((sum, t) => sum + Math.hypot(t.x - points[0].x, t.y - points[0].y), 0) / 4 / base;
    });
    if (openness.length === 2 && openness.every((ratio) => ratio > CONFIG.gestures.openExtensionRatio) && STATE.gestureControlMode === 'magic') {
        const palms = result.landmarks.slice(0, 2).map((points) => ({
            x: points[9].x,
            y: points[9].y,
            size: Math.hypot(points[9].x - points[0].x, points[9].y - points[0].y) || .08,
        }));
        const distance = Math.hypot(palms[0].x - palms[1].x, palms[0].y - palms[1].y);
        const raw = (distance / ((palms[0].size + palms[1].size) * .5) - 1.45) / 3.2;
        const normalized = Math.max(0, Math.min(1, raw));
        STATE.spreadProgress += (normalized - STATE.spreadProgress) * .16;
        STATE.spreadActive = true;
        STATE.mode = 'TREE';
        STATE.focusTarget = null;
        twoHandOpenFrames = normalized > .78 ? twoHandOpenFrames + 1 : 0;
        if (twoHandOpenFrames >= 18 && performance.now() > wallCooldownUntil) {
            twoHandOpenFrames = 0;
            STATE.spreadActive = false;
            STATE.spreadProgress = 0;
            wallCooldownUntil = performance.now() + 1800;
            STATE.mode = 'WALL';
            window.dispatchEvent(new CustomEvent('huiba:photo-wall-request', { detail: { source: 'gesture' } }));
            setStatus(MODE_LABEL.WALL);
            return;
        }
        setStatus(`连续聚散 · ${Math.round(STATE.spreadProgress * 100)}%`);
        return;
    }
    if (openness.length === 2 && openness.every((ratio) => ratio > CONFIG.gestures.openExtensionRatio)) {
        twoHandOpenFrames++;
        if (twoHandOpenFrames >= 5 && performance.now() > wallCooldownUntil) {
            wallCooldownUntil = performance.now() + 1800;
            STATE.mode = 'WALL';
            STATE.spreadActive = false;
            STATE.spreadProgress = 0;
            STATE.focusTarget = null;
            window.dispatchEvent(new CustomEvent('huiba:photo-wall-request', { detail: { source: 'gesture' } }));
        }
        setStatus(MODE_LABEL.WALL);
        return;
    }
    twoHandOpenFrames = 0;
    if (STATE.gestureControlMode === 'classic') STATE.spreadActive = false;
    const lm = result.landmarks[0];
    const wrist = lm[0];
    const middleMCP = lm[9];   // 中指指根

    // 以「手腕→中指指根」为基准长度，抵消远近带来的尺度差异。
    // 这道门槛必须在写 STATE.hand 之前：手太小说明人离得很远或识别不稳，
    // 此时的坐标抖得厉害，一旦写进去就会直接甩动 SCATTER 模式下的视角。
    const handSize = Math.hypot(middleMCP.x - wrist.x, middleMCP.y - wrist.y);
    if (handSize < CONFIG.gestures.minHandSize) {
        STATE.hand.detected = false;
        return;
    }

    STATE.hand.detected = true;

    // 取负号做镜像：预览画面用 CSS scaleX(-1) 翻转过（照镜子的直觉），
    // 而 MediaPipe 给的是未翻转的原始坐标。不翻的话，用户看着预览里手往右移，
    // 树却往反方向转 —— 画面和操作对不上。
    STATE.hand.x = -(middleMCP.x - 0.5) * 2;
    STATE.hand.y = (middleMCP.y - 0.5) * 2;

    const tips = [lm[8], lm[12], lm[16], lm[20]];
    const avgTipDist =
        tips.reduce((sum, t) => sum + Math.hypot(t.x - wrist.x, t.y - wrist.y), 0) / tips.length;

    const extensionRatio = avgTipDist / handSize;
    const pinchRatio = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y) / handSize;

    setDebug(
        `size ${handSize.toFixed(3)} · ext ${extensionRatio.toFixed(2)} · pinch ${pinchRatio.toFixed(2)}`
    );

    const g = CONFIG.gestures;

    // 照片墙保持稳定，避免第二只手偶尔丢失就立刻触发“单掌散开”。
    // 但连续握拳 5 帧可以明确返回聚合状态，形成完整的手势闭环。
    if (STATE.mode === 'WALL') {
        const exitArmed = performance.now() - wallEnteredAt > 2500;
        wallExitFrames = exitArmed && extensionRatio < g.fistExtensionRatio ? wallExitFrames + 1 : 0;
        if (wallExitFrames >= 5) {
            wallExitFrames = 0;
            STATE.mode = 'TREE';
            STATE.focusTarget = null;
            window.dispatchEvent(new CustomEvent('huiba:photo-wall-exit', { detail: { source: 'gesture' } }));
            setStatus('握拳 · 返回聚合');
        } else setStatus('照片墙 · 握拳返回');
        return;
    }

    // 先判握拳：否则大拇指贴近食指时会被误判成「捏合」
    if (extensionRatio < g.fistExtensionRatio) {
        STATE.spreadActive = false;
        STATE.mode = 'TREE';
        STATE.focusTarget = null;
    } else if (pinchRatio < g.pinchRatio) {
        STATE.spreadActive = false;
        if (STATE.mode !== 'FOCUS') {
            STATE.mode = 'FOCUS';
            const photos = particleSystem.filter((p) => p.type === 'PHOTO');
            STATE.focusTarget = photos.length
                ? photos[Math.floor(Math.random() * photos.length)].mesh
                : null;
        }
    } else if (extensionRatio > g.openExtensionRatio) {
        STATE.spreadActive = false;
        STATE.mode = 'SCATTER';
        STATE.focusTarget = null;
    }

    setStatus(MODE_LABEL[STATE.mode] ?? STATE.mode);
}
