"use strict";

// Start a comparison together and stop when the shortest clip ends.
const media = [...document.querySelectorAll("audio, video")];
const cards = [...document.querySelectorAll(".generation-card")];
const mediaStatus = document.getElementById("media-status");
const setStatus = text => { mediaStatus.textContent = text; };
let activeGroup = null;
let generation = 0;
const groupText = (card, text) => {
  card.querySelector(".group-status").textContent = text;
};
const videosIn = card => [...card.querySelectorAll("video")];

function endGroup(message = "", except = null) {
  generation++;
  const group = activeGroup;
  activeGroup = null;
  if (!group) return;
  group.card.removeAttribute("aria-busy");
  group.card.querySelector(".compare-play").disabled = false;
  group.videos.forEach(video => {
    if (video !== except) video.pause();
    video.muted = group.savedMutes.get(video);
  });
  groupText(group.card, message);
}

function pauseAll(except = null) {
  endGroup("", except);
  media.forEach(player => { if (player !== except) player.pause(); });
}

function applyGroupSound(group) {
  const selected = group.card.querySelector(".sound-select").value;
  group.videos.forEach(video => {
    const muted = selected === "none" || video.dataset.method !== selected;
    if (video.muted !== muted) video.muted = muted;
  });
}

function ready(video) {
  if (video.readyState >= 3) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener("canplay", done);
      video.removeEventListener("error", failed);
    };
    const done = () => { cleanup(); resolve(); };
    const failed = () => { cleanup(); reject(new Error("A video could not be loaded")); };
    const timer = setTimeout(failed, 20000);
    video.addEventListener("canplay", done, { once: true });
    video.addEventListener("error", failed, { once: true });
    video.preload = "auto";
    if (video.readyState === 0) video.load();
  });
}

async function playTogether(card) {
  pauseAll();
  const videos = videosIn(card);
  const token = ++generation;
  const group = { card, videos, running: false, savedMutes: new Map(videos.map(v => [v, v.muted])) };
  activeGroup = group;
  card.setAttribute("aria-busy", "true");
  card.querySelector(".compare-play").disabled = true;
  groupText(card, "Loading videos…");
  try {
    await Promise.all(videos.map(ready));
    if (token !== generation || activeGroup !== group) return;
    videos.forEach(video => { video.currentTime = 0; video.playbackRate = 1; });
    applyGroupSound(group);
    await Promise.all(videos.map(video => video.play()));
    if (token !== generation || activeGroup !== group) return;
    group.running = true;
    card.removeAttribute("aria-busy");
    card.querySelector(".compare-play").disabled = false;
    groupText(card, "");
    setStatus(`Comparing example ${card.dataset.sample}.`);
  } catch (error) {
    if (activeGroup === group) {
      endGroup("Unable to start all three videos. Try again, or use their individual play controls.");
    }
  }
}

media.forEach(player => {
  const card = player.closest(".generation-card");
  const label = player.getAttribute("aria-label");
  player.addEventListener("play", () => {
    if (card.hidden) { player.pause(); return; }
    if (!(activeGroup && activeGroup.card === card && player.tagName === "VIDEO")) {
      pauseAll(player);
      setStatus(`Now playing: ${label}.`);
    }
    groupText(card, "");
  });
  player.addEventListener("pause", () => {
    if (activeGroup && activeGroup.running && activeGroup.card === card && player.tagName === "VIDEO" && player.paused) {
      endGroup();
    }
  });
  player.addEventListener("ended", () => {
    if (activeGroup && activeGroup.card === card && player.tagName === "VIDEO") {
      endGroup();
    }
  });
  // Native unmute within a group also switches the chosen track, preventing overlap.
  player.addEventListener("volumechange", () => {
    if (activeGroup && activeGroup.card === card && player.tagName === "VIDEO" && !player.muted) {
      card.querySelector(".sound-select").value = player.dataset.method;
      applyGroupSound(activeGroup);
    }
  });
  const onError = () => {
    if (activeGroup && activeGroup.card === card && player.tagName === "VIDEO") endGroup();
    groupText(card, `${label} could not be loaded. Try the download link.`);
  };
  player.addEventListener("error", onError);
  player.querySelector("source").addEventListener("error", onError);
});

cards.forEach(card => {
  card.querySelector(".compare-play").addEventListener("click", () => playTogether(card));
  card.querySelector(".compare-pause").addEventListener("click", () => {
    if (activeGroup && activeGroup.card === card) endGroup();
    card.querySelectorAll("audio,video").forEach(player => player.pause());
    setStatus("Paused.");
  });
  card.querySelector(".compare-reset").addEventListener("click", () => {
    if (activeGroup && activeGroup.card === card) endGroup();
    card.querySelectorAll("audio,video").forEach(player => {
      player.pause();
      if (player.readyState >= 1) player.currentTime = 0;
    });
    groupText(card, "");
    setStatus("Reset to the start.");
  });
  card.querySelector(".sound-select").addEventListener("change", () => {
    if (activeGroup && activeGroup.card === card) applyGroupSound(activeGroup);
  });
});

// Real fragment links preserve existing bookmarks, back/forward navigation
// and access to every example when scripting is unavailable.
const showcase = document.getElementById("showcase");
const scenes = [...showcase.querySelectorAll(".scenes a")];
let currentCard;

function selectScene(card) {
  if (currentCard === card) return;
  if (currentCard) {
    pauseAll();
    groupText(currentCard, "");
  }
  currentCard = card;
  for (const item of cards) item.hidden = item !== card;
  // Wait to request other scenes' voice samples until their first visit.
  for (const audio of card.querySelectorAll("audio")) audio.preload = "metadata";
  for (const link of scenes) {
    if (link.hash === "#" + card.id) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
  setStatus(card.querySelector("h3").textContent);
}

function restoreScene() {
  const match = cards.find(card => location.hash === "#" + card.id);
  if (match) selectScene(match);
  else if (!currentCard || !location.hash) selectScene(cards[0]);
}

for (const link of scenes) {
  link.addEventListener("click", event => {
    if (event.button || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    const card = cards.find(item => "#" + item.id === link.hash);
    if (!card) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, "", link.hash);
    selectScene(card);
  });
}
window.addEventListener("hashchange", restoreScene);
restoreScene();
showcase.classList.add("enhanced");
