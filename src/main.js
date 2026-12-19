import jsQR from 'jsqr';
import './style.css';

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('canvas');
const context = canvas.getContext('2d', { willReadFrequently: true });
let stream = null;
let running = false;
let starting = false;
let generation = 0;
let facing = 'environment';
let frame = 0;
let lastScan = 0;
let lastResult = '';
let uploadGeneration = 0;
let lastCameraCode = null;
let lastCameraSeen = -Infinity;
let resumeOnVisible = false;

function message(text, error = false) {
  $('message').textContent = text;
  $('message').classList.toggle('error', error);
  $('message').hidden = !text;
}

function stopCamera() {
  resumeOnVisible = false;
  generation++;
  running = false;
  starting = false;
  cancelAnimationFrame(frame);
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  lastCameraCode = null;
  lastCameraSeen = -Infinity;
  video.srcObject = null;
  $('camera-placeholder').hidden = false;
  $('start-camera').disabled = false;
  $('start-camera').textContent = '◎ 카메라 시작';
  $('switch-camera').hidden = true;
  $('camera-status').textContent = '카메라 대기 중';
}

function showResult(text) {
  lastResult = text;
  $('result-text').textContent = text || '(빈 QR 코드)';
  $('empty-result').hidden = true;
  $('filled-result').hidden = false;
  $('result-badge').textContent = 'SCANNED';
  let url;
  try { url = new URL(text); } catch { /* Plain text QR. */ }
  const safeLink = url && ['https:', 'http:'].includes(url.protocol);
  $('result-type').textContent = safeLink ? '↗ 웹사이트 링크' : '▤ 텍스트';
  $('open-link').hidden = !safeLink;
  if (safeLink) $('open-link').href = url.href;
  else $('open-link').removeAttribute('href');
  $('copy-result').textContent = '결과 복사';
}

function decode(source, width, height) {
  const ratio = Math.min(1, 1800 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' });
}

function scan(time) {
  if (!running) return;
  if (video.readyState >= 2 && video.videoWidth && time - lastScan > 180) {
    lastScan = time;
    const result = decode(video, video.videoWidth, video.videoHeight);
    if (result) {
      if (result.data !== lastCameraCode || time - lastCameraSeen > 1000) {
        showResult(result.data);
        message('QR 코드를 인식했어요. 카메라는 계속 스캔 중입니다. 다음 코드를 비춰주세요.');
      }
      lastCameraCode = result.data;
      lastCameraSeen = time;
    }
  }
  frame = requestAnimationFrame(scan);
}

async function startCamera() {
  if (starting) return;
  if (running) { stopCamera(); return; }
  message('');
  if (!navigator.mediaDevices?.getUserMedia) {
    message('카메라를 사용할 수 없습니다. HTTPS 주소로 접속하거나 이미지 업로드를 이용해주세요.', true);
    return;
  }
  starting = true;
  const ticket = ++generation;
  $('start-camera').disabled = true;
  $('start-camera').textContent = '카메라 연결 중…';
  try {
    const next = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    if (ticket !== generation) { next.getTracks().forEach((track) => track.stop()); return; }
    stream = next;
    video.srcObject = stream;
    await video.play();
    if (ticket !== generation) return;
    running = true;
    starting = false;
    $('camera-placeholder').hidden = true;
    $('start-camera').disabled = false;
    $('start-camera').textContent = '■ 카메라 중지';
    $('switch-camera').hidden = false;
    $('camera-status').textContent = '연속 인식 중';
    frame = requestAnimationFrame(scan);
  } catch (error) {
    if (ticket !== generation) return;
    stopCamera();
    const errors = {
      NotAllowedError: '카메라 권한이 필요합니다. 브라우저의 사이트 설정에서 카메라를 허용해주세요.',
      NotFoundError: '연결된 카메라를 찾지 못했어요. 이미지 업로드를 이용해주세요.',
      NotReadableError: '카메라를 사용할 수 없어요. 다른 앱에서 사용 중인지 확인해주세요.'
    };
    message(errors[error.name] || '카메라 연결에 실패했어요. 다시 시도하거나 이미지 업로드를 이용해주세요.', true);
  }
}

function selectTab(mode) {
  if (mode === 'upload') stopCamera();
  else uploadGeneration++;
  for (const name of ['camera', 'upload']) {
    const active = mode === name;
    $(name + '-tab').setAttribute('aria-selected', String(active));
    $(name + '-tab').tabIndex = active ? 0 : -1;
    $(name + '-panel').hidden = !active;
  }
  message('');
}

async function readFile(file) {
  if (!file) return;
  const ticket = ++uploadGeneration;
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) { message('PNG, JPG, WEBP, GIF, BMP 이미지 파일을 선택해주세요.', true); return; }
  if (file.size > 20 * 1024 * 1024) { message('20MB 이하의 이미지를 선택해주세요.', true); return; }
  message('이미지에서 QR 코드를 찾고 있어요…');
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    if (ticket !== uploadGeneration) return;
    if (image.naturalWidth * image.naturalHeight > 64_000_000) throw new Error('Image too large');
    const result = decode(image, image.naturalWidth, image.naturalHeight);
    if (!result) { message('QR 코드를 찾지 못했어요. 코드 전체가 선명하게 보이는 이미지로 다시 시도해주세요.', true); return; }
    showResult(result.data);
    message('QR 코드를 인식했어요. 결과를 확인해주세요.');
  } catch {
    if (ticket === uploadGeneration) message('이미지를 읽을 수 없어요. 다른 이미지로 다시 시도해주세요.', true);
  } finally { URL.revokeObjectURL(objectUrl); }
}

$('start-camera').addEventListener('click', startCamera);
$('switch-camera').addEventListener('click', () => { facing = facing === 'environment' ? 'user' : 'environment'; stopCamera(); startCamera(); });
for (const mode of ['camera', 'upload']) {
  $(mode + '-tab').addEventListener('click', () => selectTab(mode));
  $(mode + '-tab').addEventListener('keydown', (event) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 'camera' : event.key === 'End' ? 'upload' : mode === 'camera' ? 'upload' : 'camera';
      selectTab(next); $(next + '-tab').focus();
    }
  });
}
$('file-input').addEventListener('change', (event) => { readFile(event.target.files[0]); event.target.value = ''; });
for (const name of ['dragenter', 'dragover']) $('dropzone').addEventListener(name, (event) => { event.preventDefault(); $('dropzone').classList.add('dragover'); });
for (const name of ['dragleave', 'drop']) $('dropzone').addEventListener(name, (event) => { event.preventDefault(); $('dropzone').classList.remove('dragover'); });
$('dropzone').addEventListener('drop', (event) => readFile(event.dataTransfer.files[0]));
$('copy-result').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(lastResult); $('copy-result').textContent = '복사했어요 ✓'; }
  catch { message('자동 복사를 사용할 수 없어요. 결과 텍스트를 선택해 복사해주세요.', true); }
});
$('reset-result').addEventListener('click', () => { lastResult = ''; $('result-text').textContent = ''; $('open-link').removeAttribute('href'); $('filled-result').hidden = true; $('empty-result').hidden = false; $('result-badge').textContent = 'READY'; message(''); });
$('reset-result').addEventListener('click', () => { lastCameraCode = null; lastCameraSeen = -Infinity; });

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    const shouldResume = running || starting || resumeOnVisible;
    stopCamera();
    resumeOnVisible = shouldResume;
  } else if (resumeOnVisible && !$('camera-panel').hidden) {
    resumeOnVisible = false;
    startCamera();
  }
});
window.addEventListener('pagehide', stopCamera);
