let MODULE_ID = "crit-happens";
let observedMessages = new WeakMap();
let soundedMessages = new WeakMap();
let receivedEvents = new Set();
let activeSounds = new Set();
let combatQueue = [];
let soundEditors = new WeakMap();
let tidyApi;
let playbackGeneration = 0;
let lastStopId;
let SOCKET = `module.${MODULE_ID}`;
let defaultVolume = 0.8;
let soundEditorLabel = "Crit Happens Sounds";
let soundEditorIcon = "fa-solid fa-volume-high";
let triggers = [
  { key: "natural1Sound", name: "Natural 1 sound (d20)", faces: 20, result: 1 },
  { key: "natural20Sound", name: "Natural 20 sound (d20)", faces: 20, result: 20 },
  { key: "natural100Sound", name: "Natural 100 sound (d100)", faces: 100, result: 100 }
];
let initiativeSound = { key: "initiativeSound", name: "Rolls initiative" };
let combatExitSound = { key: "combatExitSound", name: "Leaves combat" };
let hpSounds = [
  { key: "zeroHpSound", name: "Drops to 0 HP", matches: (before, after) => before > 0 && after === 0 },
  { key: "reviveSound", name: "Regains HP from 0", matches: (before, after) => before === 0 && after > 0 },
  { key: "oneHpSound", name: "Lands on exactly 1 HP", matches: (_before, after) => after === 1 },
  { key: "belowHalfSound", name: "Drops below half HP", matches: (before, after, oldMax, max) =>
    after < before && before >= oldMax / 2 && after < max / 2 }
];

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "muteSounds", {
    name: "Mute Crit Happens on this client",
    hint: "Silence all Crit Happens sounds for you, including your own rolls. Other players still hear your configured sounds. Useful when streaming. Does not mute other Foundry audio.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: muted => {
      if (muted) return stopPlayback();
    }
  });
  game.settings.register(MODULE_ID, "stopPlayback", {
    scope: "world",
    config: false,
    type: String,
    default: "",
    onChange: (id, _options, userId) => {
      if (!game.users.get(userId)?.isGM) return;
      lastStopId = id;
      return stopPlayback();
    }
  });
  for (let trigger of triggers) game.settings.register(MODULE_ID, trigger.key, {
    name: trigger.name,
    hint: "Choose an audio file or paste a Foundry-accessible path or URL. Your rolls broadcast this sound to everyone. Leave blank to disable this sound. Saved for this browser/client.",
    scope: "client",
    config: true,
    type: String,
    default: "",
    filePicker: "audio"
  });

  game.settings.register(MODULE_ID, "volume", {
    name: "Sound volume",
    hint: "Broadcast volume for your sounds. Each listener's Foundry Interface volume also applies.",
    scope: "client",
    config: true,
    type: Number,
    default: defaultVolume,
    range: { min: 0, max: 1, step: 0.05 }
  });
});

Hooks.once("setup", () => {
  game.settings.register(MODULE_ID, "criticalShake", {
    name: "Shake the screen on critical hits",
    hint: "Shake the canvas for one second on public critical hits for everyone viewing the same scene. Requires Midi-QOL and Sequencer. Each player can opt out.",
    scope: "world",
    config: game.user.isGM,
    type: Boolean,
    default: false
  });
  game.settings.register(MODULE_ID, "disableCriticalShake", {
    name: "Disable critical hit shake on this client",
    hint: "Keep your screen still when the GM enables critical hit shake. This does not affect sounds or other players.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });
  game.settings.register(MODULE_ID, "actorSoundMode", {
    name: "Per-character sounds",
    hint: "Let owners set sounds on individual character sheets. PCs and NPCs also enables sound profiles on NPC sheets.",
    scope: "world",
    config: game.user.isGM,
    type: String,
    choices: { off: "Off", pcs: "PCs only", all: "PCs and NPCs" },
    default: "off"
  });
  game.settings.register(MODULE_ID, "defaultOneHpSound", {
    name: "Default 1 HP sound for NPCs and PCs",
    hint: "Play when an NPC or PC lands on exactly 1 HP. An enabled character's own 1 HP sound takes priority. This default works even when per-character sounds are off. Leave blank to disable it.",
    scope: "world",
    config: game.user.isGM && game.system.id === "dnd5e",
    type: String,
    default: "",
    filePicker: "audio"
  });
  game.settings.register(MODULE_ID, "mutePrivateRolls", {
    name: "Mute blind, GM, and obscured rolls",
    hint: "Silence Crit Happens for these rolls across the world, including the replacement sound below.",
    scope: "world",
    config: game.user.isGM,
    type: Boolean,
    default: false
  });
  game.settings.register(MODULE_ID, "privateRollSound", {
    name: "Replacement sound for blind, GM, and obscured rolls",
    hint: "Play the same sound for a natural 1 or 20 on a d20. Leave blank to keep the usual d20 sounds. d100 results are always silent on these rolls.",
    scope: "world",
    config: game.user.isGM,
    type: String,
    default: "",
    filePicker: "audio"
  });
});

Hooks.once("ready", () => {
  game.modules.get(MODULE_ID).api = { stopAllSounds };
  game.socket.on(SOCKET, receiveEvent);
});

async function stopAllSounds() {
  if (!game.user.isGM || !game.user.hasPermission("SETTINGS_MODIFY")) {
    ui.notifications.warn("Crit Happens: Only a GM who can change world settings can stop sounds for everyone.");
    return;
  }
  try {
    await game.settings.set(MODULE_ID, "stopPlayback", foundry.utils.randomID());
  } catch (error) {
    console.error(`${MODULE_ID} | Could not stop sounds for everyone.`, error);
    ui.notifications.warn("Crit Happens: Could not stop sounds for everyone.");
  }
}

async function stopPlayback() {
  playbackGeneration++;
  combatQueue.length = 0;
  let sounds = [...activeSounds];
  activeSounds.clear();
  await Promise.allSettled(sounds.map(sound => sound.stop()));
}

function getWorldActor(actor) {
  return actor?.isToken ? actor.token?.baseActor : actor;
}

function usesActorSounds(actor, mode) {
  if (!actor || actor.pack) return false;
  return (actor.type === "character" && (mode === "pcs" || mode === "all"))
    || (actor.type === "npc" && mode === "all");
}

function canEditActorSounds(actor) {
  return usesActorSounds(actor, game.settings.get(MODULE_ID, "actorSoundMode"))
    && actor.canUserModify(game.user, "update");
}

function getActorSounds(actor, mode) {
  actor = getWorldActor(actor);
  return usesActorSounds(actor, mode) ? actor.getFlag(MODULE_ID, "actorSounds") : undefined;
}

function getHpSounds(actor, value) {
  let sounds = getActorSounds(actor, game.settings.get(MODULE_ID, "actorSoundMode"));
  if (value !== 1 || !usesActorSounds(getWorldActor(actor), "all")) return sounds;
  if (typeof sounds?.oneHpSound === "string" && sounds.oneHpSound.trim()) return sounds;
  let oneHpSound = game.settings.get(MODULE_ID, "defaultOneHpSound").trim();
  return oneHpSound ? { ...sounds, oneHpSound } : sounds;
}

function getSpeakerSounds(message) {
  let mode = game.settings.get(MODULE_ID, "actorSoundMode");
  if (mode === "off") return {};
  return getActorSounds(foundry.documents.ChatMessage.getSpeakerActor(message.speaker), mode) ?? {};
}

function openSoundEditor(sheetActor) {
  let actor = getWorldActor(sheetActor);
  if (!canEditActorSounds(actor)) return;
  let existingEditor = soundEditors.get(actor);
  if (existingEditor) {
    existingEditor.bringToFront();
    return;
  }

  let originalSounds = { ...actor.getFlag(MODULE_ID, "actorSounds") };
  let events = [initiativeSound, combatExitSound];
  if (game.system.id === "dnd5e") events.push(...hpSounds);
  let content = document.createElement("div");
  let rollFields = triggers.map(({ key, name }) => {
    let src = typeof originalSounds[key] === "string" ? originalSounds[key] : undefined;
    return `<fieldset style="display: grid; grid-template-columns: 11rem minmax(0, 1fr)">
      <legend>${name}</legend>
      <select name="${key}Mode" aria-label="${name} source">
        <option value="player"${src === undefined ? " selected" : ""}>Use player setting</option>
        <option value="custom"${src ? " selected" : ""}>Custom sound</option>
        <option value="silent"${src === "" ? " selected" : ""}>Silent</option>
      </select>
      <file-picker name="${key}" type="audio" value="${foundry.utils.escapeHTML(src ?? "")}" placeholder="Audio path or URL"></file-picker>
    </fieldset>`;
  }).join("");
  let eventFields = events.map(({ key, name }) => {
    let src = typeof originalSounds[key] === "string" ? originalSounds[key] : "";
    return `<div class="form-group" style="display: grid; grid-template-columns: 11rem minmax(0, 1fr)">
      <label>${name}</label>
      <file-picker name="${key}" type="audio" aria-label="${name}" value="${foundry.utils.escapeHTML(src)}" placeholder="Audio path or URL"></file-picker>
    </div>`;
  }).join("");
  content.innerHTML = `<div class="standard-form" style="max-height: 65vh; overflow-y: auto; padding-right: 0.4rem">
    ${rollFields}
    <fieldset>
      <legend>Character events</legend>
      <p class="hint">Initiative takes priority over natural rolls. Leaves combat plays on removal or when the encounter ends.${game.system.id === "dnd5e" ? " Each HP change plays the first matching sound below. A blank 1 HP field uses the GM's default if set." : ""}</p>
      ${eventFields}
    </fieldset>
  </div>`;

  let dialog = new foundry.applications.api.DialogV2({
    window: { title: `${soundEditorLabel} (${actor.name})` },
    position: { width: 540 },
    modal: false,
    form: { closeOnSubmit: false },
    content,
    buttons: [
      {
        action: "save",
        label: "Save",
        default: true,
        callback: async (_event, button, app) => {
          if (!canEditActorSounds(actor)) {
            ui.notifications.warn("Crit Happens: You can no longer edit this Actor's sounds.");
            return;
          }
          let updates = {};
          for (let { key, name, faces } of [...triggers, ...events]) {
            let mode = faces ? button.form.elements.namedItem(`${key}Mode`).value : "event";
            let picker = button.form.querySelector(`file-picker[name="${key}"]`);
            let src = picker.value.trim();
            if (mode === "custom" && !src) {
              ui.notifications.warn(`Crit Happens: Enter an audio path for ${name}.`);
              picker.input?.focus();
              return;
            }
            let value = src || undefined;
            if (mode === "player") value = undefined;
            if (mode === "silent") value = "";
            if (value === originalSounds[key]) continue;
            let path = `flags.${MODULE_ID}.actorSounds`;
            if (value === undefined) updates[`${path}.-=${key}`] = null;
            else updates[`${path}.${key}`] = value;
          }
          try {
            if (Object.keys(updates).length) await actor.update(updates);
            await app.close();
          } catch (error) {
            console.error(`${MODULE_ID} | Could not save the Actor's sounds.`, error);
            ui.notifications.warn("Crit Happens: Could not save the Actor's sounds.");
          }
        }
      },
      { action: "cancel", label: "Cancel", callback: (_event, _button, app) => app.close() }
    ]
  });
  dialog.addEventListener("render", () => {
    for (let { key } of triggers) {
      let mode = dialog.element.querySelector(`select[name="${key}Mode"]`);
      let picker = dialog.element.querySelector(`file-picker[name="${key}"]`);
      let syncPicker = () => { picker.disabled = mode.value !== "custom"; };
      mode.addEventListener("change", syncPicker);
      syncPicker();
    }
  });
  dialog.addEventListener("close", () => soundEditors.delete(actor), { once: true });
  soundEditors.set(actor, dialog);
  dialog.render({ force: true });
}

Hooks.once("tidy5e-sheet.ready", api => {
  tidyApi = api;
  let control = {
    icon: soundEditorIcon,
    label: soundEditorLabel,
    position: "header",
    ownership: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER,
    visible() { return canEditActorSounds(getWorldActor(this.document)); },
    onClickAction() { openSoundEditor(this.document); }
  };
  api.registerCharacterHeaderControls({ controls: [control] });
  api.registerNpcHeaderControls({ controls: [control] });
});

Hooks.on("renderActorSheetV2", (app, element) => {
  let header = element.querySelector(":scope > .window-header");
  if (!header) return;
  let existing = header.querySelector(".crit-happens-sounds");
  if (tidyApi?.isTidy5eSheet(app) || !canEditActorSounds(getWorldActor(app.document))) {
    existing?.remove();
    return;
  }
  if (existing) return;
  let button = document.createElement("button");
  button.type = "button";
  button.className = `header-control icon ${soundEditorIcon} crit-happens-sounds`;
  button.dataset.tooltip = soundEditorLabel;
  button.setAttribute("aria-label", soundEditorLabel);
  button.addEventListener("click", () => openSoundEditor(app.document));
  let close = header.querySelector(`button[data-action="close"]`);
  if (close) close.before(button);
  else header.append(button);
});

function criticalShakeEnabled() {
  return game.settings.get(MODULE_ID, "criticalShake") && game.modules.get("midi-qol")?.active
    && game.modules.get("sequencer")?.active && typeof Sequence === "function";
}

Hooks.on("midi-qol.AttackRollComplete", workflow => {
  if (!criticalShakeEnabled() || !workflow.isCritical || workflow.aborted) return;
  let card = workflow.chatCard;
  let settings = MidiQOL.configSettings();
  if (workflow.whisperAttackCard || settings.autoCheckHit === "gmOnly" || card?.blind
    || card?.whisper?.length || card?.flags?.["midi-qol"]?.obscureRoll
    || game.settings.get("core", "rollMode") !== CONST.DICE_ROLL_MODES.PUBLIC) return;
  if ((card?.author?.isGM ?? game.user.isGM) && ["hitMiss", "hidden"].includes(settings.gmAttackDisplay)) return;
  let sceneId = workflow.token?.document?.parent?.id ?? card?.speaker?.scene ?? game.user.viewedScene;
  if (!sceneId) return;
  let data = { id: foundry.utils.randomID(), type: "criticalShake", sceneId };
  game.socket.emit(SOCKET, data);
  receiveEvent(data);
});

async function playCriticalShake(sceneId) {
  if (!criticalShakeEnabled() || !globalThis.canvas?.ready || canvas.scene?.id !== sceneId || canvas.photosensitiveMode
    || game.settings.get(MODULE_ID, "disableCriticalShake")) return;
  try {
    await new Sequence()
      .wait(250)
      .canvasPan()
      .playIf(() => canvas.ready && canvas.scene?.id === sceneId)
      .shake({
        duration: 1000,
        strength: 100,
        frequency: 25,
        fadeInDuration: 250,
        fadeOutDuration: 500
      })
      .play({ local: true });
  } catch (error) {
    console.error(`${MODULE_ID} | Could not play critical hit shake.`, error);
  }
}

async function receiveEvent(data) {
  if (!data || typeof data.id !== "string" || receivedEvents.has(data.id)) return;
  if (data.type === "criticalShake" ? typeof data.sceneId !== "string"
    : typeof data.src !== "string" || !Number.isFinite(data.volume)) return;
  receivedEvents.add(data.id);
  if (receivedEvents.size > 1000) receivedEvents.delete(receivedEvents.values().next().value);
  if (data.type === "criticalShake") return playCriticalShake(data.sceneId);
  if (game.settings.get(MODULE_ID, "muteSounds")) return;
  if ((data.initiative === true || data.combatExit === true) && combatQueue.push(data) > 1) return;
  return playSound(data);
}

async function playSound(data) {
  let sound;
  let generation = playbackGeneration;
  let finish = () => {
    activeSounds.delete(sound);
    if (combatQueue[0] !== data) return;
    combatQueue.shift();
    if (combatQueue.length) playSound(combatQueue[0]);
  };
  try {
    sound = game.audio.create({ src: data.src, context: game.audio.interface, singleton: false });
    activeSounds.add(sound);
    sound.addEventListener("end", finish, { once: true });
    sound.addEventListener("stop", finish, { once: true });
    await sound.load();
    if (generation !== playbackGeneration || game.settings.get(MODULE_ID, "muteSounds")) return finish();
    if (sound.failed) throw new Error("Audio load failed.");
    await sound.play({ volume: Math.max(0, Math.min(1, data.volume)), loop: false });
    if (generation !== playbackGeneration || game.settings.get(MODULE_ID, "muteSounds")) await sound.stop();
  } catch (error) {
    finish();
    console.error(`${MODULE_ID} | Could not play the configured sound.`, error);
    ui.notifications.warn("Crit Happens: Could not play the configured audio file.");
  }
}

function hasResult(message, trigger) {
  return message.rolls.some(roll => roll.dice.some(die => {
    if (die.faces !== trigger.faces) return false;
    return die.results.some(result => result.active && !result.discarded
      && !result.rerolled && result.result === trigger.result);
  }));
}

function isPrivateRoll(message, rollMode) {
  if (message.blind || message.flags["midi-qol"]?.obscureRoll) return true;
  if (rollMode === CONST.DICE_ROLL_MODES.SELF) return false;
  if (rollMode === CONST.DICE_ROLL_MODES.PRIVATE) return true;
  return message.whisper.length > 0 && message.whisper.every(id => game.users.get(id)?.isGM);
}

async function broadcastSound(src, volume, { initiative, combatExit } = {}) {
  try {
    let data = { id: foundry.utils.randomID(), src, volume };
    if (initiative) data.initiative = true;
    if (combatExit) data.combatExit = true;
    game.socket.emit(SOCKET, data);
    await receiveEvent(data);
  } catch (error) {
    console.error(`${MODULE_ID} | Could not broadcast the configured sound.`, error);
    ui.notifications.warn("Crit Happens: Could not broadcast the sound.");
  }
}

function playCombatExits(combatants, userId) {
  if (userId !== game.user.id) return;
  let mode = game.settings.get(MODULE_ID, "actorSoundMode");
  if (mode === "off") return;
  let volume = game.settings.get(MODULE_ID, "volume");
  for (let combatant of combatants) {
    if (combatant.hidden || combatant.token?.hidden) continue;
    let src = getActorSounds(combatant.actor, mode)?.[combatExitSound.key];
    if (typeof src !== "string" || !src.trim()) continue;
    broadcastSound(src.trim(), volume, { combatExit: true });
  }
}

Hooks.on("deleteCombatant", (combatant, options, userId) => playCombatExits([combatant], userId));
Hooks.on("deleteCombat", (combat, options, userId) => playCombatExits(combat.combatants, userId));

Hooks.on("preUpdateActor", (actor, changes, options, userId) => {
  if (changes.system?.attributes?.hp?.value === undefined || userId !== game.user.id
    || game.system.id !== "dnd5e" || actor.token?.hidden) return;
  let sounds = getHpSounds(actor, changes.system.attributes.hp.value);
  if (!sounds || !hpSounds.some(({ key }) => sounds[key])) return;
  let hp = actor.system.attributes.hp;
  // Foundry shares update options across all Actors in a batch.
  options[MODULE_ID] ??= {};
  options[MODULE_ID][actor.id] = { value: hp.value, max: hp.effectiveMax ?? hp.max };
});

Hooks.on("updateActor", (actor, changes, options, userId) => {
  if (userId !== game.user.id || changes.system?.attributes?.hp?.value === undefined) return;
  let before = options[MODULE_ID]?.[actor.id];
  if (!before || actor.token?.hidden) return;
  let hp = actor.system.attributes.hp;
  if (!Number.isFinite(before.value) || !Number.isFinite(hp.value) || before.value === hp.value) return;
  let sounds = getHpSounds(actor, hp.value);
  if (!sounds) return;
  for (let { key, matches } of hpSounds) {
    let src = sounds[key];
    if (!matches(before.value, hp.value, before.max, hp.effectiveMax ?? hp.max)) continue;
    if (typeof src !== "string" || !src.trim()) continue;
    return broadcastSound(src.trim(), game.settings.get(MODULE_ID, "volume"));
  }
});

async function playForMessage(message, rollMode) {
  if (message.author?.id !== game.user.id || !message.rolls.length) return;
  let privateRoll = isPrivateRoll(message, rollMode);
  if (privateRoll && game.settings.get(MODULE_ID, "mutePrivateRolls")) return;
  let replacement = privateRoll ? game.settings.get(MODULE_ID, "privateRollSound").trim() : "";
  if (!replacement && !message.isContentVisible) return;
  let eligibleTriggers = privateRoll ? triggers.filter(trigger => trigger.faces === 20) : triggers;
  let sounded = soundedMessages.get(message) ?? new Set();
  soundedMessages.set(message, sounded);

  if (replacement) {
    if (sounded.has("privateRollSound") || !eligibleTriggers.some(trigger => hasResult(message, trigger))) return;
    sounded.add("privateRollSound");
    return broadcastSound(replacement, defaultVolume);
  }

  let actorSounds;
  let initiative = message.flags.core?.initiativeRoll && !privateRoll && !message.whisper.length;
  if (initiative) {
    if (sounded.has(initiativeSound.key)) return;
    actorSounds = getSpeakerSounds(message);
    let src = actorSounds[initiativeSound.key];
    if (typeof src === "string" && src.trim() && !sounded.size) {
      sounded.add(initiativeSound.key);
      return broadcastSound(src.trim(), game.settings.get(MODULE_ID, "volume"), { initiative });
    }
  }
  let stopId = lastStopId;
  for (let trigger of eligibleTriggers) {
    if (stopId !== lastStopId) return;
    if (sounded.has(trigger.key) || !hasResult(message, trigger)) continue;
    actorSounds ??= getSpeakerSounds(message);
    let actorSound = actorSounds[trigger.key];
    let src = (typeof actorSound === "string" ? actorSound : game.settings.get(MODULE_ID, trigger.key)).trim();
    if (!src) continue;
    sounded.add(trigger.key);

    await broadcastSound(src, game.settings.get(MODULE_ID, "volume"), { initiative });
  }
}

Hooks.on("createChatMessage", (message, options, userId) => {
  if (userId !== game.user.id) return;
  observedMessages.set(message, options.rollMode);
  return playForMessage(message, options.rollMode);
});

Hooks.on("updateChatMessage", (message, changes, options, userId) => {
  if (userId !== game.user.id || !observedMessages.has(message)) return;
  if (!Object.hasOwn(changes, "rolls")) return;
  return playForMessage(message, options.rollMode ?? observedMessages.get(message));
});
