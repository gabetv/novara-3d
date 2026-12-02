# NOVARA 3D

Jeu de stratégie spatiale en temps réel, en 3D, dans le navigateur (three.js, modules ES, sans build).
Un système solaire, trois empires rivaux : construisez sur vos planètes, produisez une flotte, commandez-la en temps réel
et capturez l'orbite ennemie. Mode histoire « Cycles d'ÆON » (9 fins), escarmouche, français et anglais.

*Real-time 3D space strategy in the browser (three.js, ES modules, no build step). One solar system, three rival
empires. Story mode "Cycles of ÆON" (9 endings), skirmish, French and English.*

## Jouer / Play

**En ligne / Online : https://gabetv.github.io/novara-3d/** (ordinateur ou téléphone / desktop or phone) — installable comme une appli (menu : « Installer l’appli », ou sur iPhone : Partager → Sur l’écran d’accueil)

En local :

Les modules ES ne marchent pas en `file://` : il faut un petit serveur local (Node.js).

```
node tools/serve.js 8650
```

Puis ouvrir http://localhost:8650 — ou double-cliquer `Jouer.bat` sous Windows.

- Benchmark FPS : http://localhost:8650/?bench=1
- Showroom des vaisseaux : http://localhost:8650/tools/ships.html?shot=hero&f=0 (f = faction 0 à 3)

## Commandes / Controls

Clic : sélectionner · clic droit : ordre · WASD : caméra · molette : zoom · Q / E : rotation ·
P : pause · + / − : vitesse · F1 : aide · F2–F6 : pouvoirs · F : piloter un vaisseau

## Tests

```
node tests/economy.test.mjs
node tests/units.test.mjs
node tests/combat.test.mjs
node tests/ai.test.mjs
node tests/abilities.test.mjs
node tests/events.test.mjs
node tests/story.test.mjs
node tests/battle.test.mjs
node tests/explore.test.mjs
node tests/happenings.test.mjs
node tests/fog.test.mjs
node tests/swarm.test.mjs
node tests/surface.test.mjs
node tests/expeditions.test.mjs
node tests/diplomacy.test.mjs
node tests/architects.test.mjs
node tests/audio-smoke.mjs
```

## Structure

- `src/sim/` — simulation pure JS (pas de three.js), pas fixe 1/30 s
- `src/render/` — rendu three.js (scène, planètes, vaisseaux, effets)
- `src/ui/` — interface (HUD, contrôles, pilotage)
- `src/story/` — mode histoire
- `src/config.js` — chaque fonctionnalité est un interrupteur
- `STATUS.md`, `DECISIONS.md` — état du projet et décisions

Contenu original (designs, histoire, textes).
