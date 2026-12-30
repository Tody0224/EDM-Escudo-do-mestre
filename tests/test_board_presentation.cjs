const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

function createBoardContext() {
  const messages = [];
  const alerts = [];
  const status = { textContent: "" };
  const state = {
    activeCampaignId: 1,
    boardGameMode: true,
    boardSceneId: 1,
    boardSceneHistory: [],
    scene_links: [],
    campaign_sounds: [],
    scenes: [{ id: 1, campaign_id: 1, position: 0 }, { id: 2, campaign_id: 1, position: 1 }]
  };
  const context = vm.createContext({
    state,
    URL,
    URLSearchParams,
    document: { getElementById: () => null },
    window: {
      location: { href: "http://127.0.0.1/?board_game_scene=1" },
      history: { replaceState(_state, _title, url) { this.url = url; } },
      addEventListener() {},
      setTimeout,
      clearTimeout
    },
    boardSyncChannel: { postMessage(message) { messages.push(message); } },
    $: () => status,
    alert(message) { alerts.push(message); },
    notifyUser(message) { alerts.push(message); },
    confirmAction: async () => true,
    askText: async (_msg, def) => def || ""
  });
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, "..", "web", "js", "board.js"), "utf8"),
    context
  );
  vm.runInContext("renderAll = () => {}", context);
  return { context, state, status, messages, alerts };
}

test("advancing updates the master and synchronizes the game without requiring it", async () => {
  const { context, state, messages, alerts, status } = createBoardContext();
  state.boardGameMode = false;
  const timeouts = [];
  context.window.setTimeout = (callback) => { timeouts.push(callback); return timeouts.length; };
  context.advanceBoardScene(2);
  assert.equal(state.boardSceneId, 2);
  assert.equal(messages[0].action, "scene");
  assert.equal(messages[0].sceneId, 2);
  timeouts[0]();
  assert.equal(alerts.length, 0);
  assert.match(status.textContent, /nenhuma janela de jogo respondeu/i);
  context.advanceBoardScene(1);
  assert.equal(state.boardSceneId, 2);
  assert.match(alerts[0], /não está disponível/);
});

test("advancing the master is acknowledged after the game changes scene", async () => {
  const master = createBoardContext();
  const game = createBoardContext();
  master.state.boardGameMode = false;
  master.context.advanceBoardScene(2);
  await game.context.handleBoardPresentation(master.messages[0]);
  master.context.acknowledgeBoardPresentation(
    game.messages.find((message) => message.type === "presentation-ack")
  );
  assert.equal(master.state.boardSceneId, 2);
  assert.equal(game.state.boardSceneId, 2);
  assert.match(master.status.textContent, /Cena exibida/);
});

test("returning follows the visited branch and synchronizes the game", async () => {
  const master = createBoardContext();
  const game = createBoardContext();
  master.state.boardGameMode = false;
  for (const entry of [master, game]) {
    entry.state.scenes.push({ id: 3, campaign_id: 1, position: 2 });
    entry.state.scene_links = [
      { campaign_id: 1, from_scene_id: 1, to_scene_id: 3 },
      { campaign_id: 1, from_scene_id: 2, to_scene_id: 3 }
    ];
  }
  master.context.advanceBoardScene(3);
  await game.context.handleBoardPresentation(master.messages.at(-1));
  master.context.acknowledgeBoardPresentation(game.messages.findLast((message) => message.type === "presentation-ack"));
  master.context.returnBoardScene(1);
  await game.context.handleBoardPresentation(master.messages.at(-1));
  master.context.acknowledgeBoardPresentation(game.messages.findLast((message) => message.type === "presentation-ack"));
  assert.equal(master.state.boardSceneId, 1);
  assert.equal(game.state.boardSceneId, 1);
  assert.equal(master.state.boardSceneHistory.length, 0);
  assert.match(master.status.textContent, /Cena exibida/);
  assert.equal(master.alerts.length, 0);
});

test("back navigation works without a game window and resets history on a manual scene change", () => {
  const { context, state, messages, alerts } = createBoardContext();
  const callbacks = new Map();
  let nextId = 0;
  context.window.setTimeout = (callback) => { callbacks.set(++nextId, callback); return nextId; };
  context.window.clearTimeout = (id) => callbacks.delete(id);
  state.boardGameMode = false;
  context.advanceBoardScene(2);
  context.returnBoardScene(1);
  assert.equal(state.boardSceneId, 1);
  assert.equal(messages.at(-1).sceneId, 1);
  assert.equal(callbacks.size, 1);
  callbacks.values().next().value();
  assert.equal(alerts.length, 0);
  context.advanceBoardScene(2);
  context.openSceneBoard(1);
  assert.equal(state.boardSceneHistory.length, 0);
});

test("scene acknowledgment is sent only after the game changes scene", async () => {
  const { context, state, messages } = createBoardContext();
  await context.handleBoardPresentation({
    campaignId: 1, action: "scene", sceneId: 2, requestId: "ok"
  });
  assert.equal(state.boardSceneId, 2);
  assert.match(context.window.history.url, /board_game_scene=2/);
  const ack = messages.find((message) => message.type === "presentation-ack");
  assert.equal(ack.requestId, "ok");
  assert.equal(ack.error, "");
});

test("invalid scene reports an error instead of successful transmission", async () => {
  const { context, state, messages } = createBoardContext();
  await context.handleBoardPresentation({
    campaignId: 1, action: "scene", sceneId: 999, requestId: "bad"
  });
  assert.equal(state.boardSceneId, 1);
  assert.match(messages[0].error, /não foi encontrada/);
});

test("sender displays confirmation and reports receiver errors", () => {
  const { context, status, messages, alerts } = createBoardContext();
  context.sendBoardPresentation("scene", { sceneId: 2 });
  assert.match(status.textContent, /Enviando/);
  context.acknowledgeBoardPresentation({ requestId: messages[0].requestId, error: "" });
  assert.match(status.textContent, /Cena exibida/);

  context.sendBoardPresentation("scene", { sceneId: 999 });
  context.acknowledgeBoardPresentation({
    requestId: messages[1].requestId, error: "Cena não encontrada"
  });
  assert.match(status.textContent, /Falha/);
  assert.match(alerts[0], /Cena não encontrada/);
});

test("video upload sends the file directly and enforces the 4 GB limit", async () => {
  const { context, alerts } = createBoardContext();
  const nodes = {
    boardVideoFile: { files: [{ name: "Cinemática.mp4", type: "video/mp4", size: 301 * 1024 * 1024 }] }
  };
  const uploads = [];
  context.testNodes = nodes;
  context.testUpload = (...args) => { uploads.push(args); };
  vm.runInContext(
    "$ = id => testNodes[id]; readBoardImage = async () => { throw Error('Base64 inesperado'); }; " +
    "api = async (...args) => testUpload(...args); loadAllData = async () => {}",
    context
  );
  await context.addSceneMedia(1, "video");
  assert.equal(uploads.length, 1);
  assert.match(uploads[0][0], /^\/api\/scene_media\/video\?/);
  assert.equal(new URL(uploads[0][0], "http://127.0.0.1").searchParams.get("title"), "Cinemática.mp4");
  assert.equal(uploads[0][2], nodes.boardVideoFile.files[0]);
  assert.equal(uploads[0][3], "video/mp4");
  assert.equal(alerts.length, 0);

  nodes.boardVideoFile.files[0].size = 4096 * 1024 * 1024;
  await context.addSceneMedia(1, "video");
  assert.equal(uploads.length, 2);

  nodes.boardVideoFile.files[0].size = 4096 * 1024 * 1024 + 1;
  await context.addSceneMedia(1, "video");
  assert.equal(uploads.length, 2);
  assert.match(alerts[0], /4096 MB/);
});

test("video upload infers MIME from .mp4 when browser type is empty and toggles spinner UI", async () => {
  const { context, state, alerts } = createBoardContext();
  let uploadingDuringApi = false;
  let spinnerHtmlDuringApi = "";
  const saveBtn = {
    disabled: false,
    innerHTML: "+ Salvar vídeo",
    classes: new Set(),
    classList: {
      toggle(name, active) {
        if (active) saveBtn.classes.add(name);
        else saveBtn.classes.delete(name);
      }
    }
  };
  const statusEl = { textContent: "" };
  const fileInput = { files: [{ name: "Cinematica estrangeiro.mp4", type: "", size: 2048 }], disabled: false };
  context.testNodes = {
    boardVideoFile: fileInput,
    boardVideoSaveBtn: saveBtn,
    boardVideoPresentationStatus: statusEl
  };
  context.testUpload = async () => {
    uploadingDuringApi = state.boardVideoUploading;
    spinnerHtmlDuringApi = saveBtn.innerHTML;
  };
  vm.runInContext(
    "$ = id => testNodes[id] || null; api = async (...args) => testUpload(...args); loadAllData = async () => {}",
    context
  );
  await context.addSceneMedia(1, "video");
  assert.equal(uploadingDuringApi, true);
  assert.match(spinnerHtmlDuringApi, /board-btn-spinner/);
  assert.equal(state.boardVideoUploading, false);
  assert.equal(saveBtn.disabled, false);
  assert.match(saveBtn.innerHTML, /Salvar vídeo/);
  assert.match(statusEl.textContent, /Vídeo salvo/);
  assert.equal(alerts.length, 0);
});

test("media upload derives the image title from its file name and rejects oversized names", async () => {
  const { context, alerts } = createBoardContext();
  const nodes = {
    boardImageFile: { files: [{ name: "Pista.jpeg", type: "image/jpeg", size: 10 }] }
  };
  const uploads = [];
  context.testNodes = nodes;
  context.testUpload = (...args) => { uploads.push(args); };
  vm.runInContext(
    "$ = id => testNodes[id]; readBoardImage = async () => 'data:image/jpeg;base64,AAAA'; " +
    "api = async (...args) => testUpload(...args); loadAllData = async () => {}",
    context
  );
  await context.addSceneMedia(1, "image");
  assert.equal(uploads[0][2].title, "Pista.jpeg");

  nodes.boardImageFile.files[0].size = 10 * 1024 * 1024;
  await context.addSceneMedia(1, "image");
  assert.equal(uploads.length, 2);

  nodes.boardImageFile.files[0].size = 32 * 1024 * 1024 + 1;
  await context.addSceneMedia(1, "image");
  assert.equal(uploads.length, 2);
  assert.match(alerts[0], /32 MB/);

  nodes.boardImageFile.files[0].size = 10;
  nodes.boardImageFile.files[0].name = "a".repeat(201);
  await context.addSceneMedia(1, "image");
  assert.equal(uploads.length, 2);
  assert.match(alerts[1], /nome do arquivo/);
});

test("media tabs reject files of the other kind", async () => {
  const { context, alerts } = createBoardContext();
  const nodes = {
    boardVideoFile: { files: [{ name: "imagem.png", type: "image/png", size: 10 }] },
    boardImageFile: { files: [{ name: "filme.mp4", type: "video/mp4", size: 10 }] }
  };
  context.testNodes = nodes;
  vm.runInContext("$ = id => testNodes[id]", context);
  await context.addSceneMedia(1, "video");
  assert.match(alerts[0], /Selecione um vídeo/);
  await context.addSceneMedia(1, "image");
  assert.match(alerts[1], /Selecione uma imagem/);
});

test("sound mixer plays independent tracks, preserves controls and cleans up on campaign changes", async () => {
  const { context, state, alerts } = createBoardContext();
  state.boardGameMode = false;
  state.campaign_sounds = [
    { id: 1, campaign_id: 1, title: "Chuva.mp3" },
    { id: 2, campaign_id: 1, title: "Música.ogg" }
  ];
  const players = [];
  context.Audio = class {
    constructor(src) {
      this.src = src;
      this.paused = true;
      this.volume = 1;
      this.loop = false;
      this.listeners = {};
      players.push(this);
    }
    addEventListener(name, callback) { this.listeners[name] = callback; }
    async play() { this.paused = false; this.listeners.play(); }
    pause() { this.paused = true; this.listeners.pause(); }
    removeAttribute() { this.src = ""; }
    load() { this.loaded = true; }
  };
  context.esc = (value) => String(value);
  context.$ = () => null;
  await context.toggleBoardSound(1);
  await context.toggleBoardSound(2);
  context.setBoardSoundLoop(1, true);
  context.setBoardSoundVolume(1, 0.3);
  assert.equal(players.length, 2);
  assert.equal(players[0].src, "/api/campaign_sounds/1/audio");
  assert.equal(players[0].paused, false);
  assert.equal(players[1].paused, false);
  assert.equal(players[0].loop, true);
  assert.equal(players[0].volume, 0.3);
  assert.equal(players[1].volume, 1);
  assert.match(context.renderBoardSoundPanel(), /Pausar/);
  await context.toggleBoardSound(1);
  assert.equal(players[0].paused, true);
  assert.equal(players[1].paused, false);
  state.boardSceneId = 2;
  context.syncBoardSounds();
  assert.equal(players[1].paused, false);
  state.activeCampaignId = 2;
  context.syncBoardSounds();
  assert.equal(players[1].paused, true);
  assert.equal(players[1].src, "");
  assert.equal(players[1].loaded, true);
  assert.equal(alerts.length, 0);
});

test("sound uploads use canonical MIME and report playback and upload failures", async () => {
  const { context, state, alerts } = createBoardContext();
  state.boardGameMode = false;
  state.campaign_sounds = [{ id: 1, campaign_id: 1, title: "Som.wav" }];
  const file = { name: "Som.wav", type: "", size: 12 };
  const writes = [];
  context.testNodes = { boardSoundFile: { files: [file] } };
  context.testWrite = (...args) => { writes.push(args); };
  context.Audio = class {
    constructor() { this.paused = true; }
    addEventListener() {}
    async play() { throw new Error("bloqueado"); }
  };
  vm.runInContext(
    "$ = id => testNodes[id]; api = async (...args) => testWrite(...args); loadAllData = async () => {}",
    context
  );
  await context.addCampaignSound();
  assert.equal(writes.length, 1);
  assert.equal(writes[0][2], file);
  assert.equal(writes[0][3], "audio/wav");
  assert.equal(new URL(writes[0][0], "http://127.0.0.1").searchParams.get("campaign_id"), "1");
  file.size = 4 * 1024 * 1024 * 1024 + 1;
  await context.addCampaignSound();
  assert.equal(writes.length, 1);
  assert.match(alerts[0], /4 GB/);
  await context.toggleBoardSound(1);
  assert.match(alerts[1], /bloqueado/);
});

test("game presentation uses the streaming URL while preserving old videos", async () => {
  const { context, messages } = createBoardContext();
  const elements = [];
  context.document = {
    getElementById: () => null,
    body: { appendChild() {} },
    createElement(tag) {
      const element = {
        tag, appendChild() {}, remove() {}, addEventListener() {},
        async play() {}
      };
      elements.push(element);
      return element;
    }
  };
  for (const media of [
    { scene_id: 1, kind: "video", data_url: "", video_url: "/api/scene_media/4/video" },
    { scene_id: 1, kind: "video", data_url: "data:video/mp4;base64,AAAA" }
  ]) {
    context.testMedia = media;
    vm.runInContext("api = async () => testMedia", context);
    await context.handleBoardPresentation({
      campaignId: 1, action: "media", mediaId: 4, requestId: "media"
    });

    const video = elements.filter((element) => element.tag === "video").at(-1);
    assert.equal(video.src, media.video_url || media.data_url);
    assert.equal(messages.at(-1).error, "");
  }
});

test("video controls change the game video and report state, including loop and completion", async () => {
  const { context, messages } = createBoardContext();
  let overlay = null;
  let video = null;
  context.document = {
    getElementById(id) { return id === "boardPresentation" ? overlay : null; },
    body: { appendChild(element) { overlay = element; } },
    createElement(tag) {
      const listeners = {};
      const element = {
        tag, paused: true, loop: false, volume: 1,
        appendChild() {}, querySelector() { return null; },
        remove() { if (overlay === element) overlay = null; },
        addEventListener(event, callback) { listeners[event] = callback; },
        emit(event) { listeners[event]?.(); },
        async play() { this.paused = false; this.emit("play"); },
        pause() { this.paused = true; this.emit("pause"); }
      };
      if (tag === "video") video = element;
      return element;
    }
  };
  vm.runInContext(
    "api = async () => ({ id: 4, scene_id: 1, kind: 'video', video_url: '/video' })",
    context
  );
  await context.handleBoardPresentation({
    campaignId: 1, action: "media", mediaId: 4, requestId: "media"
  });
  assert.equal(video.paused, false);

  for (const [command, value] of [["pause", null], ["volume", 0.35], ["loop", true], ["play", null]]) {
    await context.handleBoardPresentation({
      campaignId: 1, action: "video-control", mediaId: 4, command, value, requestId: command
    });
    const ack = messages.findLast((message) => message.requestId === command);
    assert.equal(ack.error, "");
  }
  assert.equal(video.paused, false);
  assert.equal(video.volume, 0.35);
  assert.equal(video.loop, true);
  assert.equal(messages.findLast((message) => message.type === "presentation-video-state").video.loop, true);
  video.emit("ended");
  assert.notEqual(overlay, null);

  await context.handleBoardPresentation({
    campaignId: 1, action: "video-control", mediaId: 4, command: "loop", value: false, requestId: "unloop"
  });
  video.emit("ended");
  assert.equal(overlay, null);
  assert.equal(messages.findLast((message) => message.type === "presentation-video-state").video, null);
  await context.handleBoardPresentation({
    campaignId: 1, action: "video-control", mediaId: 4, command: "pause", requestId: "expired"
  });
  assert.match(messages.findLast((message) => message.requestId === "expired").error, /não está mais ativo/);
});

test("downloads use the streaming URL or legacy data with the appropriate extension", async () => {
  const { context } = createBoardContext();
  const downloads = [];
  context.document = {
    body: { appendChild() {} },
    createElement() {
      return { click() { downloads.push({ href: this.href, name: this.download }); }, remove() {} };
    }
  };
  for (const media of [
    { title: "Cena 1", video_mime: "video/mp4", video_url: "/api/scene_media/4/video", data_url: "" },
    { title: "Imagem", video_mime: "", data_url: "data:image/png;base64,AAAA" },
    { title: "Pista.jpeg", video_mime: "", data_url: "data:image/jpeg;base64,AAAA" },
    { title: "Antigo", video_mime: "", data_url: "data:video/webm;base64,AAAA" }
  ]) {
    context.testMedia = media;
    vm.runInContext("api = async () => testMedia", context);
    await context.downloadSceneMedia(4);
  }
  assert.deepEqual(downloads, [
    { href: "/api/scene_media/4/video", name: "Cena 1.mp4" },
    { href: "data:image/png;base64,AAAA", name: "Imagem.png" },
    { href: "data:image/jpeg;base64,AAAA", name: "Pista.jpeg" },
    { href: "data:video/webm;base64,AAAA", name: "Antigo.webm" }
  ]);
});

test("video download uses fetch blob URL with download=1 and toggles spinning circle", async () => {
  const { context, state } = createBoardContext();
  const downloads = [];
  const fetchUrls = [];
  let spinnerHtmlDuringFetch = "";
  let downloadingDuringFetch = false;
  const dlBtn = {
    disabled: false,
    innerHTML: "↓",
    title: "Baixar mídia",
    classes: new Set(),
    classList: {
      toggle(name, active) {
        if (active) dlBtn.classes.add(name);
        else dlBtn.classes.delete(name);
      }
    }
  };
  const statusEl = { textContent: "" };
  context.testNodes = { boardVideoPresentationStatus: statusEl };
  context.document = {
    body: { appendChild() {} },
    querySelectorAll(selector) {
      return selector === '[data-media-download-id="7"]' ? [dlBtn] : [];
    },
    createElement() {
      return { click() { downloads.push({ href: this.href, name: this.download }); }, remove() {} };
    }
  };
  context.URL = class extends URL {
    static createObjectURL() { return "blob:http://127.0.0.1/video-7"; }
    static revokeObjectURL() {}
  };
  context.fetch = async (url) => {
    fetchUrls.push(url);
    downloadingDuringFetch = Boolean(state.boardDownloadingMediaIds?.[7]);
    spinnerHtmlDuringFetch = dlBtn.innerHTML;
    return {
      ok: true,
      async blob() { return { size: 4 }; }
    };
  };
  vm.runInContext(
    "$ = id => testNodes[id] || null; api = async () => ({ id: 7, kind: 'video', title: 'Cinematica', video_mime: 'video/mp4', video_url: '/api/scene_media/7/video' })",
    context
  );
  await context.downloadSceneMedia(7);
  assert.equal(downloadingDuringFetch, true);
  assert.match(spinnerHtmlDuringFetch, /board-btn-spinner/);
  assert.equal(Boolean(state.boardDownloadingMediaIds?.[7]), false);
  assert.equal(dlBtn.disabled, false);
  assert.equal(dlBtn.innerHTML, "↓");
  assert.match(fetchUrls[0], /\/api\/scene_media\/7\/video\?download=1&filename=Cinematica\.mp4$/);
  assert.deepEqual(downloads, [{ href: "blob:http://127.0.0.1/video-7", name: "Cinematica.mp4" }]);
  assert.match(statusEl.textContent, /concluído/i);
});

test("master receives video state and sends commands only for the active campaign", () => {
  const { context, state, messages } = createBoardContext();
  state.boardGameMode = false;
  state.scene_media = [{ id: 4, title: "Filme" }];
  const controls = { innerHTML: "" };
  context.testControls = controls;
  vm.runInContext("$ = id => id === 'boardVideoControls' ? testControls : null; esc = value => String(value)", context);
  context.updateBoardVideoPlayback({
    campaignId: 2, video: { mediaId: 4, paused: false, loop: false, volume: 1 }
  });
  assert.equal(state.boardVideoPlayback, undefined);
  context.updateBoardVideoPlayback({
    campaignId: 1, video: { mediaId: 4, paused: false, loop: false, volume: 0.5 }
  });
  assert.match(controls.innerHTML, /Pausar/);
  assert.match(controls.innerHTML, /50%/);
  context.controlBoardVideo("volume", 0.25);
  const request = messages.at(-1);
  assert.equal(request.action, "video-control");
  assert.equal(request.mediaId, 4);
  assert.equal(request.value, 0.25);
  context.acknowledgeBoardPresentation({ requestId: request.requestId, error: "" });
  context.updateBoardVideoPlayback({ campaignId: 1, video: null });
  assert.match(controls.innerHTML, /Nenhum vídeo ativo/);
});

test("autoplay denial starts the video muted and allows sound to be enabled", async () => {
  const { context, messages } = createBoardContext();
  let overlay = null;
  let video = null;
  let blocked = true;
  context.document = {
    getElementById: () => overlay,
    body: { appendChild(element) { overlay = element; } },
    createElement(tag) {
      const listeners = {};
      const children = [];
      const element = {
        tag, paused: true, loop: false, volume: 1, muted: false,
        appendChild(child) { children.push(child); },
        querySelector(selector) {
          return children.find((child) => selector === ".board-video-unlock" &&
            child.className === "board-video-unlock" && !child.removed) || null;
        },
        remove() { this.removed = true; if (overlay === this) overlay = null; },
        addEventListener(event, callback) { listeners[event] = callback; },
        async play() {
          if (blocked && !this.muted) {
            const error = new Error("The play method is not allowed");
            error.name = "NotAllowedError";
            throw error;
          }
          this.paused = false;
          listeners.play?.();
        },
        pause() { this.paused = true; listeners.pause?.(); }
      };
      if (tag === "video") video = element;
      return element;
    }
  };
  vm.runInContext(
    "api = async () => ({ id: 4, scene_id: 1, kind: 'video', video_url: '/video' })",
    context
  );
  await context.handleBoardPresentation({
    campaignId: 1, action: "media", mediaId: 4, requestId: "media"
  });
  let notice = messages.findLast((message) => message.type === "presentation-video-state");
  assert.equal(notice.video.needsUserGesture, true);
  assert.equal(video.paused, false);
  assert.equal(video.muted, true);
  const button = overlay.querySelector(".board-video-unlock");
  assert.equal(button.textContent, "Ativar som");

  await context.handleBoardPresentation({
    campaignId: 1, action: "video-control", mediaId: 4, command: "pause", requestId: "pause-muted"
  });
  notice = messages.findLast((message) => message.type === "presentation-video-state");
  assert.equal(notice.video.paused, true);
  assert.equal(notice.video.playbackBlocked, false);
  assert.equal(button.textContent, "Ativar som");

  video.paused = true;
  video.muted = false;
  await context.handleBoardPresentation({
    campaignId: 1, action: "video-control", mediaId: 4, command: "play", requestId: "retry"
  });
  const ack = messages.findLast((message) => message.requestId === "retry");
  assert.equal(ack.error, "");
  assert.equal(video.paused, false);
  assert.equal(video.muted, true);
  assert.equal(overlay.querySelector(".board-video-unlock"), button);

  blocked = false;
  await button.onclick();
  assert.equal(video.paused, false);
  assert.equal(video.muted, false);
  assert.equal(overlay.querySelector(".board-video-unlock"), null);
  notice = messages.findLast((message) => message.type === "presentation-video-state");
  assert.equal(notice.video.needsUserGesture, false);
});

test("when the browser blocks even muted autoplay it offers manual playback", async () => {
  const { context, messages } = createBoardContext();
  let overlay = null;
  let blocked = true;
  context.document = {
    getElementById: () => overlay,
    body: { appendChild(element) { overlay = element; } },
    createElement(tag) {
      const children = [];
      const listeners = {};
      return {
        tag, paused: true, muted: false, loop: false, volume: 1,
        appendChild(child) { children.push(child); },
        querySelector(selector) {
          return children.find((child) => selector === ".board-video-unlock" &&
            child.className === "board-video-unlock" && !child.removed) || null;
        },
        remove() { this.removed = true; if (overlay === this) overlay = null; },
        addEventListener(event, callback) { listeners[event] = callback; },
        async play() {
          if (blocked) {
            const error = new Error("Bloqueado");
            error.name = "NotAllowedError";
            throw error;
          }
          this.paused = false;
          listeners.play?.();
        }
      };
    }
  };
  vm.runInContext(
    "api = async () => ({ id: 4, scene_id: 1, kind: 'video', video_url: '/video' })",
    context
  );
  await context.handleBoardPresentation({
    campaignId: 1, action: "media", mediaId: 4, requestId: "blocked"
  });
  assert.equal(messages.findLast((message) => message.type === "presentation-video-state").video.paused, true);
  const button = overlay.querySelector(".board-video-unlock");
  assert.equal(button.textContent, "Reproduzir vídeo");
  blocked = false;
  await button.onclick();
  assert.equal(messages.findLast((message) => message.type === "presentation-video-state").video.needsUserGesture, false);
});

test("autoplay-blocked response shows a Portuguese instruction without an alert", () => {
  const { context, status, messages, alerts } = createBoardContext();
  context.sendBoardPresentation("video-control", { command: "play", mediaId: 4 });
  context.acknowledgeBoardPresentation({
    requestId: messages[0].requestId,
    errorCode: "autoplay-blocked",
    error: "Clique em “Reproduzir com som” na janela de jogo."
  });
  assert.match(status.textContent, /janela de jogo/);
  assert.equal(alerts.length, 0);
});

test("master panel displays and clears the browser authorization notice", () => {
  const { context, state } = createBoardContext();
  state.boardGameMode = false;
  state.scene_media = [{ id: 4, title: "Filme" }];
  const controls = { innerHTML: "" };
  const status = { textContent: "" };
  context.testNodes = { boardVideoControls: controls, boardVideoPresentationStatus: status };
  vm.runInContext("$ = id => testNodes[id] || null; esc = value => String(value)", context);
  const video = { mediaId: 4, paused: false, loop: false, volume: 1, needsUserGesture: true };
  context.updateBoardVideoPlayback({ campaignId: 1, video });
  assert.match(controls.innerHTML, /Ativar som/);
  assert.match(status.textContent, /janela de jogo/);
  context.updateBoardVideoPlayback({
    campaignId: 1, video: { ...video, paused: false, needsUserGesture: false }
  });
  assert.doesNotMatch(controls.innerHTML, /Ativar som/);
  assert.match(status.textContent, /liberada/);
});

test("board props render corner drag-resize handles without auto-facing and context menu omits facing controls", () => {
  const { context, state } = createBoardContext();
  state.boardGameMode = false;
  state.boardSelection = { type: "prop", id: 21 };
  state.boardSceneAssets = { 1: { prop_images: { "21": "/api/board_props/21/image?v=1" } } };
  state.board_props = [
    { id: 21, scene_id: 1, label: "Cerca", x: 40, y: 60, scale: 1.25, locked: 0, is_hidden: 0 }
  ];
  state.boardContextMenu = { kind: "prop", id: 21, x: 100, y: 120 };
  vm.runInContext("esc = value => String(value)", context);

  const propHtml = context.renderBoardProp(state.board_props[0]);
  assert.match(propHtml, /board-prop-resize-handle is-nw/);
  assert.match(propHtml, /board-prop-resize-handle is-se/);
  assert.match(propHtml, /125%/);
  assert.doesNotMatch(propHtml, /is-facing-left/);

  const menuHtml = context.renderBoardContextMenu();
  assert.match(menuHtml, /Recortar \/ Editar/);
  assert.match(menuHtml, /Redefinir tamanho \(100%\)/);
  assert.doesNotMatch(menuHtml, /Virar para personagens/);
  assert.doesNotMatch(menuHtml, /Fixar olhando/);
});

test("image assets modal shows literal folder cards, scene list, Fundo/+ Mapa actions, and omits Sem pasta", () => {
  const { context, state } = createBoardContext();
  state.boardGameMode = false;
  state.boardToolbarTab = "image";
  state.boardImageFolder = "__all__";
  state.scenes = [{ id: 1, campaign_id: 1, title: "Fazenda Picadilho", position: 0, has_map: true }];
  state.media_folders = [{ id: 5, scene_id: 1, name: "Objetos" }];
  state.boardSceneAssets = {
    1: { media_images: { "10": "/api/scene_media/10/file?v=1", "11": "/api/scene_media/11/file?v=2" } }
  };
  const sceneMedia = [
    { id: 10, scene_id: 1, kind: "image", title: "Cerca.png", folder: "Objetos" },
    { id: 11, scene_id: 1, kind: "image", title: "Mapa.webp", folder: "" }
  ];
  vm.runInContext("esc = value => String(value)", context);

  const html = context.renderBoardMediaPanel(1, "image", sceneMedia);
  assert.doesNotMatch(html, /Sem pasta/i);
  assert.match(html, /board-folder-card/);
  assert.match(html, /Objetos/);
  assert.match(html, /Sobreposto/);
  assert.match(html, /Fazenda Picadilho/);
  assert.match(html, /Fundo/);
  assert.match(html, /\+ Objetos/);
  // Root view shows loose image Mapa.webp and folder card Objetos, not Cerca.png directly
  assert.match(html, /Mapa/);
  assert.doesNotMatch(html, /data-media-id="10"/);

  // Opening the folder shows Cerca.png and hides folder cards
  state.boardImageFolder = "Objetos";
  const folderHtml = context.renderBoardMediaPanel(1, "image", sceneMedia);
  assert.match(folderHtml, /data-media-id="10"/);
  assert.doesNotMatch(folderHtml, /board-folder-card/);
});

test("placeMediaAsBoardProp sends lightweight media_id payload without base64 and honors drop coordinates", async () => {
  const { context, state } = createBoardContext();
  state.boardGameMode = false;
  state.scene_media = [{ id: 10, scene_id: 1, kind: "image", title: "Cerca.png", folder: "Objetos" }];
  state.board_props = [];
  state.boardSceneAssets = { 1: { media_images: { "10": "/api/scene_media/10/file?v=1" }, prop_images: {} } };
  const apiCalls = [];
  context.apiCalls = apiCalls;
  context.document = {
    getElementById: () => null,
    querySelectorAll: () => []
  };
  vm.runInContext(
    "esc = value => String(value); renderMain = () => {}; api = async (path, method, payload) => { apiCalls.push({ path, method, payload }); return { id: 99, ...payload, image_url: '/api/scene_media/10/file?v=1' }; }",
    context
  );

  await context.placeMediaAsBoardProp(1, 10, 33.4, 71.2);
  assert.equal(apiCalls.length, 1);
  assert.equal(apiCalls[0].path, "/api/board_props");
  assert.equal(apiCalls[0].method, "POST");
  assert.equal(apiCalls[0].payload.media_id, 10);
  assert.equal(apiCalls[0].payload.x, 33.4);
  assert.equal(apiCalls[0].payload.y, 71.2);
  assert.equal("image_data" in apiCalls[0].payload, false);
  assert.equal(state.board_props.length, 1);
  assert.equal(state.board_props[0].id, 99);
});

test("diorama mode, yaw/tilt, ruler, and 3D dice rolls sync silently from master to game mode", async () => {
  const master = createBoardContext();
  const game = createBoardContext();
  master.state.boardGameMode = false;
  master.state.viewMode = "board";
  master.state.boardMode = "map";
  master.state.boardDioramaMode = false;
  master.state.boardDioramaYaw = 0;
  master.state.boardDioramaTilt = 54;
  master.state.boardRulerActive = false;
  master.context.document.removeEventListener = () => {};
  vm.runInContext("renderBoardWorkspace = () => {}; esc = (v) => String(v);", master.context);
  vm.runInContext("renderBoardWorkspace = () => {}; esc = (v) => String(v);", game.context);

  master.context.toggleBoardDiorama();
  const dioramaMsg = master.messages.findLast((m) => m.action === "diorama-sync");
  assert.equal(dioramaMsg.silent, true);
  assert.equal(dioramaMsg.dioramaMode, true);
  await game.context.handleBoardPresentation(dioramaMsg);
  assert.equal(game.state.boardDioramaMode, true);

  master.context.rotateBoardDiorama(45);
  const rotateMsg = master.messages.findLast((m) => m.action === "diorama-sync");
  assert.equal(rotateMsg.yaw, 45);
  await game.context.handleBoardPresentation(rotateMsg);
  assert.equal(game.state.boardDioramaYaw, 45);

  master.state.boardRulerActive = true;
  master.state.boardRulerStart = { xPct: 10, yPct: 20 };
  master.state.boardRulerCurrent = { xPct: 50, yPct: 60 };
  master.context.publishBoardRulerSync(true);
  const rulerMsg = master.messages.findLast((m) => m.action === "ruler-sync");
  assert.equal(rulerMsg.active, true);
  assert.equal(rulerMsg.sceneId, 1);
  await game.context.handleBoardPresentation(rulerMsg);
  assert.equal(game.state.boardSyncedRuler.start.xPct, 10);
  assert.equal(game.state.boardSyncedRuler.start.yPct, 20);
  assert.equal(game.state.boardSyncedRuler.current.xPct, 50);
  assert.equal(game.state.boardSyncedRuler.current.yPct, 60);

  const rulerHtml = game.context.renderBoardRulerOverlay(game.state.scenes[0]);
  assert.match(rulerHtml, /is-master-synced/);
  assert.doesNotMatch(rulerHtml, /is-master-synced"\s+hidden/);

  master.context.toggleBoardRuler();
  await game.context.handleBoardPresentation(master.messages.findLast((m) => m.action === "ruler-sync"));
  assert.equal(game.state.boardSyncedRuler, null);

  master.context.showBoardStageDicePayload({
    rollId: "r-sync",
    title: "Tabuleiro · d6 + d6",
    total: 9,
    dtStatus: "PASSOU (DT 8)",
    isCrit: false,
    isFumble: false,
    dice: [{ sides: 6, value: 4, role: "attr", cancelled: false }, { sides: 6, value: 5, role: "skill", cancelled: false }]
  }, true);
  const diceMsg = master.messages.findLast((m) => m.action === "dice-roll");
  assert.equal(diceMsg.roll.total, 9);
  await game.context.handleBoardPresentation(diceMsg);
  assert.equal(game.state.boardActiveDiceRoll.rollId, "r-sync");
  const diceHtml = game.context.renderBoardStageDiceLayer();
  assert.match(diceHtml, /boardDice3dCanvas/);
  assert.match(diceHtml, /d6: 4/);
  assert.match(diceHtml, /PASSOU \(DT 8\)/);

  master.context.clearBoardStageDice(true);
  await game.context.handleBoardPresentation(master.messages.findLast((m) => m.action === "dice-clear"));
  assert.equal(game.state.boardActiveDiceRoll, null);
  assert.equal(master.alerts.length, 0);
});

test("grid-sync updates game mode scale and ruler uses 1 m default or custom grid_meters", async () => {
  const master = createBoardContext();
  const game = createBoardContext();
  master.state.boardGameMode = false;
  master.state.scenes = [{ id: 1, campaign_id: 1, title: "Cena 1", grid_enabled: 1, grid_size: 50, grid_meters: 1, snap_to_grid: 1 }];
  game.state.scenes = [{ id: 1, campaign_id: 1, title: "Cena 1", grid_enabled: 1, grid_size: 48, grid_meters: 1, snap_to_grid: 0 }];
  master.context.document.removeEventListener = () => {};
  game.context.document.removeEventListener = () => {};

  // Default 1 m per square
  const rulerDefault = game.context.computeBoardRulerData(
    game.state.scenes[0],
    { xPct: 0, yPct: 0 },
    { xPct: 10, yPct: 0 },
    480,
    270
  );
  assert.equal(rulerDefault.label, "1,0 m · 1,0 q");

  // Master publishes custom scale (2.5 m per square)
  master.state.scenes[0].grid_meters = 2.5;
  master.context.publishBoardGridSync(master.state.scenes[0]);
  const gridMsg = master.messages.findLast((m) => m.action === "grid-sync");
  assert.equal(gridMsg.silent, true);
  assert.equal(gridMsg.gridMeters, 2.5);
  assert.equal(gridMsg.gridSize, 50);
  await game.context.handleBoardPresentation(gridMsg);
  assert.equal(game.state.scenes[0].grid_meters, 2.5);
  assert.equal(game.state.scenes[0].grid_size, 50);
  assert.equal(game.state.scenes[0].snap_to_grid, 1);

  const rulerCustom = game.context.computeBoardRulerData(
    game.state.scenes[0],
    { xPct: 0, yPct: 0 },
    { xPct: 10, yPct: 0 },
    500,
    270
  );
  assert.equal(rulerCustom.label, "2,5 m · 1,0 q");

  // Adaptive SVG markup builds crisp lines with major accent and whole cells in Maquete mode
  const svg = master.context.buildBoardStageGridSvgMarkup(900, 500, 48, true, 54);
  assert.match(svg, /id="boardStageGridSvg"/);
  assert.match(svg, /class="is-major"/);
  assert.match(svg, /preserveAspectRatio="none"/);

  // Maquete ruler measures in adapted cells (cols=Math.round(900/48)=19 => 1 col = 100/19 %)
  game.state.boardDioramaMode = true;
  game.state.boardDioramaTilt = 54;
  game.state.scenes[0].grid_size = 48;
  game.state.scenes[0].grid_meters = 1;
  const cols = Math.round(900 / 48);
  const rulerMaquete = game.context.computeBoardRulerData(
    game.state.scenes[0],
    { xPct: 0, yPct: 0 },
    { xPct: 100 / cols, yPct: 0 },
    900,
    500
  );
  assert.equal(rulerMaquete.label, "1,0 m · 1,0 q");
});

test("player game mode can roll colored 3D dice with throw physics and sync back to master", async () => {
  const master = createBoardContext();
  const game = createBoardContext();
  master.state.boardGameMode = false;
  game.state.boardGameMode = true;
  game.state.authUser = { id: 7, displayName: "Mia", username: "mia", role: "player", diceColor: "#ec4899" };
  game.state.diceColor = "#ec4899";
  game.state.viewMode = "board";
  game.state.boardMode = "map";
  master.context.document.removeEventListener = () => {};
  game.context.document.removeEventListener = () => {};
  vm.runInContext("esc = (v) => String(v);", master.context);
  vm.runInContext("esc = (v) => String(v);", game.context);

  game.context.showBoardStageDicePayload({
    rollId: "player-roll-1",
    title: "1d20",
    total: 19,
    dtStatus: "",
    isCrit: false,
    isFumble: false,
    color: "#ec4899",
    rollerName: "Mia",
    rollerRole: "player",
    seed: 77,
    dice: [{ sides: 20, value: 19, role: "single", cancelled: false }]
  }, true, false);

  const sent = game.messages.findLast((m) => m.action === "dice-roll");
  assert.ok(sent, "Modo jogo deve poder enviar dice-roll ao Mestre");
  assert.equal(sent.roll.color, "#ec4899");
  assert.equal(sent.roll.rollerName, "Mia");

  await master.context.handleBoardPresentation(sent);
  assert.equal(master.state.boardActiveDiceRoll.rollId, "player-roll-1");
  const html = master.context.renderBoardStageDiceLayer();
  assert.match(html, /id="boardDice3dCanvas"/);
  assert.match(html, /class="board-dice3d-canvas"/);
  assert.match(html, /background:#ec4899/);
  assert.match(html, /board-stage-dice-roller/);
  assert.match(html, /d20: 19/);
  assert.match(html, /Mia/);
});

test("BoardDice3D builds distinct convex polyhedra for d4, d6, d8, d10, d12, d20 and d100", () => {
  const ctx = vm.createContext({ window: {}, globalThis: {} });
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, "..", "web", "js", "board_dice3d.js"), "utf8"),
    ctx
  );
  const dice3d = ctx.BoardDice3D;
  const expected = [
    { sides: 4, kind: "tetrahedron", faces: 4, vertsPerFace: 3 },
    { sides: 6, kind: "cube", faces: 6, vertsPerFace: 4 },
    { sides: 8, kind: "octahedron", faces: 8, vertsPerFace: 3 },
    { sides: 10, kind: "trapezohedron", faces: 10, vertsPerFace: 4 },
    { sides: 12, kind: "dodecahedron", faces: 12, vertsPerFace: 5 },
    { sides: 20, kind: "icosahedron", faces: 20, vertsPerFace: 3 },
    { sides: 100, kind: "percentile", faces: 10, vertsPerFace: 4 }
  ];
  for (const item of expected) {
    const spec = dice3d.getPolyhedronSpec(item.sides);
    assert.equal(spec.kind, item.kind);
    assert.equal(spec.faces.length, item.faces);
    for (const face of spec.faces) {
      assert.equal(face.indices.length, item.vertsPerFace);
      const dotOut =
        face.normal[0] * face.center[0] +
        face.normal[1] * face.center[1] +
        face.normal[2] * face.center[2];
      assert.ok(dotOut > 0, `Normal da face em d${item.sides} deve apontar para fora`);
      const planeD =
        face.normal[0] * spec.vertices[face.indices[0]][0] +
        face.normal[1] * spec.vertices[face.indices[0]][1] +
        face.normal[2] * spec.vertices[face.indices[0]][2];
      for (const vi of face.indices) {
        const v = spec.vertices[vi];
        const err = Math.abs(face.normal[0] * v[0] + face.normal[1] * v[1] + face.normal[2] * v[2] - planeD);
        assert.ok(err < 1e-6, `Face de d${item.sides} deve ser coplanar (erro=${err})`);
      }
    }
  }
  const expanded = dice3d.expandRenderDice({
    dice: [
      { sides: 100, value: 42, role: "single" },
      { sides: 8, value: 6, role: "attr" },
      { sides: 12, value: 9, role: "skill" }
    ]
  });
  assert.equal(expanded.length, 4);
  assert.equal(expanded[0].displayLabel, "40");
  assert.equal(expanded[1].displayLabel, "2");
  assert.equal(expanded[2].sides, 8);
  assert.equal(expanded[3].sides, 12);
});

test("presentSceneMedia defaults to contain fitMode, renders active banner, and syncs live state", () => {
  const { context, state, messages } = createBoardContext();
  state.boardGameMode = false;
  state.viewMode = "board";
  state.boardMode = "map";
  state.boardToolbarTab = "image";
  state.activeCampaignId = 1;
  state.boardSceneId = 1;
  state.scene_media = [
    { id: 77, scene_id: 1, title: "Lareira.png", kind: "image", folder: "", layer: "overlay" }
  ];
  vm.runInContext("esc = (v) => String(v); renderBoardWorkspace = () => {};", context);

  context.presentSceneMedia(77);
  assert.equal(state.boardActivePresentation?.mediaId, 77);
  assert.equal(state.boardActivePresentation?.fitMode, "contain");
  const mediaMsg = messages.findLast((m) => m.action === "media");
  assert.ok(mediaMsg);
  assert.equal(mediaMsg.mediaId, 77);
  assert.equal(mediaMsg.fitMode, "contain");

  const html = context.renderBoardImpactImagesPanel(1, state.scene_media);
  assert.match(html, /board-impact-active-banner/);
  assert.match(html, /Exibindo: <strong>Lareira\.png<\/strong>/);

  context.setBoardImpactFitMode("cover");
  assert.equal(state.boardActivePresentation.fitMode, "cover");
  const coverSync = messages.findLast((m) => m.action === "media" && m.silent);
  assert.equal(coverSync.fitMode, "cover");

  context.stopBoardPresentation();
  assert.equal(state.boardActivePresentation, null);
});



