# Installation and dependencies

**English** · [简体中文](install.md) · [Home](../README.md) · [Video demos](clips.en.md)

3DFVTT targets **Foundry VTT v13 and dnd5e 5.x**. The development baseline is Foundry 13.351 with dnd5e 5.2.5. The basic tabletop runs without additional Foundry modules. See [optional modules](#optional-modules) for flight, 3D targeting, and automation.

The DM or server administrator installs the module once. Players join the world using a desktop browser with WebGL 2. The module interface in this release is in Chinese. The steps below include the labels to look for.

**Upgrading from 0.86.0 / 0.87.0** — Update the module and reload the clients. Existing standard imports resolve the new city without reimporting or rewriting world documents. Keep custom maps outside the module directory. For other rulesets, see the [community map guide](community-maps.md).

**Before starting combat**, read [automation and NPC turns](combat.md#english). Eligible NPCs move, spend resources, apply damage and end turns by default. Disable default NPC control for manual encounters.

## Install with the manifest

Copy the manifest URL.

```text
https://github.com/Madokamaes/3D-FVTT/releases/latest/download/module.json
```

1. In Foundry Setup, open **Add-on Modules → Install Module**. Paste the URL into **Manifest URL** and click **Install**.
2. Enter your world, open **Manage Modules**, check **3DFVTT · 三维棋盘**, and save. Reload when prompted.
3. As GM, open **Configure Settings**, select 3DFVTT, and enable **允许三维移动** (Allow 3D movement). This defaults to on. Check for a saved override when upgrading.
4. Open a scene and click the cube icon under Token Controls on the left. To use the included maps, follow the import steps below.

For a manual installation, download **fvtt-browser-3d.zip** from the [latest release](https://github.com/Madokamaes/3D-FVTT/releases/latest). Extract it under your Foundry user data directory so that the manifest is at `Data/modules/fvtt-browser-3d/module.json`. The full download is about 705 MiB and takes about 1,024 MiB on disk. GitHub’s automatically generated source archives are for development.

## Import the included scenes

As GM, create a macro in an empty hotbar slot, set the type to **Script**, paste the following code, save, and run it once.

```js
try {
  const api = game.modules.get("fvtt-browser-3d")?.api;
  if (!api?.importConstantinople) throw Error("Enable 3DFVTT and reload the world first.");
  const scenes = await api.importConstantinople();
  ui.notifications.info("Imported " + scenes.map(s => s.name).join(", "));
} catch (error) {
  ui.notifications.error(error.message);
}
```

Look for Constantinople (君士坦丁堡) and Hagia Sophia (圣索菲亚大教堂) in the Scenes directory. Both start inactive and hidden from the navigation bar. Right-click a scene and choose **View Scene** to prepare it. **Activate** it when the players are ready. If the import stops, check the directory for scenes with the same IDs before running it again.

The main entrance and two side entrances use Foundry Regions to connect the scenes in both directions. Walk a token through a doorway and back. If the token cannot fit, check the walls and its footprint. If the token passes through without changing scenes, check the Regions at both ends and their target scenes.

## Optional modules

| Feature | Requirements |
| --- | --- |
| 3D view, map import, cameras, token appearance, ground movement, and vision | No additional modules. Movement requires the world setting and permission to control the token. |
| Spells and features from the character sheet | dnd5e 5.x Activities. Matching chat cards, templates, and workflow events trigger different stages of the effects. |
| Flight, hovering, and 3D collision | Levels 6.x and Wall Height 7.x. The character also needs the relevant ability. |
| *Misty Step* between elevations or floors | Levels 6.x obstruction checks. Configure floor surfaces and wall heights for the scene. |
| Automatic targeting within 3D spell areas | Levels 6.x and Wall Height (7.x recommended). Enable **三维法术范围显示与目标规则（实验性）** (experimental 3D spell areas and targeting). 3DFVTT defers targeting when Levels Volumetric Templates or Walled Templates is active. |
| 3D range in Midi QOL and clearing targets after an action | Enable Midi QOL and its version-specific dependencies. The adapter uses libWrapper when available. |
| Automated hit checks, saves, damage rolls, and HP changes | Built into the 3D action bar with dnd5e 5.x. Configure other sheet workflows separately. |
| Action bars and animated dice | Use BG3 HUD Core with its dnd5e extension, or Token Action HUD Core with its dnd5e extension and socketlib. Dice So Nice adds dice animations. |

Start by moving a token and casting a spell from the character sheet. Once both work, adjust automation to suit your table. If several modules can select targets within an area, decide which one should handle targeting.

## Troubleshooting

- **Only the background and wall lines appear.** Standard 2D scenes have no building meshes. For custom maps, compare the model URL, origin, padding, grid size, and walls against the scene package.
- **A token can be selected but cannot move.** Check the world setting, pause state, token ownership, movement lock, remaining movement, and whether the 2D canvas is ready.
- **A spell appears without selecting targets.** Check that the Activity creates a supported template, then review the module versions, world setting, and competing template modules above.
- **There is no sound.** Click the board once, then open **音效与分组** (Audio and groups) and select **试听音效** (Preview sound). Check the browser’s mute setting for the site and the volume of each group.
- **The city loads slowly.** The first visit loads models, terrain, and textures. Try Balanced or Power Saver and disable stars in the night sky. Clearing site data also clears cached assets.
- **The flight control is missing or the token cannot take off.** Select a single token you control, check that its character sheet has a positive flying speed, and verify that Levels and Wall Height are enabled.

Further reading in Chinese · [DM guide](dm.md) · [Player guide](player.md) · [City guide](city.md)
