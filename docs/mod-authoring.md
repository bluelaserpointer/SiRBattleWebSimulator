# Author a simulator Mod

Use this guide to generate a portable Mod for **SiR Battle Lab**. Format 2 supports enemies and encounters in `encounters.json`, cards in `cards.json`, and trinkets in `trinkets.json`. Include at least one content file alongside the manifest.

## Quick path for AI assistants

1. Start with the smallest documented definition that expresses the requested behavior. Reuse built-in [enemy actions and patterns](#fields-and-supported-behavior), [card effects](#add-a-playable-card), or [trinket triggers](#add-an-equippable-trinket). When behavior needs conditions, battle-state values, or multiple effects, compose the existing [rule operations](#compose-effects-with-conditions). Check [the Mod parser](../src/data/encounterMods.ts) for accepted fields and defaults, or [the rule runtime](../src/game/modRules.ts) for execution details. If the format cannot express a requirement, follow [the Remix decision guide](#decide-whether-the-request-needs-a-remix).
2. Keep the default background, formation, and action labels unless the request calls for changes. You can reference a shipped image. Include new art under `assets/` only when needed. Use the user's language for the base text and add translations or sound when requested.
3. In an AI Studio project or Remix, write the files directly to `mods/<manifest-id>/` at the project root. Put `manifest.json`, at least one content JSON, and any packaged images there. Use a unique manifest ID. The preview discovers these files and lists them under **Mod → Project mods**, enabled by default. Refresh the preview after editing if needed.
4. Verify that the Mod appears in the preview, then check the requested behavior in battle. Tell the user where to find the new content. **Export** creates a portable `.sir-mod.zip` that recipients can install with **Import mod** in another copy of Battle Lab.

## Decide whether the request needs a Remix

When asked to make a Mod, start with the documented fields, operations, and triggers. Keep the simulator source unchanged for a portable Mod. If the request requires a new operation, event trigger, state field, or engine behavior, tell the user what is missing and which part needs a Remix **before changing the simulator source**. Let the user choose between a design supported by the portable format and the full behavior in a Remix.

For an approved Remix with a new compatibility contract, set `MOD_ENGINE_ID` in [encounterMods.ts](../src/data/encounterMods.ts) to a unique ID, for example `glass-moth-remix-v1`. Add `"requiresEngine": "glass-moth-remix-v1"` to the manifest of each Mod that depends on the Remix. Share the Remix project together with the ZIP and tell the recipient which project to import it into. Changing the engine ID when the contract changes prevents packages that require the earlier contract from being accepted.

The importer matches `requiresEngine` exactly and reports a mismatch before validating the content. Omit the field for ordinary portable Mods. The standard project uses `sir-battle-web`. `formatVersion` describes the ZIP data format, and the optional `version` describes the Mod release. An older simulator build that predates this check may ignore the marker, so include the Remix requirement in the share message as well.

## Start with one enemy

Create these files under `mods/glass-moth/`. When exported, they appear at the ZIP root.

```text
manifest.json
encounters.json
assets/glass-moth.png
```

`manifest.json`

```json
{
  "formatVersion": 2,
  "id": "glass-moth",
  "name": "Glass Moth"
}
```

`encounters.json`

```json
{
  "enemies": [
    {
      "id": "moth",
      "name": "Glass Moth",
      "hp": 24,
      "maxLust": 35,
      "image": "assets/glass-moth.png",
      "actions": [
        { "kind": "block", "value": 4 },
        { "kind": "damage", "value": 7, "hits": 2 }
      ]
    }
  ],
  "encounters": [
    {
      "id": "moth-cave",
      "name": "A Light in the Cave",
      "enemies": ["moth"]
    }
  ]
}
```

This enemy opens with 4 block, then deals two hits of 7 base damage, and repeats the cycle. The importer provides action labels, a cave background, and a battle position and sprite size. Include a real transparent PNG at the indicated path.

## Fields and supported behavior

| Location | Required | Optional |
| --- | --- | --- |
| Manifest | `formatVersion: 2`, `id`, `name` | `version`, `author`, `description`, `requiresEngine`. All are strings. |
| Enemy | `id`, `name`, `hp`, `maxLust`, `image`, `actions` | `initialTraits`, `actionPattern`, `lustActionWeight` |
| Encounter | `id`, `name`, `enemies` | `description`, `background` |
| Encounter enemy slot | An enemy ID string, or an object with `enemy` | The object form accepts `initialActionIndex`, `position`, and `layout` |
| Action | `kind`, `value` | `label`, plus the fields listed below |

Use lowercase ASCII IDs with digits, hyphens, or underscores, starting with a letter or digit. IDs are at most 64 characters. Each enemy and encounter ID must be unique within its own list. The manifest ID identifies the installed package, so use a distinct ID for a separate Mod. Roster entries reference unprefixed enemy IDs in the same ZIP. Repeat an ID to create multiple instances of that enemy. The roster order is the action order.

Enemy starting HP and maximum Lust are integers from 1 to 9999. Current Lust and block start at zero. Set `initialTraits` to a map such as `{"strength": 2}` using built-in trait IDs and integer stacks from 1 to 999. Use the project's `TRAITS` list in [catalog.generated.ts](../src/data/catalog.generated.ts) to confirm exact IDs and the engine to confirm their battle behavior.

| Action `kind` | Meaning of `value` | Optional behavior |
| --- | --- | --- |
| `damage` | Base damage per hit | `hits` defaults to 1 and accepts 1–12. `playerTrait: {"id":"weak","stacks":1}` applies a built-in trait to the player after the attack. |
| `lust` | Base Lust applied to the player | The engine applies the player's current modifiers. |
| `block` | Base block gained by the acting enemy | `guardAllies: true` gives block to all living enemies. |
| `buff` | Trait stacks gained by the acting enemy | `trait` is required and must be a built-in trait ID. |
| `escape` | Use 0 | Ends the encounter as an escape. |
| `rules` | Omit | Executes the action's `steps`. Supply a descriptive `label` for the special intent. |

Action values are integers from 0 to 9999. For a built-in sound, set `sound` to an existing game SFX path, for example `/assets/game/music src/monster sfx/guard.ogg`. Use `soundAtWindup: true` for the wind-up timing. Available paths point to shipped Ogg files in the `sfx/` or `monster sfx/` folders under `public/assets/game/music src/`. Format 2 packages can carry image files. Audio uses the simulator's built-in SFX library.

### Action selection

- Omit `actionPattern` for a repeating cycle. `"alternating"` is the explicit equivalent and works with any number of actions. The first index is 0 by default. For example, `{"enemy":"moth","initialActionIndex":1}` starts with the second action.
- `"lust-weighted"` requires at least one regular action and one action with `lustAction: true`. The chance of selecting the Lust action group is `lustActionWeight × currentLust / maxLust`, with a default weight of 1.25. The engine then chooses uniformly within that group. It chooses the opening action from the regular group.
- `"deer"` uses exactly two actions. Index 0 is the regular action. After index 0, index 1 has a chance based on the same Lust ratio with a default weight of 0.75. Index 1 is always followed by index 0. Both weighted patterns accept weights from 0 to 10.

### Images and placement

Use a PNG, JPEG, or WebP file and reference it with a case-matching relative path under `assets/`. Use ASCII letters, digits, hyphens, and underscores in path segments. A built-in image can be referenced with its shipped `/assets/game/...` path. Transparent images work best for enemy sprites.

Omit placement unless the encounter needs a specific composition. The automatic formation fits sprites in battle and arranges rosters of five or more in two rows. For precise placement, `position` is the horizontal center as a fraction of the screen width (0–1). A custom `layout` uses the 1920 × 1080 battle coordinate system. Supply `centerY`, `width`, `height`, `spriteX`, `spriteY`, `intentY`, and `statsY`. Optional `intentX` and `statsX` shift those panels horizontally, and `spriteScale` scales the artwork. For example:

```json
{
  "enemy": "moth",
  "position": 0.24,
  "initialActionIndex": 1,
  "layout": {
    "centerY": 430,
    "width": 380,
    "height": 340,
    "spriteX": 0,
    "spriteY": 0,
    "spriteScale": 0.5,
    "intentY": 220,
    "statsY": 570
  }
}
```

## Add a playable card

Put `cards.json` next to `manifest.json`. A card-only package needs those two files and any artwork it references. Use a unique manifest ID for that package.

```json
{
  "cards": [
    {
      "id": "shell-stance",
      "name": "Shell Stance",
      "cost": 1,
      "effect": { "kind": "block", "amount": 8 }
    }
  ]
}
```

This card costs 1 mana and grants 8 base block. Required fields are `id`, `name`, `cost` (integer 0–99), and `effect`. Optional fields are `type`, `target`, `icon`, `detail`, `description`, `retain`, `exhaust`, and `sound`.

- `type` accepts `ACTION`, `SKILL`, and `POWER`. Damage effects default to `ACTION`, and the rest default to `SKILL`. Set `retain` to keep the card in hand at turn end or `exhaust` to exhaust it after use.
- `icon` points to an image using the same asset paths as enemy art. Provide only the illustration. The simulator centers it inside the card's artwork area and preserves its aspect ratio. Leave `icon` out for a text-only card. `detail` overrides the generated in-battle effect text. Use `description` for optional additional text.
- `sound` references a shipped battle SFX path, as for enemy actions.

For a basic card, use `kind` and integer `amount` plus the fields in this table. The first target in each row is the default. `all` means all enemies, and `everyone` includes the player. Use a rules effect for multiple operations or conditions.

| Effect kind | Valid `target` values | Meaning of `amount` / extra fields |
| --- | --- | --- |
| `damage` | `enemy` | Base damage to one enemy |
| `damage-times` | `enemy` | Base damage per hit. Requires `times` from 1 to 12. |
| `damage-all` | `all` | Base damage to every living enemy |
| `block` | `self` | Base block gained |
| `lust` | `enemy`, `all` | Base Lust applied |
| `lust-reduce` | `self`, `enemy`, `all`, `everyone` | Lust removed |
| `heal` | `self` | HP restored up to maximum HP |
| `trait` | `self`, `enemy`, `all`, `everyone` | 1–999 stacks. Requires `trait` with a supported built-in trait ID, such as `strength`. |
| `draw` | `self` | 0–6 cards, respecting the hand limit |

For effects without a narrower range, `amount` accepts 0–9999. After enabling a Mod, open **デッキ** to add its cards. A card can be used in any available encounter. Disabling the Mod takes its cards out of the active deck until it is re-enabled. Unregistering the Mod removes its cards from the saved deck.

## Compose effects with conditions

For a card, use `"effect": {"kind":"rules","steps":[...]}` and supply `detail` describing the behavior. For an enemy, add an action with `"kind":"rules"` and `steps` at the action's top level. Each step runs in order. A branch or amount can use the state produced by earlier steps.

This card gains 8 block, then gains 2 more for each remaining ACTION card in hand if the player is at half HP or below:

```json
{
  "id": "desperate-guard",
  "name": "Desperate Guard",
  "cost": 1,
  "detail": "Gain 8 block. At half HP or below, gain 2 additional block per remaining ACTION card in hand.",
  "effect": {
    "kind": "rules",
    "steps": [
      { "op": "block", "target": "player", "amount": 8 },
      {
        "if": {
          "op": "lte",
          "left": { "path": "battle.player.hp" },
          "right": { "math": "/", "left": { "path": "battle.player.maxHp" }, "right": 2 }
        },
        "then": [
          {
            "op": "block",
            "target": "player",
            "amount": {
              "math": "*",
              "left": 2,
              "right": {
                "count": "battle.hand",
                "where": { "op": "eq", "left": { "path": "item.type" }, "right": "ACTION" }
              }
            }
          }
        ]
      }
    ]
  }
}
```

### Read the battle state

Use `{"path":"battle.player.hp"}` to read a field. Paths can traverse any own field of the exposed state, including array indices and `length`. Consult [types.ts](../src/game/types.ts) for the current field names.

| Root | Available data |
| --- | --- |
| `battle` | Live `BattleState`: player, enemies, hand, draw pile, discard pile, exhaust pile, chanting, turn, and other state fields. For example, `battle.enemies.0.traits.strength`. |
| `initial` | For cards, the state before paying mana and removing the played card from hand. For enemy actions, the state when the player ended the turn, before hand cleanup. |
| `source` | The current player for a card, or the acting enemy for an enemy action. |
| `target` | The selected enemy for a targeted card, or the player for an enemy action. |
| `card` | The played card, inside a card effect. |
| `event.kind` | The current trigger name inside a trinket rule. |
| `item` | The current element inside a count filter. |

Use `{"path":"battle.player.traits.strength","fallback":0}` for optional fields. A comparison with a missing value is false. `{"count":"battle.hand"}` counts all cards. Add `where` to count only matching cards. Arithmetic accepts `+`, `-`, `*`, and `/` on numeric values. Conditions use `eq`, `ne`, `lt`, `lte`, `gt`, and `gte` with `left` and `right`. Combine them with `{"all":[...]}`, `{"any":[...]}`, or `{"not":...}`. A branch uses `if`, `then`, and an optional `else`; both branches are step arrays.

### Apply effects

Every operation uses `op`, `target`, and `amount`. Operations are `damage`, `block`, `lust`, `heal`, `trait`, and `draw`. A trait operation also needs a built-in `trait` ID. Targets are `player`, `source`, `target`, and `all-enemies`. Draw uses `player`; use `all-enemies` for area effects, or set a card's top-level `target` to `enemy` to allow selecting a single target. Amounts are floored to whole numbers and capped at 9999. Steps with missing, negative, or non-finite amounts are skipped.

Rules read the simulator's battle state and apply the operations above at card play, at an enemy's scheduled action, or at a supported trinket trigger. Enemy rules show a special intent with the action label; their amount is evaluated when the action executes.

### Show battle dialogue

Add a `say` step to card rules, enemy action rules, or a trinket trigger. It can also go inside a conditional branch.

```json
{ "op": "say", "speaker": "player", "text": "The bell's sound gives me a little protection." }
```

Supply `text` as plain text (1–240 characters). `speaker` defaults to `source`, the acting enemy or the Sister. Use `player` for the Sister or `target` for a selected target. A target line is skipped when there is no target. Add `name` (up to 48 characters) to override the displayed speaker or give the trinket a voice of its own.

Lines from the current action appear in order in the battle dialogue panel. Click the panel or press Enter to advance, or press Escape to dismiss the current queue. The modal pauses interaction and the transition to the next enemy action. The triggering action's rules resolve together, so a line inside a sequence serves as a message rather than an intermediate confirmation. Use short lines for recurring triggers.

## Add an equippable trinket

Put `trinkets.json` next to `manifest.json`. Each trinket requires `id`, `name`, `description`, and `triggers`. The optional `icon` uses the same asset paths as enemy and card art. The description appears in the equipment screen and in the battle tooltip.

```json
{
  "trinkets": [
    {
      "id": "chipped-bell",
      "name": "Chipped Bell",
      "description": "Gain 3 block at battle start. Gain 1 block whenever you draw an ACTION card or play a SKILL card.",
      "triggers": {
        "battle-start": [
          { "op": "block", "target": "player", "amount": 3 }
        ],
        "card-drawn": [
          {
            "if": { "op": "eq", "left": { "path": "card.type" }, "right": "ACTION" },
            "then": [{ "op": "block", "target": "player", "amount": 1 }]
          }
        ],
        "card-played": [
          {
            "if": { "op": "eq", "left": { "path": "card.type" }, "right": "SKILL" },
            "then": [{ "op": "block", "target": "player", "amount": 1 }]
          }
        ]
      }
    }
  ]
}
```

Each trigger uses the same step arrays, conditions, and values as card and enemy rules. Choose one or more keys:

| Trigger | When it runs | Context |
| --- | --- | --- |
| `battle-start` | Once per battle, after built-in starting bonuses and before the opening draw. Restarting starts a fresh battle. | `source` is the player and `initial` is the state before the first Mod battle-start trigger. |
| `card-drawn` | Once per card as it enters the hand through a draw, including the opening hand and draws from effects. | `card` is the drawn card. `initial.hand` is the hand before that card was added. Use effects other than `draw` in this trigger to keep draws from recursively generating draws. |
| `card-played` | After a successful card's effects and any required selection, just before the played card is placed in its destination pile. | `card` is the played card. `target` is the selected enemy, if any. `initial` is the pre-play state for immediate cards, or the state at the pending selection for cards that pause for a choice. |

After enabling the Mod, open **装飾品** and equip the trinket. It appears in the battle HUD and works with either built-in or Mod encounters. Disabling the Mod suspends the equipped trinket until re-enabled. Unregistering the Mod clears its saved equipment selection.

## Add translations

A single-language mod is valid. Keep the base text fields and optionally add a `translations` object to individual entries. Use `ja`, `zh` (Simplified Chinese), or `en`. The game falls back to each base field individually when its translation is absent.

```json
{
  "id": "bell-guard",
  "name": "Bell Guard",
  "cost": 1,
  "detail": "Gain 8 block.",
  "effect": { "kind": "block", "amount": 8 },
  "translations": {
    "zh": { "name": "钟壳防御", "detail": "获得 8 护甲。" },
    "ja": { "name": "鐘殻の構え" }
  }
}
```

Cards accept translated `name`, `detail`, and `description`. Manifest, encounter, and trinket entries accept `name` and `description`. Enemy entries accept `name`. IDs and combat rules are shared across languages.

## Validate before sharing

1. Write UTF-8 JSON. Put the manifest and each content JSON directly at the ZIP root, alongside any `assets/`.
2. Check that each roster reference resolves to an enemy in the package and every packaged image path matches a real file. If supplied, `encounters.json` supports 1–48 enemy definitions, 1–48 encounters, 1–8 roster slots per encounter, and 1–24 actions per enemy. If supplied, `cards.json` supports 1–96 cards and `trinkets.json` supports 1–48 trinkets. Keep the ZIP within 24 MiB, its imported contents within 48 MiB after extraction, and each JSON within 512 KiB.
3. In the simulator, open **Mod → Mod を読み込む**, select the ZIP, and switch it to **有効**. Open **遭遇**, select your encounter, and start the battle. Verify the roster, portraits, first intents, and the next turn's behavior.
4. For cards, add the Mod card to the deck and play it. For trinkets, equip the item and verify each trigger. Share the ZIP. The downloadable example under **Mod → サンプルを保存** contains the Bell-Shell Crab encounter, a playable block card, and the Chipped Bell trinket.

When extending the format, update this guide along with the validator in [encounterMods.ts](../src/data/encounterMods.ts) and the ZIP loader in [modArchives.ts](../src/data/modArchives.ts).
