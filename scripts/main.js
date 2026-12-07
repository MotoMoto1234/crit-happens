let MODULE_ID = "crit-happens";
let observedMessages = new WeakMap();
let soundedMessages = new WeakMap();
let receivedEvents = new Set();
let activeSounds = new Set();
let soundEditors = new WeakMap();
let tidyApi;
let muteGeneration = 0;
let SOCKET = `module.${MODULE_ID}`;
let defaultVolume = 0.8;
let soundEditorLabel = "Crit Happens Sounds";
let soundEditorIcon = "fa-solid fa-volume-high";
let triggers = [
  { key: "natural1Sound", name: "Natural 1 sound (d20)", faces: 20, result: 1 },
  { key: "natural20Sound", name: "Natural 20 sound (d20)", faces: 20, result: 20 },
  { key: "natural100Sound", name: "Natural 100 sound (d100)", faces: 100, result: 100 }
];

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "muteSounds", {
    name: "Mute Crit Happens on this client",
    hint: "Silence all Crit Happens sounds for you, including your own rolls. Other players still hear your configured sounds. Useful when streaming. Does not mute other Foundry audio.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: async muted => {
      if (!muted) return;
      muteGeneration++;
      await Promise.allSettled([...activeSounds].map(sound => sound.stop()));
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
  game.settings.register(MODULE_ID, "actorSoundMode", {
    name: "Per-character sounds",
    hint: "Let owners set sounds on individual character sheets. PCs and NPCs also enables sound profiles on NPC sheets.",
    scope: "world",
    config: game.user.isGM,
    type: String,
    choices: { off: "Off", pcs: "PCs only", all: "PCs and NPCs" },
    default: "off"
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
  game.socket.on(SOCKET, receiveSound);
});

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

function getActorSounds(message) {
  let mode = game.settings.get(MODULE_ID, "actorSoundMode");
  if (mode === "off") return {};
  let actor = getWorldActor(foundry.documents.ChatMessage.getSpeakerActor(message.speaker));
  return usesActorSounds(actor, mode) ? actor.getFlag(MODULE_ID, "actorSounds") ?? {} : {};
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
  let content = document.createElement("div");
  content.innerHTML = triggers.map(({ key, name }) => {
    let src = typeof originalSounds[key] === "string" ? originalSounds[key] : undefined;
    return `<fieldset>
      <legend>${name}</legend>
      <select name="${key}Mode" aria-label="${name} source">
        <option value="player"${src === undefined ? " selected" : ""}>Use player setting</option>
        <option value="custom"${src ? " selected" : ""}>Custom sound</option>
        <option value="silent"${src === "" ? " selected" : ""}>Silent</option>
      </select>
      <file-picker name="${key}" type="audio" value="${foundry.utils.escapeHTML(src ?? "")}" placeholder="Audio path or URL"></file-picker>
    </fieldset>`;
  }).join("");

  let dialog = new foundry.applications.api.DialogV2({
    window: { title: `${soundEditorLabel} (${actor.name})` },
    position: { width: 460 },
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
          for (let { key, name } of triggers) {
            let mode = button.form.elements.namedItem(`${key}Mode`).value;
            let picker = button.form.querySelector(`file-picker[name="${key}"]`);
            let src = mode === "custom" ? picker.value.trim() : "";
            if (mode === "custom" && !src) {
              ui.notifications.warn(`Crit Happens: Enter an audio path for ${name}.`);
              picker.input?.focus();
              return;
            }
            let value = mode === "player" ? undefined : src;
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

async function receiveSound(data) {
  if (!data || typeof data.id !== "string" || typeof data.src !== "string"
    || !Number.isFinite(data.volume) || receivedEvents.has(data.id)) return;
  receivedEvents.add(data.id);
  if (receivedEvents.size > 1000) receivedEvents.delete(receivedEvents.values().next().value);
  if (game.settings.get(MODULE_ID, "muteSounds")) return;

  let sound;
  let generation = muteGeneration;
  try {
    if (game.audio.locked) {
      await game.audio.unlock;
      if (generation !== muteGeneration || game.settings.get(MODULE_ID, "muteSounds")) return;
    }
    sound = game.audio.create({ src: data.src, context: game.audio.interface, singleton: false });
    activeSounds.add(sound);
    sound.addEventListener("end", () => activeSounds.delete(sound), { once: true });
    sound.addEventListener("stop", () => activeSounds.delete(sound), { once: true });
    await sound.load();
    if (generation !== muteGeneration || game.settings.get(MODULE_ID, "muteSounds")) {
      activeSounds.delete(sound);
      return;
    }
    await sound.play({ volume: Math.max(0, Math.min(1, data.volume)), loop: false });
    if (generation !== muteGeneration || game.settings.get(MODULE_ID, "muteSounds")) await sound.stop();
  } catch (error) {
    activeSounds.delete(sound);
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

function isPrivateRoll(message, messageMode) {
  if (message.blind || message.flags["midi-qol"]?.obscureRoll) return true;
  if (messageMode === "self") return false;
  if (messageMode === "gm" || messageMode === "blind") return true;
  return message.whisper.length > 0 && message.whisper.every(id => game.users.get(id)?.isGM);
}

async function broadcastSound(src, volume) {
  try {
    let data = { id: foundry.utils.randomID(), src, volume };
    game.socket.emit(SOCKET, data);
    await receiveSound(data);
  } catch (error) {
    console.error(`${MODULE_ID} | Could not broadcast the configured sound.`, error);
    ui.notifications.warn("Crit Happens: Could not broadcast the sound.");
  }
}

async function playForMessage(message, messageMode) {
  if (message.author?.id !== game.user.id || !message.rolls.length) return;
  let privateRoll = isPrivateRoll(message, messageMode);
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
  for (let trigger of eligibleTriggers) {
    if (sounded.has(trigger.key) || !hasResult(message, trigger)) continue;
    actorSounds ??= getActorSounds(message);
    let actorSound = actorSounds[trigger.key];
    let src = (typeof actorSound === "string" ? actorSound : game.settings.get(MODULE_ID, trigger.key)).trim();
    if (!src) continue;
    sounded.add(trigger.key);

    await broadcastSound(src, game.settings.get(MODULE_ID, "volume"));
  }
}

Hooks.on("createChatMessage", (message, options, userId) => {
  if (userId !== game.user.id) return;
  observedMessages.set(message, options.messageMode);
  return playForMessage(message, options.messageMode);
});

Hooks.on("updateChatMessage", (message, changes, options, userId) => {
  if (userId !== game.user.id || !observedMessages.has(message)) return;
  if (!Object.hasOwn(changes, "rolls")) return;
  return playForMessage(message, options.messageMode ?? observedMessages.get(message));
});
