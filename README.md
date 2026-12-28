# 3DFVTT

**English** · [简体中文](README.zh-CN.md)

3DFVTT is a 3D tabletop for Foundry Virtual Tabletop with D&D 5e combat integration. The DM and each player can choose a 2D or 3D view of the same scene, move tokens between floors, select targets, and attack or cast spells from their existing character sheets.

**2.1.1 includes automated combat and tactical NPC turns.** [Download the installable ZIP](https://github.com/Madokamaes/3D-FVTT/releases/download/v2.1.1/fvtt-browser-3d.zip) or use the [Foundry manifest](https://github.com/Madokamaes/3D-FVTT/releases/latest/download/module.json). [Combat and manual takeover](docs/combat.md#english)

**2.1.1** · Foundry VTT v13 · dnd5e 5.x · WebGL 2 · [MIT license for code](LICENSE) · [CC BY 4.0 for original map content](MAP-LICENSE.md)

[Download the latest release](https://github.com/Madokamaes/3D-FVTT/releases/latest) · [Installation and dependencies](docs/install.en.md) · [Video demos](docs/clips.en.md)

Guides in Chinese · [DM guide](docs/dm.md) · [Player guide](docs/player.md) · [Map and character creation](docs/authoring.md)

![Daylight filters through the dome of Hagia Sophia onto rings of lights above the nave](docs/images/rings.webp)

[Tactical AI example](examples/tactical-ai/README.md) · Run a four-unit encounter offline and see how cover, initiative and healing change target selection.

## Features

### Synchronized 2D and 3D views

Both views share Foundry’s scenes, tokens, walls, doors, and combat encounters. When the DM moves a guard on the 2D map, players who can see the guard see that movement in 3D. When a player opens a door in 3D, the door state and line of sight update on the 2D map.

- **Scene support.** Existing 2D scenes display their background, walls, and tokens. Scene packages with 3D models and navigation data add buildings, terrain, interiors, and multiple floors.
- **Independent cameras.** Each user can pan, orbit, zoom, focus on a token, or follow it as it moves. Buildings and tree canopies can fade automatically when they block the camera’s view of a character.
- **Vision and permissions.** Standard scenes use Foundry’s token visibility and exploration history to distinguish visible, explored, and unexplored areas. The DM can switch between a full view of the scene and a preview of the selected token’s line of sight. Foundry permissions determine which characters players can control and which tokens they can edit.

Each client renders the scene with Three.js. Users can choose High Quality, Balanced, or Power Saver independently. The client caches models and adjusts vegetation and crowd detail with distance. The server does not need a 3D engine.

### Terrain, floors, and flight

Click to move, drag a token to plan a route, or hold the movement keys to walk continuously. Before moving, you can preview the route, check the distance and destination, and add waypoints. On maps with marked walkable surfaces, tokens change elevation as they cross ramps, steps, and staircases. Destination checks account for the token’s entire footprint.

![View down the nave toward the hanging lights and far windows](docs/images/nave.webp)

In **Hagia Sophia**, the ground floor and upper gallery occupy the same scene, **45 feet** apart vertically. Two switchback staircases connect the floors on the east and west sides. Characters can stop on the landings. Users can hide floors that obscure the level below without changing token positions or elevations.

| Ground floor seen from the gallery | Dome seen from the nave |
| --- | --- |
| ![Looking down on the nave and rings of lights](docs/images/gallery.webp) | ![Overlapping golden rings beneath the dome](docs/images/dome.webp) |

Characters with a flying speed can take off, hover, climb, descend, turn, fly diagonally, and land. Flight paths account for obstacles in 3D. In combat, taking off, landing, and moving diagonally cost movement. Flight requires Levels 6.x and Wall Height 7.x.

| Walking | In flight |
| --- | --- |
| ![Alice walking with her staff, her skirt swinging with each step](docs/images/walk.webp) | ![Alice flying beneath the lights in the nave](docs/images/flight.webp) |

### Combat, measurement, and targeting

3DFVTT integrates with Foundry’s Combat Tracker and dnd5e Activities. Players can use attacks, spells, and class features from character sheets, BG3 HUD, or Token Action HUD. Foundry’s roll dialogs, chat cards, and turn controls remain available in the 3D view.

| Feature | Current behavior |
| --- | --- |
| Turns and movement | The turn bar shows the active combatant even when the DM inspects another token’s remaining movement. Planned routes are color-coded by movement cost. At the movement limit, the module can stop the token or display a warning. |
| Measurement and range | Measure a straight line or a path with multiple segments. Activities that use 3D range checks account for token footprints and differences in elevation. |
| Single and multiple targets | Mark a target or add more targets directly in 3D. With Midi QOL, target markers can clear automatically once an action resolves. |
| Teleportation | *Misty Step* checks distance, visibility, and space at the destination. *Dimension Door* supports unseen destinations and a companion. The DM confirms the arrival point and the companion’s consent. |

The 3D controls resolve supported attacks and spells, track actions and apply damage and resource costs. While the active GM has the board open, eligible NPCs act at the highest tactical rank by default.

### Spellcasting and areas of effect

Place an area template in 3D, choose its origin, rotate it, and adjust its height and tilt for supported spells. The 2D map retains Foundry’s native template. The 3D view shows which tokens, walls, doors, and floors intersect the area.

Supported shapes include spheres, cones, cylinders, lines, and cubes. To preserve ground coverage, the current sphere template combines **an upper hemisphere with a cylinder extending downward**. Cones start at ground level and open upward by default. With experimental 3D targeting enabled and the [required modules](docs/install.en.md) installed, automatic targeting also checks elevation differences and obstructions from walls, doors, and floors.

| Fireball · Center and area of effect | Cone of Cold · Direction and reach |
| --- | --- |
| ![Fireball erupting at the center of the template](docs/images/fireball.webp) | ![Ice shards spreading out in front of the caster](docs/images/ice.webp) |
| **Spirit Guardians · Orbiting the caster** | **Web · Persistent area** |
| ![Luminous spirits circling the caster](docs/images/guardians.webp) | ![Webbing covering the selected area](docs/images/web.webp) |

### Spell effects and audio

The [effects index](docs/effects.md) lists **397 spells and 56 class features**. Some spells have dedicated animations and effects. Similar abilities may share effects. The module matches Activity, chat card, and template updates so that casting, travel, impact, and ongoing effects play at the right time without triggering twice.

For *Magic Missile*, the tip of the staff lights up, three darts follow different arcs toward the target, and each triggers an impact effect on arrival.

![Alice raises her staff and sends three magic missiles toward a guard](docs/images/missiles.webp)

The release includes **639 audio files**. Spells, attacks, footsteps, and wind have separate volume controls. Wind sounds change with speed and direction during flight.

### Character models and animation

Characters can use their existing token image, a model from the built-in library, or a custom GLB. The DM can change a single token on the scene or set a model on an Actor’s prototype token for future placements.

The release includes an original character, **Alice · Rose Astrolabe**, and **77 distinct NPC models**. Alice has idle, walking, melee, ranged, casting, healing, and five flight animations. All NPCs can idle and walk. Eight also support melee attacks, and four support casting and healing.

| Guard | Cleric | Harbor merchant |
| --- | --- | --- |
| ![Guard in armor](docs/images/captain.webp) | ![Cleric wearing a mantle with gold trim](docs/images/deacon.webp) | ![Harbor merchant in a belted coat](docs/images/mariner.webp) |

## Constantinople

![Looking into Constantinople from the South Gate, with the Golden Horn on the left and the open sea on the right](docs/images/panorama.webp)

The full release includes two connected scenes, Constantinople and Hagia Sophia. The panorama looks into the city from the South Gate, with the Golden Horn on the left and the open sea on the right.

The city spans **400 × 672 squares** at 5 feet per square. It includes city walls, a harbor, shopping streets, an academy, and nine accessible interiors. Hagia Sophia occupies a separate scene. Foundry Regions at its main entrance and two side doors let tokens travel in both directions between the two scenes.

**Most buildings, neighborhoods, and interiors are still works in progress, as are the map’s dynamic effects.**

| Sailboats beneath the aqueduct | The road and mountains beyond the city gate |
| --- | --- |
| ![Sails and hillside buildings framed by an arch](docs/images/aqueduct.webp) | ![Cypresses, fields, and distant peaks seen from the gatehouse](docs/images/outlook.webp) |

### Distant scenery, time of day, and weather

The view extends across the water to neighborhoods on the opposite shore, ridges, and fields. Moving clouds cast shifting shadows. Weather affects how far users can see across the hills and buildings. Near the shore, the water shows shallows, waves, foam, and reflections of the sky. Boats rise and fall with the waves.

Partly cloudy skies, overcast skies, light rain, and thunderstorms are available by day, at dusk, and at night. Each client can choose its own weather and time of day or sync the lighting to gradual changes in Foundry’s scene darkness.

| Golden Horn in clear weather | Harbor during a thunderstorm |
| --- | --- |
| ![Sailboats, piers, and waterfront houses](docs/images/harbour.webp) | ![Rain obscuring the harbor and opposite shore](docs/images/rain-bay.webp) |
| **The bay at dusk** | **Market street at night** |
| ![Sunset over the bay](docs/images/dusk.webp) | ![Residents gathered near illuminated stalls](docs/images/night-market.webp) |

### Neighborhoods and residents

The city has **1,630 resident placements using 43 character designs**. Each client selects nearby residents based on camera position, distance, and room. Pedestrians walk along the streets, shopkeepers work behind counters and greet customers, and people in conversation take turns speaking and nodding.

![Residents chatting outside a silk shop as vendors work and pedestrians pass](docs/images/market.webp)

Ambient residents step aside when they overlap a token and do not take part in combat. For NPCs that need character sheets, hit points, or initiative, the DM places standard Foundry tokens.

## Environmental interactions and character expressions

### Walking and low-altitude flight

Grass bends away from a walking token’s footprint. Low flight briefly disturbs grass and tree canopies before the branches and leaves spring back. Skimming the water creates two diverging ripples. The wake curves as the character turns and fades as they climb.

![Alice skimming the water with two ripples spreading out behind her](docs/images/low-flight.webp)

| Grass outside the city gate | Wake on the harbor surface |
| --- | --- |
| ![Grass bending around a walking character’s skirt](docs/images/meadow.webp) | ![Two trails on the water after a low pass](docs/images/wake.webp) |

### Rain and drainage

The ground gets wetter as rain continues. Overhead cover determines how much water collects under eaves and on exposed streets. The city has **156 drainage outlets**. Runoff, raindrops, and passing characters disturb the puddles, which gradually recede after the rain stops.

| Rain at the city gate | Drain outlet at the base of a wall |
| --- | --- |
| ![Rain streaking past the gate and banners](docs/images/storm.webp) | ![Runoff splashing onto the paving stones](docs/images/spout.webp) |

### Wildlife and mechanisms

Pigeons peck at the ground near the South Gate. When a visible token approaches, they take off one after another and circle outside the gate. They return in small groups once the character leaves.

![Pigeons taking flight above the road outside the gate](docs/images/gate-doves.webp)

Two characters can work together to activate the bronze sun and moon discs at the academy. Clock hands, sluice gates, and waterwheels also respond to where characters stand. The [city guide in Chinese](docs/city.md) lists locations, activation conditions, and interior entrances.

### Facial expressions

Alice has 12 expression presets. Users with the appropriate permissions can preview expressions locally and save one to the current token. When Alice casts a spell or heals, her expression changes to *Focused* and the crystal on her staff lights up. Her previous expression returns when the animation ends.

| Smile | Surprise | Joy |
| --- | --- | --- |
| ![Alice smiling](docs/images/smile.webp) | ![Alice looking surprised](docs/images/surprise.webp) | ![Alice looking delighted](docs/images/joy.webp) |

## Installation and play

**The basic 3D tabletop requires no other Foundry modules.** Flight, teleportation between floors, and automatic 3D area targeting have separate [dependencies](docs/install.en.md).

1. [Install the module](docs/install.en.md) from Foundry Setup, enter the world, and enable **3DFVTT · 三维棋盘**.
2. As DM, enable **Allow 3D movement** (允许三维移动) in the module settings and give players control of their tokens. To use the included scenes, run the [import macro](docs/install.en.md#import-the-included-scenes) once.
3. Open a scene and click the cube icon under Token Controls on the left. The [player guide in Chinese](docs/player.md) covers the camera, movement, combat, and spellcasting.

## Creating maps and characters

[Community map guide](docs/community-maps.md) · [License and credit line](MAP-LICENSE.md)

Extract an editable model of Constantinople, redesign a district, generate plants or build a standalone Foundry scene for another ruleset. The map tools work offline and let you set the grid distance and units. The included D&D 5e features still require dnd5e. See the guide for a complete example and the limits of standalone scenes.

The authoring tools generate 3D building shapes and Foundry wall and door data from a single layout. The [South Gate example](examples/constantinople/ready/) covers **40 × 44 squares** of Constantinople and includes 218 wall segments, four of them doors.

![The South Gate of Constantinople and the adjoining city walls](docs/images/gate.webp)

The [authoring guide in Chinese](docs/authoring.md) uses the South Gate to demonstrate modeling in Blender, aligning an orthographic background, setting up walls and doors, and importing the scene. It also covers character rigs, animations, GLB export, assigning models to tokens, and using AI to select NPCs from the library and adjust their model recipes.

## Roadmap

Upcoming work focuses on combat in 3D.

1. **Attacks and roll details.** Bring targeting, range and cover checks, hit chances, rolls, damage, and resource tracking together. Add optional high-ground rules and let the DM intervene in rulings.
2. **Movement, attacks, and reactions.** Find valid attack positions based on equipment, reach, and remaining movement. Warn players about threats along a route and reassess the action after reactions such as opportunity attacks or *Shield*.
3. **3D spellcasting and ongoing effects.** Add full spheres and cones that can point in any direction. Improve area previews, friendly fire warnings, saving throws, counterspells, concentration, and triggers for persistent areas. Gradually reduce reliance on Midi QOL for automation.
4. **Vertical tactics and NPC decisions.** Support shoving, jumping, knockback, and falling. Let NPCs choose actions based on what they can perceive and the positions they know about. The DM can approve, pause, or take control.
5. **Large encounters.** Expand class features, teamwork, morale, and tactical objectives. Add hit feedback, an optional combat camera, and a faster animation mode.

## Development and licensing

[Contributing and building from source (Chinese)](CONTRIBUTING.md) · [Report an issue](https://github.com/Madokamaes/3D-FVTT/issues) · [Third-party credits (Chinese)](THIRD_PARTY.md)

Original code is available under the [MIT License](LICENSE). See the accompanying credits and license files for the sources and terms of models, textures, and audio.

The 0.86.0 screenshots and [five short clips](docs/clips.en.md) were captured offscreen with the project’s Three.js renderer and release assets, using the High Quality preset on an RTX 4070 Laptop GPU.
