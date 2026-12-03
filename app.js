const audio = document.getElementById('audio');
const fileInput = document.getElementById('fileInput');
const playlistEl = document.getElementById('playlist');
const emptyState = document.getElementById('emptyState');
const titleEl = document.getElementById('trackTitle');
const artistEl = document.getElementById('trackArtist');
const playBtn = document.getElementById('playBtn');
const seekBar = document.getElementById('seekBar');
const currentTimeEl = document.getElementById('currentTime');
const durationEl = document.getElementById('duration');
const disc = document.querySelector('.disc');

let tracks = [];
let currentIndex = -1;
let shuffle = false;
let repeat = false;
let deferredPrompt = null;
const DB_NAME = 'binyaz-music-db';
const STORE = 'tracks';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbAction(mode, action, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    const req = action === 'getAll' ? store.getAll() : action === 'put' ? store.put(value) : store.delete(value);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}
function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '00:00';
  const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60);
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}
function cleanName(name) { return name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '); }

async function loadLibrary() {
  try {
    const saved = await dbAction('readonly', 'getAll');
    tracks = saved.sort((a,b) => a.addedAt - b.addedAt);
    renderPlaylist();
  } catch (e) {
    console.warn('ذخیره‌سازی محلی در دسترس نیست:', e);
  }
}
fileInput.addEventListener('change', async (event) => {
  const files = [...event.target.files].filter(f => f.type.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|flac)$/i.test(f.name));
  for (const file of files) {
    const item = { id: crypto.randomUUID(), name: cleanName(file.name), artist: 'فایل محلی', file, addedAt: Date.now() };
    tracks.push(item);
    try { await dbAction('readwrite', 'put', item); } catch (e) { console.warn(e); }
  }
  renderPlaylist();
  if (currentIndex === -1 && tracks.length) playTrack(0);
  fileInput.value = '';
});
function renderPlaylist() {
  playlistEl.innerHTML = '';
  emptyState.hidden = tracks.length > 0;
  tracks.forEach((track, index) => {
    const li = document.createElement('li');
    li.className = `track${index === currentIndex ? ' active' : ''}`;
    li.innerHTML = `<span class="track-number">${String(index+1).padStart(2,'0')}</span>
      <div class="track-info"><div class="track-name"></div><div class="track-meta">فایل صوتی محلی</div></div>
      <div class="track-actions"><button class="favorite" aria-label="علاقه‌مندی" title="علاقه‌مندی">♡</button><button class="remove" aria-label="حذف" title="حذف">✕</button></div>`;
    li.querySelector('.track-name').textContent = track.name;
    li.addEventListener('click', (e) => {
      if (e.target.closest('.track-actions')) return;
      playTrack(index);
    });
    li.querySelector('.remove').addEventListener('click', async () => {
      const wasCurrent = index === currentIndex;
      if (wasCurrent) { audio.pause(); audio.removeAttribute('src'); currentIndex = -1; }
      await dbAction('readwrite', 'delete', track.id).catch(()=>{});
      tracks.splice(index, 1);
      if (wasCurrent && tracks.length) playTrack(Math.min(index, tracks.length-1));
      else if (index < currentIndex) currentIndex--;
      renderPlaylist();
      if (!tracks.length) resetPlayer();
    });
    li.querySelector('.favorite').addEventListener('click', (e) => {
      e.currentTarget.classList.toggle('active');
      e.currentTarget.textContent = e.currentTarget.classList.contains('active') ? '♥' : '♡';
    });
    playlistEl.appendChild(li);
  });
}
function resetPlayer() {
  titleEl.textContent = 'هنوز آهنگی انتخاب نشده';
  artistEl.textContent = 'آهنگ‌های خودت را اضافه کن';
  playBtn.textContent = '▶'; disc.classList.remove('playing');
  seekBar.value = 0; currentTimeEl.textContent = durationEl.textContent = '00:00';
}
function playTrack(index) {
  if (!tracks.length) return;
  currentIndex = (index + tracks.length) % tracks.length;
  const track = tracks[currentIndex];
  if (audio.dataset.trackId) URL.revokeObjectURL(audio.src);
  audio.src = URL.createObjectURL(track.file);
  audio.dataset.trackId = track.id;
  titleEl.textContent = track.name;
  artistEl.textContent = track.artist || 'فایل محلی';
  renderPlaylist();
  audio.play().then(updatePlayState).catch(updatePlayState);
}
function updatePlayState() {
  const playing = !audio.paused;
  playBtn.textContent = playing ? 'Ⅱ' : '▶';
  disc.classList.toggle('playing', playing);
}
playBtn.addEventListener('click', () => {
  if (currentIndex === -1) { if (tracks.length) playTrack(0); return; }
  audio.paused ? audio.play() : audio.pause();
});
audio.addEventListener('play', updatePlayState);
audio.addEventListener('pause', updatePlayState);
document.getElementById('nextBtn').addEventListener('click', nextTrack);
document.getElementById('prevBtn').addEventListener('click', () => {
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  playTrack(currentIndex - 1);
});
function nextTrack() {
  if (!tracks.length) return;
  playTrack(shuffle && tracks.length > 1 ? randomIndex() : currentIndex + 1);
}
function randomIndex() {
  let n = currentIndex;
  while (n === currentIndex) n = Math.floor(Math.random() * tracks.length);
  return n;
}
audio.addEventListener('ended', () => {
  if (repeat) { audio.currentTime = 0; audio.play(); }
  else if (currentIndex < tracks.length - 1 || shuffle) nextTrack();
  else updatePlayState();
});
audio.addEventListener('loadedmetadata', () => durationEl.textContent = formatTime(audio.duration));
audio.addEventListener('timeupdate', () => {
  currentTimeEl.textContent = formatTime(audio.currentTime);
  if (Number.isFinite(audio.duration) && audio.duration) seekBar.value = audio.currentTime / audio.duration * 100;
});
seekBar.addEventListener('input', () => { if (audio.duration) audio.currentTime = seekBar.value / 100 * audio.duration; });
document.getElementById('volumeBar').addEventListener('input', e => audio.volume = Number(e.target.value));
document.getElementById('shuffleBtn').addEventListener('click', e => {
  shuffle = !shuffle; e.currentTarget.classList.toggle('active', shuffle);
});
document.getElementById('repeatBtn').addEventListener('click', e => {
  repeat = !repeat; e.currentTarget.classList.toggle('active', repeat);
});
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); deferredPrompt = e; document.getElementById('installBtn').hidden = false;
});
document.getElementById('installBtn').addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt(); await deferredPrompt.userChoice;
  deferredPrompt = null; document.getElementById('installBtn').hidden = true;
});
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.error));
}
loadLibrary();