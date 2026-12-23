# Crit Happens

[![Crit Happens 1.8.0](https://img.shields.io/badge/Crit%20Happens-1.8.0-435D8C?style=for-the-badge)](https://github.com/MotoMoto1234/crit-happens/releases/tag/v1.8.0)
[![Foundry VTT 13.351](https://img.shields.io/badge/Foundry%20VTT-13.351-287D3C?style=for-the-badge&logo=foundryvirtualtabletop&logoColor=white)](#compatibility)

[![Buy me a coffee on Ko-fi](https://img.shields.io/badge/Buy%20me%20a%20coffee-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white)](https://ko-fi.com/motomoto0295)

> [!IMPORTANT]
> **My release-testing pledge**  
> I test every build in my live Foundry games before releasing it. Hotfixes are the only exception. This pledge applies to all of my Foundry modules.

Crit Happens plays player or character sounds for a natural 1 or 20 on a d20 and a natural 100 on a d100. Characters can also have sounds for rolling initiative, leaving combat, and D&D 5e HP changes. GMs can enable [screen shake on critical hits](#critical-hit-shake).

## Compatibility

Works with Foundry VTT v13 and was checked against the 13.351 source. Sounds work across game systems without additional modules. Detection of obscured rolls uses the card flag from Midi-QOL, checked against 13.0.74. Optional critical hit shake requires Midi-QOL and Sequencer.

Per-character sound editing supports the standard D&D 5e 5.2.5 PC and NPC sheets and the optional Tidy 5e Sheets 12.5.5 integration.

## Installation

Open Foundry's **Add-on Modules → Install Module**, paste the following **Manifest URL**, and click Install:

```text
https://github.com/MotoMoto1234/crit-happens/releases/latest/download/module.json
```

Alternatively, install manually:

1. Extract the release ZIP into your Foundry User Data `Data/modules` directory. The result should be `Data/modules/crit-happens/module.json`.
2. Restart Foundry and enable **Crit Happens** in your world's Manage Modules screen.
3. Each player opens **Configure Settings → Module Settings → Crit Happens**, sets **Natural 1 sound (d20)**, **Natural 20 sound (d20)**, and **Natural 100 sound (d100)**, and saves. Use a path such as `sounds/victory.ogg` or an accessible audio URL. The file must be hosted where Foundry can load it; a Windows drive filepath will not work. File browsing requires the appropriate Foundry permission; a player can paste a path provided by the GM.

## Critical hit shake

With **Midi-QOL** and **Sequencer** active, the GM can enable **Configure Settings → Module Settings → Crit Happens → Shake the screen on critical hits**. It defaults to off. Disable any world script that already shakes the screen on critical hits to avoid playing the effect twice.

On a public critical hit, the canvas shakes for one second after a 250 ms delay for everyone viewing the attack's scene. Crit Happens uses Midi-QOL's critical result, including expanded critical ranges. Natural 20s on checks and saves do not trigger it. Private, whispered and obscured rolls are skipped, as are GM attacks when Midi-QOL hides the critical result.

Enable **Disable critical hit shake on this client** to keep your own screen still. Foundry's Photosensitive Mode also prevents the shake. Sound settings and the GM's stop sounds macro work independently.

## Character sounds

The GM sets **Per-character sounds** to **Off** (default), **PCs only**, or **PCs and NPCs** in Module Settings. Open or reopen an eligible sheet and click the **Crit Happens Sounds** speaker icon. Tidy's **Configure Header Controls** can move that icon into the sheet menu.

For each result, an owner can choose **Use player setting**, **Custom sound**, or **Silent**. The choices are saved on the world Actor and shared by its owners and tokens, including unlinked copies. A roll with no eligible chat speaker uses the roller's client settings. Volume and listener mute are still client settings.

### Character events

Use the same speaker icon and scroll to **Character events**. Each field accepts a sound path or URL. Blank fields skip the event unless the GM has set a default for 1 HP.

- **Rolls initiative** plays once for a public initiative roll marked by Foundry in chat. A configured initiative sound takes priority over a natural 1 or 20. If blank, normal dice sounds still apply. Editing the initiative number by hand does not trigger a sound. Private rolls keep their existing dice and privacy rules.
- **Leaves combat** plays when the character is removed from the combat tracker. Ending the encounter plays each remaining combatant's configured sound once. Hidden combatants and hidden tokens stay silent. Marking a character defeated or ending their turn does not trigger this sound.
- **Drops to 0 HP** plays when positive HP reaches zero.
- **Regains HP from 0** plays when HP rises from zero to any positive value.
- **Lands on exactly 1 HP** plays when HP changes to 1.
- **Drops below half HP** plays when HP falls from at least half to strictly below half the effective maximum. With 20 maximum HP, dropping to 10 stays quiet and dropping from 10 to 9 triggers. Further damage below half does not repeat this sound.

Each listener hears public initiative and combat exit sounds one at a time in the order they arrive. This includes natural 1 and 20 sounds used for initiative when the character has no initiative sound. The order can differ between listeners. Short clips keep the queue moving. Muting clears the queue for that listener. HP changes and other rolls still play immediately.

The four HP events use D&D 5e's current HP, excluding temporary HP. Only the first matching HP event with a sound plays, in the order above. Healing from 0 to 1 plays the recovery sound if set, otherwise the 1 HP sound if set. Manual HP edits count. Hidden unlinked tokens skip HP sounds.

## GM hotbar stop button

Create a **Script** macro named **Stop Crit Happens Sounds** and drag it to your hotbar.

```js
await game.modules.get("crit-happens").api.stopAllSounds();
```

One click stops Crit Happens audio on all connected clients, cancels pending playback, and clears queued initiative and combat exit sounds. The next event plays normally. Music, ambient sounds, other modules, and personal mute settings are unaffected. The GM needs permission to modify world settings. All connected clients need the updated module loaded.

## GM settings

- In D&D 5e, **Default 1 HP sound for NPCs and PCs** applies to both NPCs and PCs, even without a sound profile. An enabled character's own 1 HP sound overrides it. The default still works when **Per-character sounds** is off or limited to PCs. Clear the GM field to disable the fallback.
- Enable **Mute blind, GM, and obscured rolls** to silence Crit Happens for those rolls across the world. This setting takes precedence over the replacement sound.
- Set **Replacement sound for blind, GM, and obscured rolls** to play the same sound for either a natural 1 or a natural 20 on a d20. It plays once per chat message, even if several d20s qualify. Everyone with Crit Happens unmuted can hear it.
- d100 results are always silent on blind, GM, and obscured rolls.
- Both privacy settings default to off or blank. With those defaults, visible d20 rolls use the configured Actor or player sounds and blind rolls hidden from the roller stay silent. A GM's self roll can have the same recipient list as a GM roll. If Foundry supplies no explicit roll mode for that message, the private roll settings apply.
- Reload all connected clients after updating so the new settings apply on every roller's client.

## Behavior

- Personal sounds, volume, and mute are client scoped. They do not follow an account between devices, and accounts sharing the same browser storage share these settings.
- The client that rolls, changes HP, removes a combatant, or ends the encounter broadcasts the selected filepath and volume through the module's socket. All unmuted clients hear the selected sound, including the sender.
- Enable **Mute Crit Happens on this client** in Module Settings to silence this module for yourself. This includes your own rolls and other players' rolls, stops currently playing module sounds, and cancels pending module playback. Your rolls still broadcast your configured sounds to other players. Other Foundry audio is unaffected. The toggle is saved for this browser/client and defaults to off.
- Each listener's Interface volume still applies. Sound files must be accessible to all listeners.
- Checks individual active die results, ignoring modifiers to the total. A d20 showing 19 with +1 does not trigger; a d20 showing 20 with -1 does.
- Discarded and rerolled results do not trigger, including a discarded 20 with disadvantage.
- Plays each matching sound category once per chat message. A message containing both a natural 1 and a natural 20 plays both configured sounds; sounds may overlap. Repeated results in the same category do not repeat the sound. Also handles rolls added by the originating client to a newly created message during the session, including a newly matching category.
- Loading chat history or editing an old message from an earlier session does not trigger.
- Roll sounds require structured rolls in a ChatMessage. Rolls never posted to chat, plain text/inline results without message roll data, and rolls created on another user's behalf by a different client are not covered.
- Plays when the chat roll arrives; it does not wait for third-party dice animations.
- A blank player filepath disables that category when using player settings. A natural 1 means 1 on a d20, and a 1 on a d100 or another die stays silent.

## Validation

In an isolated Foundry 13.351 world with D&D 5e 5.2.5, Midi-QOL 13.0.74 and Sequencer 4.0.1, an attack that scored a critical hit on a 19 shook the GM and player screens once each. A separate test confirmed that opting out on the player's client kept only that screen still.

Automated tests cover Actor sound selection, sheet controls and permissions, private rolls, roll updates, HP thresholds, and queued initiative and combat exit sounds. In an isolated Foundry 13.351 world with D&D 5e 5.2.5, tests verified sheet saves, sequential initiative playback, the GM's 1 HP fallback, batch updates, and an unlinked token. GM and player clients played the same exit sounds on individual removal and encounter end, skipping a hidden combatant. The GM hotbar macro stopped playback on both clients while unrelated audio continued.

## License

[MIT License](LICENSE).
