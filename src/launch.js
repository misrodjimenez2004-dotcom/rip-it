const splash = document.querySelector('#developer-splash');
const title = document.querySelector('#title-screen');
const desk = document.querySelector('#desk');
const play = document.querySelector('#play-game');
const music = document.querySelector('#title-music');
const tune = new Audio('/audio/title-theme.mp3');
tune.loop = true;
tune.volume = 0.36;
desk.inert = true;

setTimeout(() => {
  title.hidden = false;
  splash.classList.add('leaving');
  setTimeout(() => splash.remove(), 380);
  play.focus({ preventScroll: true });
}, 1930);

music.addEventListener('click', async () => {
  if (!tune.paused) {
    tune.pause();
  } else {
    try {
      await tune.play();
    } catch {
      // Browsers can require a new gesture after an interrupted playback request.
    }
  }
  music.textContent = tune.paused ? 'MUSIC OFF' : 'MUSIC ON';
  music.setAttribute('aria-pressed', String(!tune.paused));
});

play.addEventListener('click', () => {
  tune.pause();
  title.classList.add('leaving');
  desk.inert = false;
  play.disabled = true;
  music.disabled = true;
  setTimeout(() => title.remove(), 380);
});
