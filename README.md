# Crit Happens

[![Crit Happens 2.0.0](https://img.shields.io/badge/Crit%20Happens-2.0.0-435D8C?style=for-the-badge)](https://github.com/MotoMoto1234/crit-happens/releases/tag/v2.0.0)
[![Foundry VTT 14.371](https://img.shields.io/badge/Foundry%20VTT-14.371-287D3C?style=for-the-badge&logo=foundryvirtualtabletop&logoColor=white)](#compatibility)

[![Buy me a coffee on Ko-fi](https://img.shields.io/badge/Buy%20me%20a%20coffee-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white)](https://ko-fi.com/motomoto0295)

> [!IMPORTANT]
> **My release-testing pledge**  
> I test every build in my live Foundry games before releasing it. Hotfixes are the only exception. This pledge applies to all of my Foundry modules.

Crit Happens plays player or character sounds for a natural 1 or 20 on a d20 and a natural 100 on a d100.

## Compatibility

Requires Foundry VTT 14.371 or later in the V14 series. Dice detection uses core chat messages and requires no other modules. Detection of obscured rolls uses the card flag from Midi-QOL, checked against 14.7.2.

Per-character sound editing supports the standard D&D 5e 6.1.2 PC and NPC sheets and the optional Tidy 5e Sheets 15.1.0 integration.

## Installation

Open Foundry's **Add-on Modules → Install Module**, paste the following **Manifest URL**, and click Install:

```text
https://github.com/MotoMoto1234/crit-happens/releases/latest/download/module.json
```

Alternatively, install manually:

1. Extract the release ZIP into your Foundry User Data `Data/modules` directory. The result should be `Data/modules/crit-happens/module.json`.
2. Restart Foundry and enable **Crit Happens** in your world's Manage Modules screen.
3. Each player opens **Configure Settings → Module Settings → Crit Happens**, sets **Natural 1 sound (d20)**, **Natural 20 sound (d20)**, and **Natural 100 sound (d100)**, and saves. Use a path such as `sounds/victory.ogg` or an accessible audio URL. The file must be hosted where Foundry can load it; a Windows drive filepath will not work. File browsing requires the appropriate Foundry permission; a player can paste a path provided by the GM.

## Character sounds

The GM sets **Per-character sounds** to **Off** (default), **PCs only**, or **PCs and NPCs** in Module Settings. Open or reopen an eligible sheet and click the **Crit Happens Sounds** speaker icon. Tidy's **Configure Header Controls** can move that icon into the sheet menu.

For each result, an owner can choose **Use player setting**, **Custom sound**, or **Silent**. The choices are saved on the world Actor and shared by its owners and tokens, including unlinked copies. A roll with no eligible chat speaker uses the roller's client settings. Volume and listener mute are still client settings.

## GM settings

- Enable **Mute blind, GM, and obscured rolls** to silence Crit Happens for those rolls across the world. This setting takes precedence over the replacement sound.
- Set **Replacement sound for blind, GM, and obscured rolls** to play the same sound for either a natural 1 or a natural 20 on a d20. It plays once per chat message, even if several d20s qualify. Everyone with Crit Happens unmuted can hear it.
- d100 results are always silent on blind, GM, and obscured rolls.
- Both privacy settings default to off or blank. With those defaults, visible d20 rolls use the configured Actor or player sounds and blind rolls hidden from the roller stay silent. A GM's self roll can have the same recipient list as a GM roll. If Foundry supplies no explicit roll mode for that message, the private roll settings apply.
- Reload all connected clients after updating so the new settings apply on every roller's client.

## Behavior

- Personal sounds, volume, and mute are client scoped. They do not follow an account between devices, and accounts sharing the same browser storage share these settings.
- Only the rolling player's client initiates playback, broadcasting the selected filepath and volume through the module's socket. All unmuted clients hear the selected sound, including the roller.
- Enable **Mute Crit Happens on this client** in Module Settings to silence this module for yourself. This includes your own rolls and other players' rolls, stops currently playing module sounds, and cancels pending module playback. Your rolls still broadcast your configured sounds to other players. Other Foundry audio is unaffected. The toggle is saved for this browser/client and defaults to off.
- Each listener's Interface volume still applies. Sound files must be accessible to all listeners.
- Checks individual active die results, ignoring modifiers to the total. A d20 showing 19 with +1 does not trigger; a d20 showing 20 with -1 does.
- Discarded and rerolled results do not trigger, including a discarded 20 with disadvantage.
- Plays each matching sound category once per chat message. A message containing both a natural 1 and a natural 20 plays both configured sounds; sounds may overlap. Repeated results in the same category do not repeat the sound. Also handles rolls added by the originating client to a newly created message during the session, including a newly matching category.
- Loading chat history or editing an old message from an earlier session does not trigger.
- Requires structured dice in a ChatMessage. Rolls never posted to chat, plain text/inline results without message roll data, and rolls created on another user's behalf by a different client are not covered.
- Plays when the chat roll arrives; it does not wait for third-party dice animations.
- A blank player filepath disables that category when using player settings. A natural 1 means 1 on a d20, and a 1 on a d100 or another die stays silent.

## Validation

Tested in a Foundry 14.371 world running D&D 5e 6.1.2. Browser checks covered natural 1, 20, and 100 sounds, GM and blind rolls, self rolls updated after creation, duplicate suppression, and audio queued before the first user interaction. A GM and a player verified one playback per listener and continued broadcasting from a muted client.

The standard character sheet saved an Actor sound profile. Tidy 5e Sheets 15.1.0 opened the sound editor from both character and NPC sheets. The Midi-QOL 14.7.2 obscured-roll flag was checked against its source and exercised on a test chat message.

## License

[MIT License](LICENSE).
