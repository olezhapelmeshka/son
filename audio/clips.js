// Звуковые вставки игры. files — список записей audio/<имя>.js (base64), их делает скрипт подготовки.
// Пустой список — записей нет, игра использует запасной синтезированный вариант.
window.G_CLIPS = window.G_CLIPS || { data: {} };
G_CLIPS.files = ["vpch2"];
(function () {
  for (const f of G_CLIPS.files) {
    const s = document.createElement('script');
    s.src = 'audio/' + f + '.js';
    s.onload = () => { if (window.G && G.audio && G.audio.loadClips) G.audio.loadClips(); };
    document.head.appendChild(s);
  }
})();
