// NOVARA 3D — HUD (agent 10; engagement pass agent 6 = ENGAGE.md §6 + HUD part of §8). Plain DOM + one 2D canvas,
// no three.js. All player-facing text goes through t() (FR/EN, see I18N.md); static text uses data-i18n attributes
// refreshed by applyStatic() on the 'lang' bus event. Sim modules are called defensively (feature-detected, try/catch).
import { orderBuild, orderShip, cancelQueue, slotActions, availableShips, shipyardLevel, planetIncome } from '../sim/economy.js';
import { issueOrder } from '../sim/units.js';
import { shipPower } from '../sim/combat.js';
import { bus, fmt } from '../core/util.js';
import { t, getLang, setLang, addStrings, LANGS } from '../core/i18n.js';
import { BUILDINGS, SHIPS, SHIP_IDS, BUILD_IDS, PLANET_TYPES, NEUTRAL, SWARM } from '../data.js';
import { FEATURES, MAP, ECON, dominationNeed } from '../config.js';
import * as controlsMod from './controls.js';
import { POWERS, SHIP_ABILITIES, usePower, useShipAbility, powerState, abilityState } from '../sim/abilities.js';
import { resolveChoice } from '../sim/events.js';
import { loadProfile, endingsCatalog, resolveStoryChoice } from '../story/story.js';
import { createTutorial } from './tutorial.js';
import { createSimple } from './simple.js';
import { createResearch } from './research.js';
import { createSurfaceUI } from './surfaceui.js';
import { createDiplomacy } from './diplomacy.js';
import { createDockUI } from './dockui.js';
import { fogOn, chartedShare, FOG_N } from '../sim/fog.js';
import { TRAITS, traitName, traitDesc } from '../sim/traits.js';

/* ---------- strings (FR is the reference; EN must keep the same placeholders) ---------- */
const FR_STRINGS = {
  'hud.brandSub': '3D · Conquête',
  'hud.res.metal': 'Métal',
  'hud.res.crystal': 'Cristal',
  'hud.res.deut': 'Deutérium',
  'hud.planets': 'Planètes',
  'hud.pause': 'Pause (P)',
  'hud.speed1': 'Vitesse ×1 (-)',
  'hud.speed2': 'Vitesse ×2 (+)',
  'hud.speed4': 'Vitesse ×4 (+)',
  'hud.sound': 'Son : couper / rétablir',
  'hud.volume': 'Volume',
  'hud.helpBtn': 'Aide (F1)',
  'hud.fullscreen': 'Plein écran',
  'hud.menuBtn': 'Menu principal',
  'hud.menu': 'Menu',
  'hud.objective': 'Objectif',
  'hud.objpin.enemy': 'Ennemis',
  'hud.objpin.go': 'Objectif — cliquer pour y aller',
  'hud.orbSlots': 'Planètes',
  'hud.mapTitle': 'Carte tactique',
  'hud.mapClick': 'Cliquer pour centrer la caméra',
  'hud.fightTitle': 'Puissance de flotte',
  'hud.vs': 'VS',
  'hud.cmd': 'Commandement',
  'hud.aeonOrder': 'Ordre d’ÆON',
  'hud.aeonDecision': 'ÆON · Décision',
  'hud.event': 'Événement',
  'hud.menuSub': '3D · Conquête du système',
  'hud.menuLead': "Un système solaire, trois empires rivaux. Bâtissez sur vos planètes, produisez une flotte, ordonnez-la en temps réel et capturez l'orbite ennemie.",
  'hud.difficulty': 'Difficulté',
  'hud.diff.facile': 'Facile',
  'hud.diff.normal': 'Normal',
  'hud.diff.difficile': 'Difficile',
  'hud.diffDesc.facile': 'Ennemis lents et peu riches. Idéal pour apprendre les bases.',
  'hud.diffDesc.normal': 'Équilibre standard entre expansion et agression.',
  'hud.diffDesc.difficile': 'IA rapide, riche et offensive. Pour les tacticiens.',
  'hud.story': 'Mode histoire',
  'hud.cycle': 'Cycle {n}',
  'hud.skirmish': 'Escarmouche', 'hud.objpin.breach': 'La Brèche', 'hud.campaign': 'Campagne', 'hud.campaignSub': 'Une guerre scénarisée en chapitres',
  'hud.skirmishTitle': "Partie sans récit d'ÆON",
  'hud.endingsBtn': 'Fins découvertes',
  'hud.language': 'Langue',
  'hud.voice': "Voix d'ÆON (synthèse vocale)",
  'hud.keys1': '<kbd>Clic</kbd> sélectionner · <kbd>Clic droit</kbd> ordonner',
  'hud.keys2': '<kbd>WASD</kbd> caméra · <kbd>Molette</kbd> zoom · <kbd>Q</kbd> <kbd>E</kbd> rotation',
  'hud.keys3': '<kbd>P</kbd> pause · <kbd>+</kbd> <kbd>-</kbd> vitesse · <kbd>F1</kbd> aide',
  'hud.endingsCount': 'Fins découvertes · {seen}/{total}',
  'hud.close': 'Fermer',
  'hud.noEnding': 'Aucune fin répertoriée.',
  'hud.helpTitle': 'Aide · commandes',
  'hud.nextCycle': 'Cycle suivant',
  'hud.replay': 'Rejouer',
  'hud.mainMenu': 'Menu principal',
  'hud.victory': 'Victoire',
  'hud.defeat': 'Défaite',
  'hud.victoryBanner': 'VICTOIRE',
  'hud.defeatBanner': 'DÉFAITE',
  'hud.victorySub': 'Les empires rivaux sont anéantis. Le système vous appartient.',
  'hud.victoryDom': 'Vous contrôlez les deux tiers du système. Les empires rivaux capitulent.',
  'hud.defeatDom': 'Un empire rival contrôle les deux tiers du système. Vous devez vous retirer.',
  'hud.planetsGoal': 'Planètes pour gagner : {n} sur {need}',
  'hud.defeatSub': "Vous n'avez plus aucune planète. La flotte se disperse.",
  'hud.victoryBannerSub': 'Le système vous appartient',
  'hud.defeatBannerSub': 'Plus aucune planète',
  'hud.st.duration': 'Durée',
  'hud.st.built': 'Vaisseaux construits',
  'hud.st.lost': 'Vaisseaux perdus',
  'hud.st.kills': 'Ennemis détruits',
  'hud.st.captured': 'Planètes capturées',
  'hud.st.planetsLost': 'Planètes perdues',
  'hud.confirmQuit': 'Quitter la partie en cours et revenir au menu principal ?', 'hud.tapAgain': 'touchez encore pour confirmer',
  'hud.cine.sector': 'NOVARA — SECTEUR {n}',
  'hud.cine.cycle': 'Cycle en cours · ÆON vous observe',
  'hud.cine.conquer': 'Conquérez le système',
  'hud.cine.enemy': 'FLOTTE ENNEMIE EN APPROCHE',
  'hud.ban.captured': 'PLANÈTE CAPTURÉE — {name}',
  'hud.ban.lost': 'PLANÈTE PERDUE — {name}',
  'hud.ban.annihilated': '{name} ANÉANTI(E)',
  'hud.ban.objDone': 'OBJECTIF ACCOMPLI',
  'hud.ban.objFailed': 'OBJECTIF ÉCHOUÉ',
  'hud.toast.captured': 'Planète capturée : {name}',
  'hud.toast.lost': 'Planète perdue : {name}',
  'hud.toast.newObj': 'Nouvel objectif : {text}',
  'hud.toast.upgrade': '{name} : amélioration lancée',
  'hud.toast.build': '{name} : construction lancée',
  'hud.toast.strike': 'Frappe orbitale disponible (F2)',
  'hud.toast.promoted': '{ship} promu {rank}',
  'hud.toast.activated': '{name} activé',
  'hud.toast.pilotTip': 'Appuyez sur F pour piloter, R pour la capacité',
  'hud.err.build': 'Construction impossible',
  'hud.err.prod': 'Production impossible',
  'hud.err.cancel': 'Annulation impossible',
  'hud.err.action': 'Action impossible',
  'hud.err.target': 'Ciblage indisponible',
  'hud.err.unavailable': 'Indisponible',
  'hud.err.pilotUnavail': 'Pilotage indisponible',
  'hud.err.pilot': 'Pilotage impossible',
  'hud.err.choice': 'Choix impossible',
  'hud.warn.selectShips': 'Sélectionnez des vaisseaux',
  'hud.warn.selectAbility': 'Sélectionnez des vaisseaux pour activer leur capacité',
  'hud.warn.noAbility': 'Aucune capacité pour cette sélection',
  'hud.warn.selectPilot': 'Sélectionnez un vaisseau à piloter',
  'hud.warn.noEnergy': 'Énergie de commandement insuffisante ({cost} requis)',
  'hud.warn.cooldown': '{name} : recharge {s} s',
  'hud.decisionTaken': 'Décision prise.',
  'hud.defaultChoice': 'Par défaut : {label} · ',
  'hud.alert.attacked': '{name} est attaquée !',
  'hud.alert.more': '+{n} autre',
  'hud.alert.moreS': '+{n} autres',
  'hud.alert.go': 'Y aller',
  'hud.kill.you': 'Vous',
  'hud.kill.pilot': 'PILOTE',
  'hud.kill.ship': 'vaisseau',
  'hud.kill.shipDefault': 'Vaisseau',
  'hud.kill.strike': 'Frappe',
  'hud.kill.defense': 'Défenses',
  'hud.kill.yours': 'votre {ship}',
  'hud.rank.0': 'Recrue',
  'hud.rank.1': 'Aguerri',
  'hud.rank.2': 'Vétéran',
  'hud.rank.3': 'Élite',
  'hud.rankTitle': 'Rang : {name}',
  'hud.free': 'Gratuit',
  'hud.lvl': 'Niv. {n}',
  'hud.slot.free': 'Emplacement libre',
  'hud.slot.freeTitle': 'Emplacement {n} · libre',
  'hud.noBuild': 'Aucune construction possible ici.',
  'hud.upgrade': 'Améliorer',
  'hud.build': 'Construire',
  'hud.tips.title': 'Conseils de commandement',
  'hud.tips.toggle': 'Replier / déplier',
  'hud.pl.showAll': 'Tout afficher ({n})',
  'hud.pl.mineOnly': 'Mes planètes seulement',
  'hud.pl.fold': 'Replier / déplier la liste',
  'hud.ob.title': 'Premiers pas',
  'hud.ob.hide': 'Masquer ces conseils',
  'hud.ob.s1': 'Sélectionnez votre planète (dans la liste ou dans la vue)',
  'hud.ob.s2': 'Construisez ou produisez quelque chose (clic sur un emplacement)',
  'hud.ob.s3': 'Sélectionnez votre flotte (glisser, ou bouton en bas à gauche)',
  'hud.ob.s4': 'Envoyez-la vers une planète (clic droit)',
  'hud.ob.s3m': 'Sélectionnez votre flotte (bouton vaisseau, en bas)',
  'hud.ob.s4m': 'Touchez une planète à capturer (appui long : déplacer)',
  'hud.tkeys1': '<kbd>Toucher</kbd> sélectionner · <kbd>Appui long</kbd> déplacer la flotte',
  'hud.tkeys2': '<kbd>Glisser</kbd> caméra · <kbd>Pincer</kbd> zoom · <kbd>2 doigts</kbd> rotation',
  'hud.rotate': 'Astuce : tournez l’écran à l’horizontale pour mieux jouer',
  'hud.rotTitle': 'Tournez votre téléphone',
  'hud.researchBtn': 'Recherche',
  'hud.pilotBtnShort': 'Piloter',
  'hud.install': 'Installer l’appli',
  'hud.installIos': 'Pour jouer en plein écran : bouton Partager, puis « Sur l’écran d’accueil »',
  'hud.installed': 'NOVARA est installé : lancez-le depuis votre écran d’accueil',
  'hud.fps': 'Afficher les images par seconde (FPS)',
  'hud.fold': 'Replier / déplier',
  'hud.ev.later': 'Réduire (décider plus tard)',
  'hud.subSkip': 'Toucher pour passer',
  'hud.rotBody': 'NOVARA se joue à l’horizontale. La partie est en pause.',
  'hud.ob.done': 'Bien joué ! Toute l’aide : F1',
  'hud.tips.1': 'Cliquez une planète pour la sélectionner et la voir de près.',
  'hud.tips.2': 'Sélectionnez des vaisseaux (clic ou glisser), puis clic droit pour les ordonner.',
  'hud.tips.3': 'Clic droit sur une planète ennemie : attaque, puis capture.',
  'hud.tips.4': 'Un chantier orbital permet de produire des vaisseaux plus puissants.',
  'hud.tips.5': 'Espace : centrer la caméra sur la sélection.',
  'hud.revenue': 'Revenu',
  'hud.dome': 'Dôme',
  'hud.turrets': 'Tourelles',
  'hud.none': 'Aucun',
  'hud.noneF': 'Aucune',
  'hud.capture': 'Capture par {owner} · {p} %',
  'hud.turStats': '{dps} dps · portée {range}',
  'hud.homeWorld': ' · Monde natal',
  'hud.sec.slots': 'Emplacements',
  'hud.sec.prod': 'Production',
  'hud.shipyardLvl': 'Chantier niv. {n}',
  'hud.shiftHint': 'Shift + clic : lot de 5 vaisseaux',
  'hud.needShipyard': 'Construisez un chantier orbital pour produire des vaisseaux.',
  'hud.queue': "File d'attente",
  'hud.queueEmpty': 'File vide',
  'hud.cancelQueue': 'Annuler (remboursé)',
  'hud.attackHint': 'Clic droit avec des vaisseaux sélectionnés pour attaquer et capturer.',
  'hud.fleet.title': 'Commandement de flotte',
  'hud.fleet.none': 'Aucun vaisseau sélectionné',
  'hud.fleet.selectAll': 'Sélectionner toute la flotte',
  'hud.fleet.count1': '{n} vaisseau',
  'hud.fleet.countN': '{n} vaisseaux',
  'hud.fleet.power': 'Puissance',
  'hud.ability': 'Capacité',
  'hud.abilityTitle': 'Capacité de classe (R)',
  'hud.pilotTitle': 'Piloter le vaisseau le plus puissant (F)',
  'hud.pilotBtn': 'Piloter (F)',
  'hud.stop': 'Stop',
  'hud.all': 'Tout',
  'hud.deselect': 'Désélectionner',
  'hud.ab.ready': '{a}/{b} prêts',
  'hud.pw.cost': 'Coût {cost} énergie · Recharge {s} s · {scope}',
  'hud.pw.short.orbitalStrike': 'Frappe',
  'hud.pw.short.emergencyShield': 'Bouclier',
  'hud.pw.short.stasisField': 'Stase',
  'hud.pw.short.reinforcements': 'Renforts',
  'hud.pw.short.sabotage': 'Sabotage',
  'hud.pw.short.warpJump': 'Saut',
  'hud.pw.short.repairDrones': 'Réparer',
  'hud.pw.short.overcharge': 'Surcharge',
  'hud.scope.sel': 'Vaisseaux sélectionnés',
  'hud.scope.ground': 'Zone visée au sol',
  'hud.hk.1': 'Clic gauche', 'hud.hd.1': 'Sélectionner une planète ou des vaisseaux',
  'hud.hk.2': 'Glisser', 'hud.hd.2': 'Sélection par rectangle (Maj : ajouter à la sélection)',
  'hud.hk.3': 'Double-clic', 'hud.hd.3': "Vaisseau : tous ceux du même type à l'écran · Planète : zoom",
  'hud.hk.4': 'Clic droit', 'hud.hd.4': 'Ordonner : déplacer, attaquer un vaisseau, attaquer ou capturer une planète',
  'hud.hk.5': 'Clic droit', 'hud.hd.5': 'Planète sélectionnée sans vaisseau : point de ralliement',
  'hud.hk.6': 'WASD / flèches', 'hud.hd.6': "Déplacer la caméra (le bord de l'écran aussi)",
  'hud.hk.7': 'Q / E', 'hud.hd.7': 'Tourner la caméra (ou bouton du milieu enfoncé)',
  'hud.hk.8': 'Molette', 'hud.hd.8': 'Zoom vers le curseur',
  'hud.hk.9': 'Espace', 'hud.hd.9': 'Centrer sur la sélection',
  'hud.hk.10': 'H', 'hud.hd.10': 'Aller à la planète natale',
  'hud.hk.11': 'Ctrl + 1…9 / 1…9', 'hud.hd.11': 'Mémoriser / rappeler un groupe',
  'hud.hk.12': 'S', 'hud.hd.12': 'Stop',
  'hud.hk.13': 'Échap', 'hud.hd.13': 'Vider la sélection',
  'hud.hk.14': 'P', 'hud.hd.14': 'Pause',
  'hud.hk.15': '+ / -', 'hud.hd.15': 'Vitesse du temps',
  'hud.hk.16': 'F1 ou ?', 'hud.hd.16': 'Cette aide',
  'hud.hk.17': 'F2 à F6', 'hud.hd.17': 'Pouvoirs : Frappe, Stase (fige), Renforts (escadrille), Réparer, Sabotage (coupe les défenses)',
  'hud.hk.18': 'R', 'hud.hd.18': 'Capacité de classe de la sélection',
  'hud.hk.19': 'F', 'hud.hd.19': 'Piloter le vaisseau le plus puissant de la sélection',
  'hud.hk.20': 'F3', 'hud.hd.20': 'Indicateurs de performance',
};

const EN_STRINGS = {
  'hud.brandSub': '3D · Conquest',
  'hud.res.metal': 'Metal',
  'hud.res.crystal': 'Crystal',
  'hud.res.deut': 'Deuterium',
  'hud.planets': 'Planets',
  'hud.pause': 'Pause (P)',
  'hud.speed1': 'Speed ×1 (-)',
  'hud.speed2': 'Speed ×2 (+)',
  'hud.speed4': 'Speed ×4 (+)',
  'hud.sound': 'Sound: mute / unmute',
  'hud.volume': 'Volume',
  'hud.helpBtn': 'Help (F1)',
  'hud.fullscreen': 'Fullscreen',
  'hud.menuBtn': 'Main menu',
  'hud.menu': 'Menu',
  'hud.objective': 'Objective',
  'hud.objpin.enemy': 'Enemies',
  'hud.objpin.go': 'Objective — click to go there',
  'hud.orbSlots': 'Planets',
  'hud.mapTitle': 'Tactical map',
  'hud.mapClick': 'Click to center the camera',
  'hud.fightTitle': 'Fleet power',
  'hud.vs': 'VS',
  'hud.cmd': 'Command',
  'hud.aeonOrder': 'ÆON’s order',
  'hud.aeonDecision': 'ÆON · Decision',
  'hud.event': 'Event',
  'hud.menuSub': '3D · Conquest of the system',
  'hud.menuLead': "One solar system, three rival empires. Build on your planets, produce a fleet, command it in real time and capture the enemy orbit.",
  'hud.difficulty': 'Difficulty',
  'hud.diff.facile': 'Easy',
  'hud.diff.normal': 'Normal',
  'hud.diff.difficile': 'Hard',
  'hud.diffDesc.facile': 'Slow, poor enemies. Ideal for learning the basics.',
  'hud.diffDesc.normal': 'Standard balance between expansion and aggression.',
  'hud.diffDesc.difficile': 'Fast, wealthy and aggressive AI. For tacticians.',
  'hud.story': 'Story mode',
  'hud.cycle': 'Cycle {n}',
  'hud.skirmish': 'Skirmish', 'hud.objpin.breach': 'The Breach', 'hud.campaign': 'Campaign', 'hud.campaignSub': 'A scripted war in chapters',
  'hud.skirmishTitle': "Game without ÆON's story",
  'hud.endingsBtn': 'Endings found',
  'hud.language': 'Language',
  'hud.voice': "ÆON's voice (speech synthesis)",
  'hud.keys1': '<kbd>Click</kbd> select · <kbd>Right-click</kbd> order',
  'hud.keys2': '<kbd>WASD</kbd> camera · <kbd>Wheel</kbd> zoom · <kbd>Q</kbd> <kbd>E</kbd> rotate',
  'hud.keys3': '<kbd>P</kbd> pause · <kbd>+</kbd> <kbd>-</kbd> speed · <kbd>F1</kbd> help',
  'hud.endingsCount': 'Endings found · {seen}/{total}',
  'hud.close': 'Close',
  'hud.noEnding': 'No ending listed.',
  'hud.helpTitle': 'Help · controls',
  'hud.nextCycle': 'Next cycle',
  'hud.replay': 'Replay',
  'hud.mainMenu': 'Main menu',
  'hud.victory': 'Victory',
  'hud.defeat': 'Defeat',
  'hud.victoryBanner': 'VICTORY',
  'hud.defeatBanner': 'DEFEAT',
  'hud.victorySub': 'The rival empires are annihilated. The system is yours.',
  'hud.victoryDom': 'You control two thirds of the system. The rival empires surrender.',
  'hud.defeatDom': 'A rival empire controls two thirds of the system. You must withdraw.',
  'hud.planetsGoal': 'Planets to win: {n} of {need}',
  'hud.defeatSub': 'You have no planets left. The fleet scatters.',
  'hud.victoryBannerSub': 'The system is yours',
  'hud.defeatBannerSub': 'No planets left',
  'hud.st.duration': 'Duration',
  'hud.st.built': 'Ships built',
  'hud.st.lost': 'Ships lost',
  'hud.st.kills': 'Enemies destroyed',
  'hud.st.captured': 'Planets captured',
  'hud.st.planetsLost': 'Planets lost',
  'hud.confirmQuit': 'Quit the current game and return to the main menu?', 'hud.tapAgain': 'tap again to confirm',
  'hud.cine.sector': 'NOVARA — SECTOR {n}',
  'hud.cine.cycle': 'Cycle in progress · ÆON is watching you',
  'hud.cine.conquer': 'Conquer the system',
  'hud.cine.enemy': 'ENEMY FLEET APPROACHING',
  'hud.ban.captured': 'PLANET CAPTURED — {name}',
  'hud.ban.lost': 'PLANET LOST — {name}',
  'hud.ban.annihilated': '{name} ANNIHILATED',
  'hud.ban.objDone': 'OBJECTIVE COMPLETE',
  'hud.ban.objFailed': 'OBJECTIVE FAILED',
  'hud.toast.captured': 'Planet captured: {name}',
  'hud.toast.lost': 'Planet lost: {name}',
  'hud.toast.newObj': 'New objective: {text}',
  'hud.toast.upgrade': '{name}: upgrade started',
  'hud.toast.build': '{name}: construction started',
  'hud.toast.strike': 'Orbital strike available (F2)',
  'hud.toast.promoted': '{ship} promoted to {rank}',
  'hud.toast.activated': '{name} activated',
  'hud.toast.pilotTip': 'Press F to pilot, R for the ability',
  'hud.err.build': 'Cannot build here',
  'hud.err.prod': 'Cannot produce',
  'hud.err.cancel': 'Cannot cancel',
  'hud.err.action': 'Action failed',
  'hud.err.target': 'Targeting unavailable',
  'hud.err.unavailable': 'Unavailable',
  'hud.err.pilotUnavail': 'Piloting unavailable',
  'hud.err.pilot': 'Cannot pilot',
  'hud.err.choice': 'Cannot choose',
  'hud.warn.selectShips': 'Select ships',
  'hud.warn.selectAbility': 'Select ships to activate their ability',
  'hud.warn.noAbility': 'No ability for this selection',
  'hud.warn.selectPilot': 'Select a ship to pilot',
  'hud.warn.noEnergy': 'Not enough command energy ({cost} required)',
  'hud.warn.cooldown': '{name}: cooldown {s} s',
  'hud.decisionTaken': 'Decision made.',
  'hud.defaultChoice': 'Default: {label} · ',
  'hud.alert.attacked': '{name} is under attack!',
  'hud.alert.more': '+{n} more',
  'hud.alert.moreS': '+{n} more',
  'hud.alert.go': 'Go there',
  'hud.kill.you': 'You',
  'hud.kill.pilot': 'PILOT',
  'hud.kill.ship': 'ship',
  'hud.kill.shipDefault': 'Ship',
  'hud.kill.strike': 'Strike',
  'hud.kill.defense': 'Defenses',
  'hud.kill.yours': 'your {ship}',
  'hud.rank.0': 'Recruit',
  'hud.rank.1': 'Seasoned',
  'hud.rank.2': 'Veteran',
  'hud.rank.3': 'Elite',
  'hud.rankTitle': 'Rank: {name}',
  'hud.free': 'Free',
  'hud.lvl': 'Lv. {n}',
  'hud.slot.free': 'Free slot',
  'hud.slot.freeTitle': 'Slot {n} · free',
  'hud.noBuild': 'No construction possible here.',
  'hud.upgrade': 'Upgrade',
  'hud.build': 'Build',
  'hud.tips.title': 'Command tips',
  'hud.tips.toggle': 'Collapse / expand',
  'hud.pl.showAll': 'Show all ({n})',
  'hud.pl.mineOnly': 'My planets only',
  'hud.pl.fold': 'Collapse / expand the list',
  'hud.ob.title': 'First steps',
  'hud.ob.hide': 'Hide these tips',
  'hud.ob.s1': 'Select your planet (in the list or in the view)',
  'hud.ob.s2': 'Build or produce something (click a slot)',
  'hud.ob.s3': 'Select your fleet (drag, or the bottom-left button)',
  'hud.ob.s4': 'Send it to a planet (right-click)',
  'hud.ob.s3m': 'Select your fleet (ship button, bottom)',
  'hud.ob.s4m': 'Tap a planet to capture (long press: move)',
  'hud.tkeys1': '<kbd>Tap</kbd> select · <kbd>Long press</kbd> move the fleet',
  'hud.tkeys2': '<kbd>Drag</kbd> camera · <kbd>Pinch</kbd> zoom · <kbd>2 fingers</kbd> rotate',
  'hud.rotate': 'Tip: turn your screen sideways to play better',
  'hud.rotTitle': 'Turn your phone',
  'hud.pilotBtnShort': 'Pilot',
  'hud.install': 'Install the app',
  'hud.installIos': 'To play full screen: Share button, then “Add to Home Screen”',
  'hud.installed': 'NOVARA is installed: launch it from your home screen',
  'hud.fps': 'Show frames per second (FPS)',
  'hud.fold': 'Fold / unfold',
  'hud.ev.later': 'Minimise (decide later)',
  'hud.subSkip': 'Tap to skip',
  'hud.rotBody': 'NOVARA is played sideways. The game is paused.',
  'hud.ob.done': 'Well done! Full help: F1',
  'hud.tips.1': 'Click a planet to select it and see it up close.',
  'hud.tips.2': 'Select ships (click or drag), then right-click to order them.',
  'hud.tips.3': 'Right-click an enemy planet: attack, then capture.',
  'hud.tips.4': 'An orbital shipyard lets you produce stronger ships.',
  'hud.tips.5': 'Space: center the camera on the selection.',
  'hud.revenue': 'Income',
  'hud.dome': 'Dome',
  'hud.turrets': 'Turrets',
  'hud.none': 'None',
  'hud.noneF': 'None',
  'hud.capture': 'Capture by {owner} · {p} %',
  'hud.turStats': '{dps} dps · range {range}',
  'hud.homeWorld': ' · Home world',
  'hud.sec.slots': 'Slots',
  'hud.sec.prod': 'Production',
  'hud.shipyardLvl': 'Shipyard lv. {n}',
  'hud.shiftHint': 'Shift + click: batch of 5 ships',
  'hud.needShipyard': 'Build an orbital shipyard to produce ships.',
  'hud.queue': 'Build queue',
  'hud.queueEmpty': 'Queue empty',
  'hud.cancelQueue': 'Cancel (refunded)',
  'hud.attackHint': 'Right-click with ships selected to attack and capture.',
  'hud.fleet.title': 'Fleet command',
  'hud.fleet.none': 'No ship selected',
  'hud.fleet.selectAll': 'Select the whole fleet',
  'hud.fleet.count1': '{n} ship',
  'hud.fleet.countN': '{n} ships',
  'hud.fleet.power': 'Power',
  'hud.ability': 'Ability',
  'hud.abilityTitle': 'Class ability (R)',
  'hud.pilotTitle': 'Pilot the most powerful ship (F)',
  'hud.pilotBtn': 'Pilot (F)',
  'hud.stop': 'Stop',
  'hud.all': 'All',
  'hud.deselect': 'Deselect',
  'hud.ab.ready': '{a}/{b} ready',
  'hud.pw.cost': 'Cost {cost} energy · Cooldown {s} s · {scope}',
  'hud.pw.short.orbitalStrike': 'Strike',
  'hud.pw.short.emergencyShield': 'Shield',
  'hud.pw.short.stasisField': 'Stasis',
  'hud.pw.short.reinforcements': 'Reinforce',
  'hud.pw.short.sabotage': 'Sabotage',
  'hud.pw.short.warpJump': 'Warp',
  'hud.pw.short.repairDrones': 'Repair',
  'hud.pw.short.overcharge': 'Boost',
  'hud.scope.sel': 'Selected ships',
  'hud.scope.ground': 'Ground target area',
  'hud.hk.1': 'Left click', 'hud.hd.1': 'Select a planet or ships',
  'hud.hk.2': 'Drag', 'hud.hd.2': 'Box selection (Shift: add to selection)',
  'hud.hk.3': 'Double-click', 'hud.hd.3': 'Ship: all of the same type on screen · Planet: zoom',
  'hud.hk.4': 'Right click', 'hud.hd.4': 'Order: move, attack a ship, attack or capture a planet',
  'hud.hk.5': 'Right click', 'hud.hd.5': 'Planet selected without ships: rally point',
  'hud.hk.6': 'WASD / arrows', 'hud.hd.6': 'Move the camera (screen edges too)',
  'hud.hk.7': 'Q / E', 'hud.hd.7': 'Rotate the camera (or hold middle button)',
  'hud.hk.8': 'Wheel', 'hud.hd.8': 'Zoom toward the cursor',
  'hud.hk.9': 'Space', 'hud.hd.9': 'Center on selection',
  'hud.hk.10': 'H', 'hud.hd.10': 'Go to home planet',
  'hud.hk.11': 'Ctrl + 1…9 / 1…9', 'hud.hd.11': 'Save / recall a group',
  'hud.hk.12': 'S', 'hud.hd.12': 'Stop',
  'hud.hk.13': 'Esc', 'hud.hd.13': 'Clear selection',
  'hud.hk.14': 'P', 'hud.hd.14': 'Pause',
  'hud.hk.15': '+ / -', 'hud.hd.15': 'Time speed',
  'hud.hk.16': 'F1 or ?', 'hud.hd.16': 'This help',
  'hud.hk.17': 'F2 to F6', 'hud.hd.17': 'Powers: Strike, Stasis (freeze), Reinforcements (squadron), Repair, Sabotage (defences down)',
  'hud.hk.18': 'R', 'hud.hd.18': 'Class ability of the selection',
  'hud.hk.19': 'F', 'hud.hd.19': 'Pilot the most powerful ship in the selection',
  'hud.hk.20': 'F3', 'hud.hd.20': 'Performance indicators',
};

addStrings({ fr: FR_STRINGS, en: EN_STRINGS });
// exploration pass (fog of war, planet traits)
addStrings({
  fr: {
    'hud.fog.title': 'Signal inconnu', 'hud.fog.txt': 'Une planète encore inexplorée. Envoie un vaisseau : tu découvriras ce qu’elle cache, et la carte s’agrandira.',
    'hud.fog.go': 'Explorer', 'hud.fog.going': 'Éclaireur en route…', 'hud.fog.noShip': 'Aucun vaisseau disponible : construis-en un d’abord',
    'hud.fog.sent': 'Éclaireur envoyé vers le signal inconnu', 'hud.fog.charted': 'Exploré {n} %', 'hud.fog.row': 'Signal inconnu',
    'hud.ban.found': 'PLANÈTE DÉCOUVERTE : {name}', 'hud.trait': 'Particularité',
    'hud.ban.space': 'EN ORBITE', 'hud.ban.spaceSub': 'La colonie a pris son envol : conquérez le système', 'hud.surf': 'Descendre sur la planète', 'hud.visit': 'Visiter la surface',
  },
  en: {
    'hud.fog.title': 'Unknown signal', 'hud.fog.txt': 'A world nobody has explored yet. Send a ship: you will find out what it hides, and the map will grow.',
    'hud.fog.go': 'Explore', 'hud.fog.going': 'Scout on its way…', 'hud.fog.noShip': 'No ship available: build one first',
    'hud.fog.sent': 'Scout sent to the unknown signal', 'hud.fog.charted': 'Charted {n}%', 'hud.fog.row': 'Unknown signal',
    'hud.ban.found': 'PLANET DISCOVERED: {name}', 'hud.trait': 'Trait',
    'hud.ban.space': 'IN ORBIT', 'hud.ban.spaceSub': 'The colony has taken flight: conquer the system', 'hud.surf': 'Go down to the planet', 'hud.visit': 'Visit the surface',
  },
});

/** Fullscreen on demand (phones: the browser bars come back after an app switch or the keyboard; one tap restores it). */
function toggleFullscreen() {
  const d = document, el = d.documentElement;
  if (d.fullscreenElement) { if (d.exitFullscreen) d.exitFullscreen().catch(() => {}); return; }
  if (!el.requestFullscreen) return;
  el.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape') : null))
    .catch(() => {});
}
if (typeof document !== 'undefined') {
  const sync = () => {
    for (const b of document.querySelectorAll('.fs-btn')) { b.hidden = !document.fullscreenEnabled; b.classList.toggle('on', !!document.fullscreenElement); }
  };
  document.addEventListener('fullscreenchange', sync);
  setTimeout(sync, 0);
}
// bug fix 2026-12-03 (phone: « the planet menus are buggy, I can't scroll down »): the planet sheet is rebuilt whenever
// its numbers change (about once a second), which threw the panel back to the top and killed the finger's scroll.
// While a finger or the mouse is on the panel, or it is still scrolling, the rebuild waits; the scroll is kept across it.
let rightHeldUntil = 0;
if (typeof document !== 'undefined') {
  const onRight = (e) => e.target instanceof Element && !!e.target.closest('.hud-right');
  const now = () => performance.now();
  document.addEventListener('touchstart', (e) => { if (onRight(e)) rightHeldUntil = Infinity; }, { capture: true, passive: true });
  document.addEventListener('pointerdown', (e) => { if (onRight(e)) rightHeldUntil = Math.max(rightHeldUntil, now() + 400); }, true);
  const release = () => { if (rightHeldUntil === Infinity) rightHeldUntil = now() + 700; };
  document.addEventListener('touchend', release, true);
  document.addEventListener('touchcancel', release, true);
  document.addEventListener('scroll', (e) => { if (onRight(e)) rightHeldUntil = Math.max(rightHeldUntil, now() + 500); }, true);
}
export const rightHeld = () => performance.now() < rightHeldUntil;
/** Rebuild the right-hand panel without losing its scroll position (same planet). */
export function keepRightScroll(hud, pid, build) {
  const box = hud.k.right, pick = () => box.querySelector(':scope > .hud-panel:not(.aeon-order)'), prev = pick();   // the ÆON order card may sit first
  const same = hud._rightPid === pid;
  const st0 = same ? box.scrollTop : 0, st1 = same && prev ? prev.scrollTop : 0;
  build();
  hud._rightPid = pid;
  if (st0) box.scrollTop = st0;
  const nx = pick();
  if (st1 && nx) nx.scrollTop = st1;
}

const RES = ['metal', 'crystal', 'deut'];
const BICON = { metal: 'metal', crystal: 'crystal', deut: 'deut', ship: 'ship', defense: 'turret', shield: 'dome' };
const DIFF_IDS = ['facile', 'normal', 'difficile'];
const SPEEDS = [1, 2, 4];
const MAP_SIZE = 200;
const FIGHT_R = 250;          // combat header: ships this close count as one fight
const ENEMY_R = 200;          // "flotte ennemie en approche" radius around player planets
const PL_KEY = 'novara.hud.planets';
const ONB_KEY = 'novara.hud.onboarded';
const TIPS_SEEN_KEY = 'novara3d_tips';
const VOICE_KEY = 'novara3d_voice';
const C_CYAN = '#5ef2e8', C_BAD = '#ff5d7a', C_WARN = '#ffb347';
const TYPE_CPS = 35;          // ÆON typewriter speed (characters / s)
const RANK_COUNT = 4;
const MOOD_CLASS = { calme: 'mood-calme', 'agacé': 'mood-agace', inquiet: 'mood-inquiet', complice: 'mood-complice', 'brisé': 'mood-brise' };
const POWER_ICON = { orbitalStrike: 'strike', emergencyShield: 'shield', warpJump: 'jump', repairDrones: 'repair', overcharge: 'bolt', stasisField: 'stasis', reinforcements: 'reinf', sabotage: 'sabotage' };
const ABIL_ICON = { afterburner: 'flame', emp: 'bolt', missileBarrage: 'missile', mainCannon: 'cannon' };
// Annihilation notices come from sim/combat.js as text ("X a été anéanti" / "X was annihilated"): match both.
const ANNIHILATED_RE = /anéanti|annihilated/;
const ANNIHILATED_TAIL_RE = /\s+(?:a été anéanti|(?:has been|was|is) annihilated).*$/;

const ICON = {
  metal: '<path d="M12 2.8 20 7.3v9.4l-8 4.5-8-4.5V7.3z"/><path d="M4 7.3l8 4.5 8-4.5M12 11.8v9.4"/>',
  crystal: '<path d="M7.5 3.5h9l4 5.5-8.5 11.5L3.5 9z"/><path d="M3.5 9h17M9.5 3.5 12 20l2.5-16.5"/>',
  deut: '<path d="M12 2.5c3.6 4.8 6.2 8.3 6.2 11.6a6.2 6.2 0 0 1-12.4 0c0-3.3 2.6-6.8 6.2-11.6z"/><path d="M9 15.2a3 3 0 0 0 3 2.8"/>',
  ship: '<path d="M12 2.5 16.5 13 12 15.2 7.5 13z"/><path d="M7.5 13 3.5 19.5 7.5 17.5M16.5 13l4 6.5-4-2M12 15.2V21"/>',
  shield: '<path d="M12 2.5 19.5 5.5v6c0 4.9-3.2 8.4-7.5 10-4.3-1.6-7.5-5.1-7.5-10v-6z"/><path d="M12 7.5v8"/>',
  hull: '<path d="M2.5 12.5h13l4-3.2v5.4l-4 1.3H2.5z"/><path d="M6 12.5v-2.2h4.5v2.2"/>',
  turret: '<path d="M4 20h16M7 20v-4.5h10V20"/><path d="M9.5 15.5 11 9h2l1.5 6.5"/><path d="M12.5 10.5 19 7.5"/>',
  dome: '<path d="M2.5 19.5h19"/><path d="M4.5 19.5a7.5 7.5 0 0 1 15 0"/><path d="M8 19.5a4 4 0 0 1 8 0M12 12v7.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 2"/>',
  bolt: '<path d="M13.5 2.5 4.5 13.5h6.5l-1 8 9.5-11.5h-6.5z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  warn: '<path d="M12 3.5 22 20.5H2z"/><path d="M12 10v5M12 17.8v.2"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  handshake: '<path d="M2.5 11.5 6 8l4 1.5 3-2 4.5 1 4 3"/><path d="M6 8v6l4 3.5c.8.6 1.8.6 2.5 0l5.5-4.5"/><path d="M10 14l2 1.5M12.5 12.5l2 1.5"/>',
  home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  planet: '<circle cx="12" cy="12" r="6"/><path d="M2.5 14.5c3 2 16 -3 19 -7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.8-.9 1.4v.5M12 17.5v.2"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  chev: '<path d="M6 9.5 12 15.5 18 9.5"/>',
  flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/><path d="M7.5 15h9"/>',
  stasis: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><circle cx="12" cy="12" r="3.2"/>',
  reinf: '<path d="M5 17 9 7l4 10M11 17l4-10 4 10"/><path d="M3 20h18"/>',
  sabotage: '<path d="M12 3 3 20h18L12 3Z"/><path d="M12 9.5v5"/><path d="M12 17.2v.3"/>',
  check: '<path d="M5 12.5 10 17.5 19 7"/>',
  vol: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  strike: '<circle cx="12" cy="12" r="7.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>',
  jump: '<path d="M3 12h11M10 6.5l6 5.5-6 5.5"/><circle cx="19.5" cy="12" r="1.6"/>',
  repair: '<path d="M14.5 5.5a4.5 4.5 0 0 0-5.7 5.7L3.5 17.5l3 3 6.3-5.3a4.5 4.5 0 0 0 5.7-5.7l-2.6 2.6-2.6-.6-.6-2.6z"/>',
  flame: '<path d="M12 21c-4 0-6-3-6-6.5 0-3.5 3-5.5 4-9.5 1.5 2.5 3 4 4 5.5.6-1.2 1-2 1.5-2.5 1.5 2 2.5 4 2.5 6.5 0 3.5-2 6.5-6 6.5z"/>',
  missile: '<path d="M4 20 14 10M14 10l2-6 2 2-6 2M10 14l-3 3"/>',
  cannon: '<path d="M3 11h10v3H3zM13 12h8M7 14v5"/>',
};

// Help rows: the French CONTROLS_HELP list (controls.js) is used in French; English uses HELP_ROWS.
const HELP_ROWS = Array.from({ length: 20 }, (_, i) => [`hud.hk.${i + 1}`, `hud.hd.${i + 1}`]);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const icon = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n] || ''}</svg>`;
const clamp01 = (x) => (!Number.isFinite(x) || x < 0 ? 0 : x > 1 ? 1 : x);
const pctStr = (x) => `${(clamp01(x) * 100).toFixed(1)}%`;
const setW = (el, x) => { if (el) el.style.width = pctStr(x); };
const setText = (el, t2) => { if (el && el.textContent !== t2) el.textContent = t2; };
const setHtml = (el, h) => { if (el && el.__h !== h) { el.innerHTML = h; el.__h = h; } };
const rate = (v) => {
  const s = (Number(v) || 0).toFixed(1);
  return getLang() === 'fr' ? s.replace('.', ',') : s;
};
const num = (n) => fmt.num(n);
const afford = (res, cost) => RES.every((k) => (res[k] || 0) >= ((cost && cost[k]) || 0));
const bIcon = (b) => BICON[(BUILDINGS[b] || {}).icon] || 'turret';
const mapScale = (w) => (MAP_SIZE / 2) / ((w && w.campaign && w.campaign.flags.breachOpen ? 1800 : MAP.orbitMax) * 1.1);   // campaign: the Outer Reach joins the map
const ownerColor = (w, o) => (o === SWARM.id ? SWARM.color : o >= 0 && w.factions[o] ? w.factions[o].color : NEUTRAL.color);
const ownerName = (w, o) => (o === SWARM.id ? SWARM.name : o >= 0 && w.factions[o] ? w.factions[o].name : NEUTRAL.name);
const d2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return dx * dx + dy * dy + dz * dz; };
const safe = (fn, fb = null) => { try { const r = fn(); return r == null ? fb : r; } catch (e) { console.error('[hud]', e); return fb; } };
const rankName = (r) => (Number.isInteger(r) && r >= 0 && r < RANK_COUNT ? t(`hud.rank.${r}`) : '');
const rankHtml = (r) => (r > 0 ? `<span class="rk" title="${esc(t('hud.rankTitle', { name: rankName(r) }))}">${'<i></i>'.repeat(Math.min(3, r))}</span>` : '');
const powerIcon = (id, name) => POWER_ICON[id] || (ICON[name] ? name : 'bolt');
const diffDesc = (d) => (DIFF_IDS.includes(d) ? t(`hud.diffDesc.${d}`) : '');

/** Ability definition lookup; tolerant to the shape of SHIP_ABILITIES (keyed by ship type, or by id). */
function abilityDef(id) {
  const A = SHIP_ABILITIES || {};
  if (A.defs && A.defs[id]) return A.defs[id];
  if (A[id] && typeof A[id] === 'object') return A[id];
  for (const k of Object.keys(A)) { const v = A[k]; if (v && typeof v === 'object' && v.id === id) return v; }
  return {};
}
function rewardHtml(r) {
  if (!r) return '';
  let h = '';
  for (const k of RES) if (r[k]) h += `<span class="cost c-${k}">${icon(k)}+${num(r[k])}</span>`;
  if (r.energy) h += `<span class="cost c-energy">${icon('bolt')}+${num(r.energy)}</span>`;
  return h;
}
function readPlPref() { try { const o = JSON.parse(localStorage.getItem(PL_KEY) || '{}') || {}; return { all: !!o.all, fold: !!o.fold }; } catch (_) { return { all: false, fold: false }; } }
function writePlPref(o) { try { localStorage.setItem(PL_KEY, JSON.stringify(o)); } catch (_) { /* private mode: ignore */ } }
function readOnb() { try { return localStorage.getItem(ONB_KEY) === '1'; } catch (_) { return false; } }
function writeOnb() { try { localStorage.setItem(ONB_KEY, '1'); } catch (_) { /* ignore */ } }
function readSeenTips() { try { return JSON.parse(localStorage.getItem(TIPS_SEEN_KEY) || '{}') || {}; } catch (_) { return {}; } }
function readVoice() { try { return localStorage.getItem(VOICE_KEY) === '1'; } catch (_) { return false; } }
function writeVoice(v) { try { localStorage.setItem(VOICE_KEY, v ? '1' : '0'); } catch (_) { /* ignore */ } }

/** Cost badges. Shortfalls are flagged only when `res` is given. */
function costHtml(cost, res) {
  let h = '';
  for (const k of RES) {
    const v = (cost && cost[k]) || 0;
    if (v <= 0) continue;
    const short = res ? (res[k] || 0) < v : false;
    h += `<span class="cost c-${k}${short ? ' short' : ''}">${icon(k)}${num(v)}</span>`;
  }
  return h || `<span class="cost muted">${esc(t('hud.free'))}</span>`;
}

/** Help rows: controls.js CONTROLS_HELP (translated getters) first, the HUD's own translated rows as fallback. */
function helpRows() {
  const rows = normalizeHelp(controlsMod.CONTROLS_HELP);
  if (rows) return rows;
  return HELP_ROWS.map(([k, d]) => ({ k: t(k), d: t(d) }));
}

function normalizeHelp(x) {
  if (!x) return null;
  const arr = Array.isArray(x) ? x : typeof x === 'object' ? Object.entries(x) : [];
  const out = [];
  for (const it of arr) {
    if (typeof it === 'string') out.push({ k: '', d: it });
    else if (Array.isArray(it)) out.push({ k: String(it[0] ?? ''), d: String(it[1] ?? '') });
    else if (it && typeof it === 'object') {
      const keys = it.keys ?? it.key ?? it.k ?? '';
      out.push({ k: Array.isArray(keys) ? keys.join(' + ') : String(keys), d: String(it.desc ?? it.label ?? it.d ?? it.text ?? '') });
    }
  }
  return out.length ? out : null;
}

class Hud {
  constructor(root, api) {
    this.root = root;
    this.api = api;
    this.world = null;
    this.controls = null;
    this.screen = 'menu';
    this.difficulty = 'normal';
    this.lastSpeed = 1;
    this.tHeavy = 0;
    this.tick = 0;
    this.sig = {};
    this.attackedAt = {};
    this.threat = new Set();
    this.toasts = [];
    this.pop = null;
    this.fleetRefs = [];
    this.planetRefs = null;
    this.forceRight = false;
    this.helpBuilt = false;
    this.cine = { cur: null, q: [], t: 0, phase: '' };   // centre banners
    this.resShown = null; this.resPrev = null; this.resFlashT = null; // resource count-up
    this.fightHold = 0; this.fightCol = null; this.tFight = 0;
    this.scratchP = []; this.scratchE = [];
    this.enemyCd = 0; this.introT = 0;
    this.pl = readPlPref();
    this.onb = { done: [false, false, false, false], base: 0, allAt: 0, gone: readOnb(), sig: '' };
    this.vol = 0.6; this.lastVol = 0.6; this.sndBtn = null;
    // engagement pass
    this.powers = []; this.powerSig = ''; this.pwSweep = [];
    this.ev = null; this.evEl = null;          // choice-event card state
    this.objSig = '';
    this.kills = [];
    this.subQ = []; this.sub = null;           // ÆON subtitles
    this.lastAbKey = 0;
    this.lastOutcome = null;
    this.tipsSeen = readSeenTips();
    this.voice = readVoice();
    this.build();
    this.bind();
    // phones: the objective card starts folded (header + timer); a tap opens it
    if (document.body.classList.contains('mobile') && this.k.obj) this.k.obj.classList.add('folded');
    this.details = null;   // simple mode: planet id whose full panel was asked for ("Details")
    this.simple = createSimple(this, { icon, esc, costHtml, fmt, ownerName });
    this.simple.paintAuto();
    this.research = createResearch(this, { icon, esc, costHtml, fmt });
    this.surf = createSurfaceUI(this, { icon, esc, costHtml, fmt }, this.api);
    this.diplo = createDiplomacy(this, { icon, esc });
    this.dock = createDockUI(this, { icon, esc, costHtml, fmt }, this.api);
    if (this.k.simpleChk) {
      this.k.simpleChk.checked = this.simple.on;
      this.k.simpleChk.addEventListener('change', (e) => this.simple.set(!!e.target.checked));
    }
    this.tuto = FEATURES.tutorial ? createTutorial(this) : null;
    this.initInstall();
  }

  /* ---------- DOM skeleton ---------- */
  build() {
    const r = this.root;
    r.classList.add('hud-root');
    r.innerHTML = `
      <div class="hud-top hud-game">
        <div class="top-bar hud-panel">
          <div class="brand"><span class="brand-logo">NOVARA</span><span class="brand-sub" data-i18n="hud.brandSub"></span></div>
          <div class="res-bar">${RES.map((k) => `<div class="res res-${k}">${icon(k)}<div class="res-txt"><span class="res-name" data-i18n="hud.res.${k}"></span><span class="res-val" data-k="res-${k}">0</span></div><span class="res-inc" data-k="inc-${k}">+0/s</span></div>`).join('')}</div>
          <div class="clock-box">${icon('clock')}<span class="clock" data-k="clock">00:00</span></div>
          <div class="speed" data-k="speed">
            <button data-speed="0" data-i18n-title="hud.pause">${icon('pause')}</button>
            <button data-speed="1" data-i18n-title="hud.speed1">×1</button>
            <button data-speed="2" data-i18n-title="hud.speed2">×2</button>
            <button data-speed="4" data-i18n-title="hud.speed4">×4</button>
          </div>
          <div class="planet-count">${icon('flame')}<span data-i18n="hud.planets"></span> <b data-k="planets">0/0</b></div>
          <div class="top-btns">
            <button class="ghost research-btn" data-act="research" data-i18n-title="res.title">${icon('flask')}</button>
            <button class="ghost dip-btn" data-act="diplomacy" data-i18n-title="dp.title">${icon('handshake')}</button>
            <button class="ghost auto-btn" data-sact="auto" data-i18n-title="simple.autoTitle"><span data-i18n="simple.auto"></span></button>
            <div class="snd" data-k="snd" hidden>
              <button class="ghost" data-act="mute" data-i18n-title="hud.sound">${icon('vol')}</button>
              <input type="range" min="0" max="100" step="1" data-k="sndRange" data-i18n-aria="hud.volume" data-i18n-title="hud.volume">
            </div>
            <button class="ghost fs-btn" data-act="fullscreen" data-i18n-title="hud.fullscreen" hidden>${icon('full')}</button>
            <button class="ghost" data-act="help" data-i18n-title="hud.helpBtn">${icon('help')}</button>
            <button class="ghost" data-act="menu" data-i18n-title="hud.menuBtn">${icon('menu')}<span data-i18n="hud.menu"></span></button>
          </div>
        </div>
      </div>

      <div class="hud-left hud-game" data-k="left">
        <div class="hud-panel obj-card" data-k="obj" hidden>
          <header class="ph-head" data-act="obj-fold"><span data-i18n="hud.objective"></span><b class="obj-t" data-k="objT"></b><button class="x" data-act="obj-fold" data-i18n-title="hud.fold">${icon('chev')}</button></header>
          <div class="obj-body">
            <div class="obj-text" data-k="objText"></div>
            <div class="obj-prog"><div class="bar"><i data-k="objBar"></i></div><span class="obj-n" data-k="objN"></span></div>
            <div class="obj-rew" data-k="objRew"></div>
          </div>
        </div>
        <div class="hud-panel steps" data-k="steps" hidden>
          <header class="ph-head"><span data-i18n="hud.ob.title"></span><button class="x" data-act="steps-hide" data-i18n-title="hud.ob.hide">${icon('close')}</button></header>
          <ol class="step-list" data-k="stepList"></ol>
        </div>
        <div class="hud-panel orb-panel" data-k="orbPanel">
          <header class="ph-head"><span data-i18n="hud.orbSlots"></span><button class="x pl-fold" data-act="pl-fold" data-i18n-title="hud.pl.fold">${icon('chev')}</button></header>
          <div class="orb-list" data-k="orbList"></div>
          <button class="pl-all" data-act="pl-all" data-k="plAll"></button>
        </div>
      </div>

      <div class="hud-right hud-game" data-k="right"></div>

      <div class="hud-fleet hud-game" data-k="fleet"></div>

      <div class="hud-power hud-game" data-k="power" hidden>
        <div class="hud-panel pw-card">
          <div class="pw-energy"><span class="pw-el">${icon('bolt')}<span data-i18n="hud.cmd"></span></span><div class="pw-eb"><i data-k="eFill"></i></div><b class="pw-ev" data-k="eVal">0 / 0</b></div>
          <div class="pw-row">
            <div class="pw-btns" data-k="pwBtns"></div>
            <button class="fleet-all" data-fleet="all" data-k="fleetAll" data-i18n-title="hud.fleet.selectAll" data-i18n-aria="hud.fleet.selectAll">${icon('ship')}<b data-k="shipCount">0</b></button>
          </div>
        </div>
      </div>

      <button class="pilot-btn hud-game" data-act="pilot" data-k="pilotBtn" data-i18n-title="hud.pilotTitle">${icon('ship')}<span data-i18n="hud.pilotBtnShort"></span></button>
      <div class="hud-minimap hud-game" data-k="minimapBox"><div class="hud-panel">
        <header class="ph-head"><span data-i18n="hud.mapTitle"></span></header>
        <canvas data-k="map" width="${MAP_SIZE}" height="${MAP_SIZE}" data-i18n-title="hud.mapClick"></canvas>
      </div></div>

      <div class="hud-fight hud-game" data-k="fight" hidden>
        <div class="hud-panel fight-card">
          <div class="fight-title" data-i18n="hud.fightTitle"></div>
          <div class="fight-row">
            <div class="fs fs-me"><div class="fs-top"><b data-k="fMeName"></b><span data-k="fMeVal">0</span></div><div class="fs-bar"><i data-k="fMeBar"></i></div></div>
            <div class="fs-vs" data-i18n="hud.vs"></div>
            <div class="fs fs-en"><div class="fs-top"><b data-k="fEnName"></b><span data-k="fEnVal">0</span></div><div class="fs-bar"><i data-k="fEnBar"></i></div></div>
          </div>
        </div>
      </div>
      <div class="hud-cine hud-game" data-k="cineBox" hidden><div class="cine" data-k="cine"><div class="cine-t" data-k="cineT"></div><div class="cine-line"></div><div class="cine-s" data-k="cineS"></div></div></div>

      <div class="hud-event hud-game" data-k="event" hidden></div>
      <div class="kill-feed hud-game" data-k="kills"></div>
      <div class="hud-subs hud-game" data-k="subs" hidden>
        <div class="aeon mood-calme" data-k="aeon" data-act="sub-skip" data-i18n-title="hud.subSkip">
          <div class="aeon-hd"><span class="aeon-lbl">ÆON</span><span class="wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span></div>
          <div class="aeon-txt" data-k="aeonTxt"></div>
        </div>
      </div>

      <div class="hud-alert hud-game" data-k="alert" hidden></div>
      <div class="hud-toasts hud-game" data-k="toasts"></div>
      <div class="hud-pop hud-panel" data-k="pop" hidden></div>

      <div class="hud-menu" data-k="menu" hidden>
        <div class="menu-card hud-panel">
          <div class="menu-logo">NOVARA</div>
          <div class="menu-sub" data-i18n="hud.menuSub"></div>
          <p class="menu-lead" data-i18n="hud.menuLead"></p>
          <div class="menu-sec" data-i18n="hud.difficulty"></div>
          <div class="diff">
            <button data-diff="facile" data-i18n="hud.diff.facile"></button>
            <button data-diff="normal" data-i18n="hud.diff.normal"></button>
            <button data-diff="difficile" data-i18n="hud.diff.difficile"></button>
          </div>
          <div class="diff-desc" data-k="diffDesc"></div>
          <button class="btn-primary big" data-act="campaign"><span data-i18n="hud.campaign"></span><small class="menu-camp-sub" data-i18n="hud.campaignSub"></small></button>
          <div class="menu-row">
            <button class="btn-ghost" data-act="story" data-k="storyBtn"></button>
            <button class="btn-ghost" data-act="skirmish" data-i18n="hud.skirmish" data-i18n-title="hud.skirmishTitle"></button>
            <button class="btn-ghost" data-act="endings" data-k="endBtn"></button>
          </div>
          <div class="menu-sec" data-i18n="hud.language"></div>
          <div class="diff menu-lang" data-k="langs" role="group" data-i18n-aria="hud.language">${LANGS.map((l) => `<button data-lang="${esc(l.id)}" aria-pressed="false">${esc(l.label)}</button>`).join('')}</div>
          <label class="menu-voice"><input type="checkbox" data-k="voice"><span data-i18n="hud.voice"></span></label>
          <label class="menu-voice menu-simple"><input type="checkbox" data-k="simpleChk"><span data-i18n="simple.menu"></span></label>
          <div class="menu-install" data-k="installRow" hidden>
            <button class="btn-ghost" data-act="install" data-k="installBtn" data-i18n="hud.install"></button>
            <span class="menu-install-hint" data-k="installHint"></span>
          </div>
          <ul class="menu-keys">
            <li data-i18n-html="hud.keys1"></li>
            <li data-i18n-html="hud.keys2"></li>
            <li data-i18n-html="hud.keys3"></li>
          </ul>
          <ul class="menu-keys menu-tkeys">
            <li data-i18n-html="hud.tkeys1"></li>
            <li data-i18n-html="hud.tkeys2"></li>
          </ul>
        </div>
      </div>
      <div class="rotate-lock"><div class="rl-phone"></div><b data-i18n="hud.rotTitle"></b><span data-i18n="hud.rotBody"></span></div>

      <div class="hud-endings" data-k="endings" hidden>
        <div class="hud-panel keep-menu end-card">
          <header class="ph-head"><span data-k="endCount"></span><button class="x" data-act="endings-close" data-i18n-title="hud.close">${icon('close')}</button></header>
          <div class="end-list" data-k="endList"></div>
        </div>
      </div>

      <div class="hud-outcome" data-k="outcome" hidden>
        <div class="hud-panel oc-card">
          <div class="oc-title" data-k="ocTitle"></div>
          <div class="oc-sub" data-k="ocSub"></div>
          <div class="oc-end" data-k="ocEnd" hidden><div class="oc-et" data-k="ocEndT"></div><p class="oc-ex" data-k="ocEndX"></p></div>
          <div class="oc-stats" data-k="ocStats"></div>
          <div class="oc-btns">
            <button class="btn-primary" data-act="next-cycle" data-k="ocNext" data-i18n="hud.nextCycle" hidden></button>
            <button class="btn-primary" data-act="replay" data-i18n="hud.replay"></button>
            <button class="btn-ghost" data-act="menu-main" data-i18n="hud.mainMenu"></button>
          </div>
        </div>
      </div>

      <div class="hud-help" data-k="help" hidden>
        <div class="hud-panel help-card">
          <header class="ph-head"><span data-i18n="hud.helpTitle"></span><button class="x" data-act="help-close" data-i18n-title="hud.close">${icon('close')}</button></header>
          <div class="help-list" data-k="helpList"></div>
        </div>
      </div>`;

    this.k = {};
    r.querySelectorAll('[data-k]').forEach((el) => { this.k[el.dataset.k] = el; });
    this.speedBtns = [...this.k.speed.querySelectorAll('[data-speed]')];
    this.diffBtns = [...this.k.menu.querySelectorAll('[data-diff]')];
    this.langBtns = [...this.k.langs.querySelectorAll('[data-lang]')];
    this.setDiff('normal');
    this.setScreen('menu');
    this.k.minimapBox.hidden = !FEATURES.minimap;
    this.k.voice.checked = this.voice;
    this.applyStatic();
    this.paintLang();
    this.refreshMenu();
    this.initSound();
  }

  bind() {
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.k.map.addEventListener('click', (e) => this.onMapClick(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('pointerdown', (e) => {
      if (!this.pop) return;
      const t2 = e.target;
      if (t2 instanceof Element && (this.k.pop.contains(t2) || t2.closest('[data-slot]'))) return;
      this.closePop();
    });
    this.k.sndRange.addEventListener('input', (e) => this.setVol(+e.target.value / 100));
    this.k.voice.addEventListener('change', (e) => { this.voice = !!e.target.checked; writeVoice(this.voice); });
    bus.on('selection', () => { this.sig = {}; });
    bus.on('lang', () => this.onLang());
  }

  /** Refresh every data-i18n / data-i18n-title / data-i18n-html / data-i18n-aria element under the HUD root. */
  applyStatic() {
    const r = this.root;
    r.querySelectorAll('[data-i18n]').forEach((el) => {
      const v = t(el.dataset.i18n);
      if (el.textContent !== v) el.textContent = v;
    });
    r.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const v = t(el.dataset.i18nHtml);
      if (el.__h !== v) { el.innerHTML = v; el.__h = v; }
    });
    r.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
    r.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  }

  paintLang() {
    const cur = getLang();
    for (const b of this.langBtns) {
      const on = b.dataset.lang === cur;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  /** Language changed (setLang): re-translate static text, invalidate render caches, rebuild open overlays. */
  onLang() {
    this.applyStatic();
    this.paintLang();
    this.sig = {};
    this.powerSig = '';
    this.objSig = '';
    this.fleetRefs = [];
    this.planetRefs = null;
    this.pwSweep = [];
    this.forceRight = true;
    this.setDiff(this.difficulty);
    this.refreshMenu();
    if (this.helpBuilt) { this.helpBuilt = false; if (!this.k.help.hidden) this.buildHelp(); }
    if (!this.k.endings.hidden) this.openEndings();
    if (this.lastOutcome && this.world && !this.k.outcome.hidden) this.paintOutcome(this.lastOutcome);
    if (this.pop) this.closePop();
    const pe = this.world && this.world.pendingEvent;
    if (pe && this.ev && this.ev.outcome == null && this.ev.id === pe.id && this.k.event && !this.k.event.hidden) this.buildEvent(pe);
    if (this.aeonEl && this.world) this.renderAeonOrder();
  }

  /* ---------- public API ---------- */
  setWorld(w, c) {
    this.world = w;
    this.controls = c;
    this.sig = {};
    this.attackedAt = {};
    this.threat = new Set();
    this.fleetRefs = [];
    this.planetRefs = null;
    this.forceRight = false;
    this.closePop();
    this.clearToasts();
    this.k.outcome.hidden = true;
    this.k.endings.hidden = true;
    this.root.classList.remove('screen-outcome');
    this.lastOutcome = null;
    this.lastSpeed = 1;
    this.clearCine();
    this.hideFight();
    this.enemyCd = 0;
    this.resShown = null;
    this.powerSig = ''; this.objSig = '';
    this.onb = { done: [false, false, false, false], base: this.slotLevels(w), allAt: 0, gone: readOnb(), sig: '' };
    this.k.steps.hidden = true; this.k.steps.classList.remove('fade');
    this.clearEvent(); this.clearKills(); this.clearSubs();
    if (this.tuto) this.tuto.reset();
    if (this.simple) this.simple.reset();
    if (this.research) this.research.reset();
    document.body.classList.remove('storm');
    if (this.bossEl) this.bossEl.hidden = true;
    this.details = null;
    // R key: the controls module may call this; the HUD's own R handler dedupes against it (abilityKey).
    if (c) c.onAbilityKey = () => this.abilityKey();
  }

  update(dt) {
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      const tt = this.toasts[i];
      tt.ttl -= dt;
      if (tt.ttl <= 0) { tt.el.remove(); this.toasts.splice(i, 1); }
      else if (tt.ttl < 0.6) tt.el.style.opacity = String(tt.ttl / 0.6);
    }
    this.tickKills(dt);
    this.tickCine(dt);
    this.tickSubs(dt);
    if (!this.world || this.screen !== 'play') { if (this.surf) this.surf.update(); return; }
    if (this.surf) this.surf.update();
    if (this.dock) this.dock.update();
    if (this.world.phase === 'colony') { this.animateRes(dt); this.tHeavy -= dt; if (this.tHeavy <= 0) { this.tHeavy = 0.12; this.refreshTop(); } return; }   // ground phase: only the resources
    if (this.tuto) this.tuto.update(dt);
    if (this.simple) this.simple.update(dt);
    if (this.research) this.research.update(dt);
    if (this.diplo) this.diplo.update(dt);
    this.tickHappenings();
    this.animateRes(dt);
    this.tickMisc(dt);
    this.tickObjPin();
    this.tickFogPin();
    this.tHeavy -= dt;
    if (this.tHeavy > 0) return;
    this.tHeavy = 0.12;
    this.tick++;
    this.refreshTop();
    if (this.tick % 2 === 0) this.checkAlerts();
    this.renderSteps();
    this.renderLeft();
    this.renderRight();
    this.renderFleet();
    this.renderAbility();
    this.renderPowers();
    this.renderObjectives();
    this.drawMinimap();
  }

  consume(events) {
    const w = this.world;
    if (!w || !events || !events.length) return;
    const play = this.screen === 'play';
    this.bannerEvents(events, play);
    let texts = '';
    for (const ev of events) if (ev.type === 'notify' && ev.factionId === 0) texts += `${ev.text}\n`;
    // objectives done / failed get a big banner: skip their duplicate toast
    const objTexts = events.filter((e) => e.type === 'objective' && (e.phase === 'done' || e.phase === 'failed') && e.text).map((e) => String(e.text));
    for (const ev of events) {
      if (ev.type === 'domeHit' || ev.type === 'turretDown') {
        this.attackedAt[ev.planetId] = w.t;
      } else if (!play) {
        continue;
      } else if (ev.type === 'notify') {
        // automatic management on: its routine "built" / "production done" messages are noise
        const autoNoise = ((ev.cat === 'built' || ev.cat === 'prod') && this.simple && this.simple.on && this.simple.auto)
          || (ev.cat === 'discover' && ev.kind === 'good');   // a discovered trait already has its banner
        if (ev.factionId === 0 && !autoNoise && !objTexts.some((x) => String(ev.text || '').includes(x))) this.toast(ev.text, ev.kind || 'info');
      } else if (ev.type === 'captured') {
        const p = w.planets[ev.planetId];
        if (p && ev.owner === 0 && !this.scenes) this.captureCine(p);   // the cinema module plays its own capture scene
        if (!p || texts.includes(p.name)) continue;
        if (ev.owner === 0) this.toast(t('hud.toast.captured', { name: p.name }), 'good');
        else if (ev.prev === 0) this.toast(t('hud.toast.lost', { name: p.name }), 'bad');
      } else if (ev.type === 'kill') {
        if (ev.killerOwner === 0 || ev.victimOwner === 0) this.addKill(ev);
      } else if (ev.type === 'rankUp') {
        if (ev.owner === 0) this.onRankUp(ev);
      } else if (ev.type === 'objective') {
        if (ev.phase === 'new') this.toast(t('hud.toast.newObj', { text: ev.text }), 'info', 5);
      } else if (ev.type === 'narrator') {
        this.say(ev);
      } else if (ev.type === 'happening') {
        this.onHappening(ev);
      }
    }
  }

  /** Install button (Android/desktop Chrome: beforeinstallprompt) or a Share-menu hint (iPhone/iPad Safari). */
  initInstall() {
    const row = this.k.installRow, btn = this.k.installBtn, hint = this.k.installHint;
    if (!row) return;
    const standalone = (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) || navigator.standalone === true;
    if (standalone) return;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.installEv = e;
      row.hidden = false; btn.hidden = false; hint.textContent = '';
    });
    window.addEventListener('appinstalled', () => { row.hidden = true; this.toast(t('hud.installed'), 'good', 5); });
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios && location.protocol === 'https:') { row.hidden = false; btn.hidden = true; hint.setAttribute('data-i18n', 'hud.installIos'); hint.textContent = t('hud.installIos'); }
  }

  /** happenings (raids, mothership, comet, storm): big banners, a boss bar, the storm tint */
  onHappening(ev) {
    if (ev.phase === 'wave') return;
    if (ev.phase === 'end' && ev.kind !== 'mothership' && ev.kind !== 'swarm') return;
    if (!ev.title) return;
    const col = ev.kind === 'comet' ? '#ffd666' : ev.kind === 'storm' ? '#ffa53d' : ev.phase === 'end' || ev.kind === 'architects' ? C_CYAN : ev.kind === 'swarm' ? SWARM.color : C_BAD;
    if (ev.kind === 'swarm' && ev.phase === 'start' && navigator.vibrate) { try { navigator.vibrate([20, 40, 20, 40, 20]); } catch (_) { /* ignore */ } }
    this.enqueue({ title: ev.title, sub: ev.sub || '', color: col, hold: 2.6 });
    if (navigator.vibrate && ev.phase === 'start' && (ev.kind === 'raid' || ev.kind === 'mothership')) { try { navigator.vibrate([30, 60, 30]); } catch (_) { /* ignore */ } }
  }
  tickHappenings() {
    const w = this.world;
    if (!w || !w.hap) return;
    document.body.classList.toggle('storm', w.hap.stormUntil > w.t);
    const B = w.hap.boss;
    if (!this.bossEl) {
      this.bossEl = document.createElement('div');
      this.bossEl.className = 'boss-bar hud-game';
      this.bossEl.innerHTML = '<span class="bb-n"></span><div class="bb-bar"><i></i></div>';
      this.root.appendChild(this.bossEl);
    }
    let s = B ? w.shipsById.get(B.id) : null, name = B ? B.name : '';
    // the Swarm nest gets the bar when no mothership is around (name + machines alive)
    if (!s && w.swarm && w.swarm.state === 'active') {
      const n = w.shipsById.get(w.swarm.nestId);
      if (n && !n.dead) { s = n; let c = 0; for (const x of w.ships) if (!x.dead && x.owner === SWARM.id && x.type !== 'nest') c++; name = `${t('sw.boss')} · ${t('sw.count', { n: c })}`; }
    }
    this.bossEl.hidden = !s;
    this.bossEl.classList.toggle('swarm', !!s && s.type === 'nest');
    if (s) {
      setText(this.bossEl.querySelector('.bb-n'), name);
      this.bossEl.querySelector('i').style.width = Math.max(0, Math.round(100 * s.hull / s.hullMax)) + '%';
    }
  }

  /** wow pass: a capture is a moment — slow beat, the camera swings low around the planet in your colour */
  captureCine(p) {
    const c = this.controls;
    if (!c || !c.flyTo || (this.tuto && this.tuto.active) || this.world.outcome) return;
    const now = performance.now();
    if (now - (this.lastCapCine || 0) < 8000) return;   // back-to-back captures: one cinematic is enough
    this.lastCapCine = now;
    const st = this.camState();
    // end on the sun side (lit 3/4 view, never into the glare), swinging in from wherever the camera is
    const sunSide = Math.atan2(p.pos.z, p.pos.x) + Math.PI - 1.1;
    void st;
    bus.emit('fx:slowmo', { scale: 0.45, duration: 1.1 });
    if (navigator.vibrate) { try { navigator.vibrate([20, 40, 30]); } catch (_) { /* ignore */ } }
    c.flyTo(p.pos, p.radius * 4.6, sunSide, 0.5, 2.6);
  }

  showMenu() {
    this.root.classList.remove('screen-outcome');
    this.setScreen('menu');
    this.k.outcome.hidden = true;
    this.k.endings.hidden = true;
    this.k.help.hidden = true;
    this.closePop();
    this.clearToasts();
    this.clearCine();
    this.clearEvent(); this.clearKills(); this.clearSubs();
    this.hideFight();
    this.k.alert.hidden = true;
    this.introT = 0;
    this.root.classList.remove('play-intro');
    this.refreshMenu();
  }

  showOutcome(o) {
    const w = this.world;
    if (!w) return;
    this.lastOutcome = o;
    const win = !!o && o.winner === 0;
    this.paintOutcome(o);
    this.closePop();
    this.k.help.hidden = true;
    // lead-in banner; the overlay appears once the banner has finished
    this.enqueue({
      title: t(win ? 'hud.victoryBanner' : 'hud.defeatBanner'),
      sub: t(win ? 'hud.victoryBannerSub' : 'hud.defeatBannerSub'),
      color: win ? C_CYAN : C_BAD,
      hold: 1.8,
      done: () => { this.k.outcome.hidden = false; this.root.classList.add('screen-outcome'); },
    });
  }

  /** Fill the outcome overlay texts (also re-run on a language change while it is open). */
  paintOutcome(o) {
    const w = this.world;
    if (!w) return;
    const win = !!o && o.winner === 0;
    this.k.ocTitle.textContent = t(win ? 'hud.victory' : 'hud.defeat');
    this.k.ocTitle.className = `oc-title ${win ? 'win' : 'lose'}`;
    const end = o && o.ending;
    // a story ending tells its own story: the generic "no planets left" line only when that is what happened
    this.k.ocSub.textContent = end ? '' : t(o && o.domination ? (win ? 'hud.victoryDom' : 'hud.defeatDom') : (win ? 'hud.victorySub' : 'hud.defeatSub'));
    this.k.ocSub.hidden = !!end;
    this.k.ocEnd.hidden = !end;
    this.k.ocNext.hidden = !end;
    if (end) {
      setText(this.k.ocEndT, String(end.title || ''));
      setText(this.k.ocEndX, String(end.text || ''));
    }
    const s = w.stats;
    const tt = o && o.t != null ? o.t : w.t;
    const rows = [
      [t('hud.st.duration'), fmt.time(tt)],
      [t('hud.st.built'), num(s.shipsBuilt)],
      [t('hud.st.lost'), num(s.shipsLost)],
      [t('hud.st.kills'), num(s.kills)],
      [t('hud.st.captured'), num(s.planetsCaptured)],
      [t('hud.st.planetsLost'), num(s.planetsLost)],
    ];
    this.k.ocStats.innerHTML = rows.map(([a, b]) => `<div class="oc-row"><span>${esc(a)}</span><b>${b}</b></div>`).join('');
  }

  /* ---------- screens & actions ---------- */
  setScreen(s) {
    this.screen = s;
    this.root.classList.toggle('screen-menu', s === 'menu');
    this.k.menu.hidden = s !== 'menu';
    if (this.k.power) this.k.power.hidden = s !== 'play';
  }

  start(difficulty, story = false, campaign = false) {
    this.difficulty = difficulty;
    this.k.outcome.hidden = true;
    this.k.endings.hidden = true;
    this.unlockAudio();
    this.api.start(campaign ? { difficulty, campaign: true } : story ? { difficulty, story: true } : { difficulty });
    this.setScreen('play');
    if (this.tuto && !(this.world && this.world.phase === 'colony')) this.tuto.queue();   // colony phase: the space tutorial waits for lift-off
    this.root.classList.add('play-intro');
    this.introT = 1.8;
    const w = this.world;
    if (w) {
      const sec = Math.abs(Math.floor(Number(w.seed) || 0)) % 100;
      this.enqueue({ title: t('hud.cine.sector', { n: sec }), sub: story ? t('hud.cine.cycle') : t('hud.cine.conquer'), color: C_CYAN, hold: 2.1 });
    }
  }

  setDiff(d) {
    this.difficulty = d;
    this.diffBtns.forEach((b) => {
      const on = b.dataset.diff === d;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    setText(this.k.diffDesc, diffDesc(d));
  }

  /** Menu labels that depend on the story profile (cycle number, ending count). */
  refreshMenu() {
    const p = safe(() => loadProfile(), null) || { cycle: 1 };
    setText(this.k.storyBtn, `${t('hud.story')} — ${t('hud.cycle', { n: Number(p.cycle) || 1 })}`);
    const cat = safe(() => endingsCatalog(), []) || [];
    const seen = cat.filter((e) => e && e.seen).length;
    setText(this.k.endBtn, `${t('hud.endingsBtn')} ${seen}/${cat.length}`);
  }

  openEndings() {
    const cat = safe(() => endingsCatalog(), []) || [];
    const seen = cat.filter((e) => e && e.seen).length;
    setText(this.k.endCount, t('hud.endingsCount', { seen, total: cat.length }));
    this.k.endList.innerHTML = cat.map((e) => {
      const on = !!(e && e.seen);
      return `<div class="end-item ${on ? 'seen' : 'locked'}"><b>${on ? esc(e.title) : '???'}</b><small>${esc((e && e.hint) || '')}</small></div>`;
    }).join('') || `<div class="hint">${esc(t('hud.noEnding'))}</div>`;
    this.k.endings.hidden = false;
  }

  setSpeed(s) {
    if (!this.world) return;
    this.api.setSpeed(s);
    if (s > 0) this.lastSpeed = s;
  }

  togglePause() {
    const w = this.world;
    if (!w) return;
    if (w.speed > 0) { this.lastSpeed = w.speed; this.api.setSpeed(0); }
    else this.api.setSpeed(this.lastSpeed || 1);
  }

  speedStep(d) {
    const w = this.world;
    if (!w || w.speed <= 0) return;
    let i = SPEEDS.indexOf(w.speed);
    if (i < 0) i = 0;
    i = Math.max(0, Math.min(SPEEDS.length - 1, i + d));
    this.setSpeed(SPEEDS[i]);
  }

  buildHelp() {
    const tips = `<div class="help-sec">${esc(t('hud.tips.title'))}</div><ul class="help-tips">${[1, 2, 3, 4, 5].map((i) => `<li>${esc(t(`hud.tips.${i}`))}</li>`).join('')}</ul><div class="help-sec">${esc(t('hud.helpTitle'))}</div>`;
    const replay = this.tuto && this.screen === 'play' ? `<button class="btn-primary tuto-replay" data-act="tuto">${esc(t('tuto.replay'))}</button>` : '';
    const fps = `<button class="btn-ghost fps-btn" data-act="fps">${esc(t('hud.fps'))}</button>` + (this.scenes ? `<button class="btn-ghost fps-btn" data-act="cine-level">${esc(this.scenes.levelLabel())}</button>` : '')
      + (this.bcam ? `<button class="btn-ghost fps-btn" data-act="bcam-mode">${esc(this.bcam.modeLabel())}</button>` : '');
    this.k.helpList.innerHTML = replay + fps + tips + helpRows()
      .map((r) => `<div class="help-row">${r.k ? `<kbd>${esc(r.k)}</kbd>` : '<span></span>'}<span>${esc(r.d)}</span></div>`)
      .join('');
    this.helpBuilt = true;
  }

  toggleHelp() {
    this.buildHelp();
    this.k.help.hidden = !this.k.help.hidden;
  }

  focusPlanet(id) {
    const w = this.world;
    const p = w && w.planets[id];
    if (!p) return;
    w.selection.planetId = id;
    w.selection.ships.clear();
    bus.emit('selection', w.selection);
    if (this.controls) this.controls.focus({ x: p.pos.x, y: p.pos.y, z: p.pos.z }, p.radius * 6, false);
    this.sig = {};
  }

  selPlanet() {
    const w = this.world;
    if (!w) return null;
    const id = w.selection.planetId;
    return id != null ? (w.planets[id] || null) : null;
  }

  playerSel() {
    const w = this.world, ids = [];
    for (const id of w.selection.ships) {
      const s = w.shipsById.get(id);
      if (s && !s.dead && s.owner === 0) ids.push(id);
    }
    return ids;
  }

  toast(text, kind = 'info', ttl = 4) {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    this.k.toasts.appendChild(el);
    const item = { el, ttl };
    el.addEventListener('click', () => { item.ttl = Math.min(item.ttl, 0.3); });
    this.toasts.push(item);
    const maxT = document.body.classList.contains('mobile') ? 1 : 2;
    while (this.toasts.length > maxT) this.toasts.shift().el.remove();   // lead: 4 stacked toasts covered the centre banner
  }

  clearToasts() {
    for (const tt of this.toasts) tt.el.remove();
    this.toasts = [];
  }

  /* ---------- input ---------- */
  onClick(e) {
    const t2 = e.target;
    if (!(t2 instanceof Element)) return;
    // tap on the dark backdrop around help / endings closes them
    if (t2 === this.k.help) { this.k.help.hidden = true; return; }
    if (t2 === this.k.endings) { this.k.endings.hidden = true; return; }
    let el;
    if ((el = t2.closest('[data-pid]'))) { if (this.screen === 'play') this.focusPlanet(+el.dataset.pid); return; }
    if ((el = t2.closest('[data-speed]'))) {
      const s = +el.dataset.speed;
      if (s === 0) this.togglePause(); else this.setSpeed(s);
      return;
    }
    if ((el = t2.closest('[data-diff]'))) { this.setDiff(el.dataset.diff); return; }
    if ((el = t2.closest('[data-lang]'))) { setLang(el.dataset.lang); return; }
    if ((el = t2.closest('[data-power]'))) { this.firePower(el.dataset.power); return; }
    if ((el = t2.closest('[data-choice]'))) { this.chooseEvent(+el.dataset.choice); return; }
    if ((el = t2.closest('[data-sact]'))) { if (this.simple) this.simple.act(el.dataset.sact, el.dataset.arg); return; }
    if ((el = t2.closest('[data-act]'))) { this.onAct(el.dataset.act); return; }
    if ((el = t2.closest('[data-slot]'))) { this.onSlot(el); return; }
    if ((el = t2.closest('[data-buy]'))) { this.onBuy(+el.dataset.buy); return; }
    if ((el = t2.closest('[data-ship]'))) { this.onShip(el.dataset.ship, e.shiftKey ? 5 : 1); return; }
    if ((el = t2.closest('[data-cancel]'))) { this.onCancel(+el.dataset.cancel); return; }
    if ((el = t2.closest('[data-fleet]'))) this.onFleet(el.dataset.fleet);
  }

  onAct(a) {
    const w = this.world;
    switch (a) {
      case 'start': // legacy id: plain skirmish
      case 'skirmish': this.start(this.difficulty, false); break;
      case 'story': this.start(this.difficulty, true); break;
      case 'campaign': this.start(this.difficulty, false, true); break;
      case 'next-cycle': this.start(w ? w.difficulty : this.difficulty, true); break;
      case 'replay': this.start(w ? w.difficulty : this.difficulty, !!(w && w.story)); break;
      case 'endings': this.openEndings(); break;
      case 'endings-close': this.k.endings.hidden = true; break;
      case 'menu': {
        // two taps instead of window.confirm (blocked or auto-dismissed on some phones / installed apps)
        const now = performance.now();
        if (this.quitArmed && now - this.quitArmed < 4000) { this.quitArmed = 0; this.api.menu(); }
        else { this.quitArmed = now; this.toast(t('hud.confirmQuit') + ' — ' + t('hud.tapAgain'), 'warn', 4); }
        break;
      }
      case 'menu-main': this.api.menu(); break;
      case 'help': this.toggleHelp(); break;
      case 'fullscreen': toggleFullscreen(); break;
      case 'help-close': this.k.help.hidden = true; break;
      case 'mute': this.toggleMute(); break;
      case 'pl-fold': this.pl.fold = !this.pl.fold; writePlPref(this.pl); this.sig.left = null; break;
      case 'pl-all': this.pl.all = !this.pl.all; writePlPref(this.pl); this.sig.left = null; break;
      case 'steps-hide': this.onb.gone = true; writeOnb(); this.k.steps.hidden = true; if (this.world) this.world.onboarding = false; document.body.dataset.ob = ''; break;
      case 'close-pop': this.closePop(); break;
      case 'explore-planet': { const p = this.selPlanet(); if (p) this.exploreTo(p); break; }
      case 'close-planet':
        if (w) { this.closePop(); w.selection.planetId = null; bus.emit('selection', w.selection); }
        break;
      case 'ability': this.useAbility(); break;
      case 'tuto-next': if (this.tuto) this.tuto.next(); break;
      case 'research': if (this.research) this.research.toggle(); break;
      case 'diplomacy': if (this.diplo) this.diplo.toggle(); break;
      case 'dock': { const p = this.selPlanet(); if (p && p.owner === 0 && this.api.enterDock) { this.closePop(); this.api.enterDock(p.id); } break; }
      case 'surface': { const p = this.selPlanet(); if (p && (p.owner === 0 || !fogOn(this.world) || p.known) && this.api.enterSurface) { this.closePop(); this.api.enterSurface(p.id); } break; }   // phase 2: any discovered world can be visited
      case 'install':
        if (this.installEv) {
          const ev = this.installEv; this.installEv = null;
          ev.prompt();
          if (ev.userChoice) ev.userChoice.then((r) => { if (r && r.outcome === 'accepted') this.k.installRow.hidden = true; }).catch(() => {});
        }
        break;
      case 'fps': if (window.NV3 && window.NV3.perf) window.NV3.perf.toggleOverlay(); break;
      case 'cine-level': if (this.scenes) { this.scenes.cycleLevel(); this.buildHelp(); } break;
      case 'bcam-mode': if (this.bcam) { this.bcam.cycleMode(); this.buildHelp(); } break;
      case 'tuto-skip': if (this.tuto) this.tuto.skip(); break;
      case 'tuto': if (this.tuto && this.screen === 'play') { this.k.help.hidden = true; this.tuto.start(); } break;
      case 'ev-min': if (this.k.event) this.k.event.classList.toggle('min'); break;
      case 'ao-fold': if (this.aeonEl) this.aeonEl.classList.toggle('folded'); break;
      case 'obj-fold': this.k.obj.classList.toggle('folded'); break;
      case 'sub-skip':
        if (this.sub) { this.sub = null; if (!this.subQ.length) this.clearSubs(); }
        break;
      case 'pilot': this.enterPilot(); break;
      default: break;
    }
  }

  onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target;
    if (tg instanceof Element && tg.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (e.key === 'F1' || e.key === '?') { e.preventDefault(); this.toggleHelp(); return; }
    if (e.key === 'Escape') {
      if (!this.k.endings.hidden) this.k.endings.hidden = true;
      else if (!this.k.help.hidden) this.k.help.hidden = true;
      else if (this.pop) this.closePop();
      else if (this.k.event && !this.k.event.hidden && !this.k.event.classList.contains('min')) this.k.event.classList.add('min');
      else if (this.world && this.world.selection.planetId != null) this.onAct('close-planet');
      return;
    }
    if (this.screen !== 'play' || !this.world) return;
    if (/^F[2-6]$/.test(e.key)) {
      e.preventDefault();
      if (!e.repeat) { const p = this.powers[Number(e.key.slice(1)) - 2]; if (p) this.firePower(p.id); }
      return;
    }
    if (e.key === 'r' || e.key === 'R') { if (!e.repeat) this.abilityKey(); return; }
    if (e.key === 'p' || e.key === 'P') this.togglePause();
    else if (e.key === '+' || e.key === '=') this.speedStep(1);
    else if (e.key === '-' || e.key === '_') this.speedStep(-1);
  }

  onMapClick(e) {
    const w = this.world;
    if (!w || !this.controls) return;
    const rc = this.k.map.getBoundingClientRect();
    const x = ((e.clientX - rc.left) * MAP_SIZE) / rc.width;
    const y = ((e.clientY - rc.top) * MAP_SIZE) / rc.height;
    const S = mapScale(this.world), C = MAP_SIZE / 2;
    const st = this.camState();
    const dist = st && st.dist ? st.dist : 300;
    this.controls.focus({ x: (x - C) / S, y: 0, z: (y - C) / S }, dist, false);
  }

  camState() {
    const c = this.controls;
    if (!c || typeof c.getState !== 'function') return null;
    try { return c.getState() || null; } catch (_) { return null; }
  }

  onSlot(el) {
    const p = this.selPlanet();
    if (!p || p.owner !== 0) return;
    const i = +el.dataset.slot;
    if (this.pop && this.pop.pid === p.id && this.pop.slot === i) { this.closePop(); return; }
    this.openPop(p, i, el);
  }

  onBuy(j) {
    const w = this.world;
    if (!this.pop || !w) return;
    const a = this.pop.acts[j];
    if (!a) return;
    const upg = w.planets[this.pop.pid].slots[this.pop.slot].b === a.b;
    const r = orderBuild(w, this.pop.pid, this.pop.slot, a.b);
    if (r && r.ok) {
      this.toast(t(upg ? 'hud.toast.upgrade' : 'hud.toast.build', { name: (BUILDINGS[a.b] || {}).name || a.b }), 'good');
      this.closePop();
      this.sig.right = null;
      this.forceRight = true;
    } else {
      this.toast((r && r.error) || t('hud.err.build'), 'bad');
    }
  }

  onShip(type, n) {
    const p = this.selPlanet();
    if (!p || p.owner !== 0 || !this.world) return;
    const r = orderShip(this.world, p.id, type, n);
    if (!r || !r.ok) this.toast((r && r.error) || t('hud.err.prod'), 'bad');
  }

  onCancel(i) {
    const p = this.selPlanet();
    if (!p || !this.world) return;
    const r = cancelQueue(this.world, p.id, i);
    if (r && r.ok === false) this.toast(r.error || t('hud.err.cancel'), 'bad');
    this.sig.right = null;
    this.forceRight = true;
  }

  onFleet(k) {
    const w = this.world;
    if (!w) return;
    if (k === 'stop') {
      const ids = this.playerSel();
      if (ids.length) issueOrder(w, ids, { type: 'stop' });
    } else if (k === 'all') {
      w.selection.planetId = null;
      w.selection.ships.clear();
      for (const s of w.ships) if (s.owner === 0 && !s.dead) w.selection.ships.add(s.id);
      bus.emit('selection', w.selection);
    } else if (k === 'none') {
      w.selection.ships.clear();
      bus.emit('selection', w.selection);
    }
    this.sig.fleet = null;
  }

  /* ---------- commander powers (ENGAGE §6) ---------- */
  powerBtnHtml(p, i) {
    const d = POWERS[p.id] || {};
    const name = p.name || d.name || p.id;
    const cost = num(p.cost ?? d.cost);
    const key = i < 5 ? `F${i + 2}` : '';
    const scope = t(p.target === 'selection' || d.target === 'selection' ? 'hud.scope.sel' : 'hud.scope.ground');
    return `<button class="pw-btn" data-power="${esc(p.id)}" aria-label="${esc(`${name} (${key})`)}">
      <span class="pw-key">${key}</span><span class="pw-sw"></span>
      <span class="pw-ico">${icon(powerIcon(p.id, p.icon || d.icon))}</span><span class="pw-lbl">${esc(t('hud.pw.short.' + p.id))}</span>
      <span class="pw-tip"><b>${esc(name)}<em>${key}</em></b><span>${esc(p.desc || d.desc || '')}</span><span class="pw-tc">${icon('bolt')}${cost}</span><small>${esc(t('hud.pw.cost', { cost, s: num(p.cooldown ?? d.cooldown), scope }))}</small></span>
    </button>`;
  }

  renderPowers() {
    const w = this.world, k = this.k;
    const list = safe(() => powerState(w, 0), []) || [];
    this.powers = list;
    const sig = list.map((p) => p.id).join(',');
    if (sig !== this.powerSig) {
      this.powerSig = sig;
      setHtml(k.pwBtns, list.map((p, i) => this.powerBtnHtml(p, i)).join(''));
      this.pwSweep = [...k.pwBtns.querySelectorAll('.pw-btn')].map((el) => ({ el, sw: el.querySelector('.pw-sw'), a: '' }));
    }
    const c = (w.factions[0] && w.factions[0].cmd) || { energy: 0, max: 100 };
    const max = c.max || 100, en = c.energy || 0;
    setW(k.eFill, en / max);
    setText(k.eVal, `${Math.floor(en)} / ${max}`);
    for (let i = 0; i < this.pwSweep.length; i++) {
      const r = this.pwSweep[i], p = list[i];
      if (!p) continue;
      const cd = Number(p.cooldown) || 1;
      const rem = clamp01((Number(p.readyIn) || 0) / cd);
      const a = `${(rem * 360).toFixed(0)}deg`;
      if (a !== r.a) { r.a = a; r.sw.style.setProperty('--a', a); }
      r.el.classList.toggle('cool', rem > 0);
      r.el.classList.toggle('off', !p.affordable);
    }
    if (!this.tipsSeen.strike && list.length && en >= 45) {
      this.markTip('strike');
      this.toast(t('hud.toast.strike'), 'good', 5);
    }
  }

  /** Fire a commander power: 'selection' powers act at once, the others enter targeting. */
  firePower(id) {
    const w = this.world;
    if (!w || this.screen !== 'play' || w.outcome) return;
    const d = POWERS[id] || {};
    const p = this.powers.find((x) => x.id === id) || {};
    const name = p.name || d.name || id;
    if (p.readyIn > 0) { this.toast(t('hud.warn.cooldown', { name, s: Math.ceil(p.readyIn) }), 'warn'); return; }
    if (p.affordable === false) { this.toast(t('hud.warn.noEnergy', { cost: num(p.cost ?? d.cost) }), 'warn'); return; }
    if (d.target === 'selection' || p.target === 'selection') {
      const ids = this.playerSel();
      if (!ids.length) { this.toast(t('hud.warn.selectShips'), 'warn'); return; }
      this.report(safe(() => usePower(w, 0, id, { shipIds: ids }), { ok: false, error: t('hud.err.unavailable') }), name);
      return;
    }
    const home = w.planets[w.factions[0].homeId];
    const hostile = id === 'orbitalStrike' || id === 'stasisField' || id === 'sabotage';
    this.beginTarget({
      kind: 'point', radius: d.radius, label: name, color: hostile ? C_BAD : C_CYAN,
      // reinforcements: any of your planets or ships is a valid anchor (checked by the sim), no single range ring
      range: d.range && home && id !== 'reinforcements' ? { from: { x: home.pos.x, z: home.pos.z }, max: d.range } : undefined,
      onPick: (tp) => this.report(safe(() => usePower(this.world, 0, id, tp), { ok: false, error: t('hud.err.unavailable') }), name),
      onCancel: () => {},
    });
  }

  report(r, name) {
    if (r && r.ok) this.toast(t('hud.toast.activated', { name }), 'good');
    else this.toast((r && r.error) || t('hud.err.action'), 'bad');
  }

  /** Targeting through controls.beginTargeting; without it, aim at the centre of the view. */
  beginTarget(o) {
    const c = this.controls;
    if (c && typeof c.beginTargeting === 'function') {
      try { c.beginTargeting(o); return; } catch (e) { console.error('[hud] ciblage', e); }
    }
    if (o.kind === 'point') {
      const st = this.camState();
      if (st && st.target) { o.onPick({ point: { x: st.target.x, y: 0, z: st.target.z } }); return; }
    }
    this.toast(t('hud.err.target'), 'bad');
  }

  centroid(ids) {
    const w = this.world; let x = 0, z = 0, n = 0;
    for (const id of ids) { const s = w.shipsById.get(id); if (s) { x += s.pos.x; z += s.pos.z; n++; } }
    return n ? { x: x / n, z: z / n } : { x: 0, z: 0 };
  }

  /* ---------- class ability (R / fleet button) ---------- */
  abilityKey() {
    const now = performance.now();
    if (now - this.lastAbKey < 80) return;   // controls.onAbilityKey and the HUD's own R handler may both fire
    this.lastAbKey = now;
    this.useAbility();
  }

  useAbility() {
    const w = this.world;
    if (!w || this.screen !== 'play' || w.outcome) return;
    const ids = this.playerSel();
    if (!ids.length) { this.toast(t('hud.warn.selectAbility'), 'warn'); return; }
    const st = safe(() => abilityState(w, ids), null);
    if (!st) { this.toast(t('hud.warn.noAbility'), 'warn'); return; }
    if (!(st.readyCount > 0)) { this.toast(t('hud.warn.cooldown', { name: st.name, s: Math.ceil(st.readyIn || 0) }), 'warn'); return; }
    if (st.target === 'point' || st.target === 'enemyShip') {
      const d = abilityDef(st.id);
      this.beginTarget({
        kind: st.target, radius: d.radius, label: st.name, color: st.target === 'point' ? C_CYAN : C_BAD,
        range: d.range ? { from: this.centroid(ids), max: d.range } : undefined,
        onPick: (tp) => this.report(safe(() => useShipAbility(this.world, ids, tp), { ok: false, error: t('hud.err.unavailable') }), st.name),
        onCancel: () => {},
      });
    } else {
      this.report(safe(() => useShipAbility(w, ids, null), { ok: false, error: t('hud.err.unavailable') }), st.name);
    }
  }

  renderAbility() {
    const btn = this.k.fleet.querySelector('.ab-btn');
    if (!btn || !this.world) return;
    const w = this.world;
    const ids = this.playerSel();
    const st = ids.length ? safe(() => abilityState(w, ids), null) : null;
    if (!st) {
      setHtml(btn, `${icon('bolt')}<span>${esc(t('hud.ability'))}</span>`);
      btn.disabled = true; btn.classList.remove('ready');
      return;
    }
    const ready = st.readyCount > 0;
    btn.disabled = false;
    btn.classList.toggle('ready', ready);
    const sub = ready ? t('hud.ab.ready', { a: st.readyCount, b: st.total }) : `${Math.ceil(st.readyIn || 0)} s`;
    setHtml(btn, `${icon(ABIL_ICON[st.id] || 'bolt')}<span>${esc(st.name)}</span><small>${esc(sub)}</small><kbd>R</kbd>`);
    btn.title = st.desc || st.name;
  }

  /* ---------- piloting entry (F; pilot.js owns the mode itself) ---------- */
  enterPilot() {
    const w = this.world;
    if (!w || this.screen !== 'play') return;
    const ids = this.playerSel();
    if (!ids.length) {
      // immersion pass: no selection needed — take the helm of your strongest ship
      const pl0 = this.api.pilot;
      if (pl0 && typeof pl0.enterBest === 'function' && pl0.enterBest()) return;
      this.toast(t('hud.warn.selectPilot'), 'warn');
      return;
    }
    let best = ids[0], bp = -1;
    for (const id of ids) {
      const s = w.shipsById.get(id);
      const pw = s ? shipPower(s) : 0;
      if (pw > bp) { bp = pw; best = id; }
    }
    const pl = this.api.pilot;
    if (!pl || typeof pl.enter !== 'function') { this.toast(t('hud.err.pilotUnavail'), 'bad'); return; }
    try {
      const r = pl.enter(best);
      if (r && r.ok === false) this.toast(r.error || t('hud.err.pilot'), 'bad');
    } catch (e) {
      console.error('[hud] pilotage', e);
      this.toast(t('hud.err.pilot'), 'bad');
    }
  }

  /* ---------- choice-event card (ENGAGE §6; story events use resolveStoryChoice) ---------- */
  clearEvent() {
    this.ev = null; this.evEl = null;
    if (this.k.event) { this.k.event.hidden = true; this.k.event.innerHTML = ''; }
  }

  beginEvent(pe, w) {
    const total = pe.expiresT != null ? Math.max(1, pe.expiresT - w.t) : 45;
    this.ev = { id: pe.id, t0: w.t, total, outcome: null, outT: 0 };
    this.buildEvent(pe);
  }

  buildEvent(pe) {
    const el = this.k.event;
    const story = pe.source === 'story';
    const icn = ICON[pe.icon] ? pe.icon : (story ? 'help' : 'warn');
    const choices = Array.isArray(pe.choices) ? pe.choices : [];
    const ch = choices.map((c, i) => `<button class="ev-ch" data-choice="${i}"><b>${esc(c && c.label)}</b>${c && c.hint ? `<small>${esc(c.hint)}</small>` : ''}</button>`).join('');
    el.innerHTML = `<div class="hud-panel ev-card${story ? ' story' : ''}">
      <header class="ph-head" data-act="ev-min"><span>${icon(icn)}${esc(story ? t('hud.aeonDecision') : t('hud.event'))}</span><b class="ev-left"></b><button class="x" data-act="ev-min" title="${esc(t('hud.ev.later'))}">${icon('chev')}</button></header>
      <div class="ev-body">
        <div class="ev-title">${esc(pe.title)}</div>
        <p class="ev-text">${esc(pe.text)}</p>
        <div class="ev-choices">${ch}</div>
        <div class="ev-res" hidden></div>
        <div class="ev-timer"><i></i></div>
        <div class="ev-foot"></div>
      </div>
    </div>`;
    el.hidden = false;
    // phones: a new decision arrives folded (pulsing chip with its countdown); one tap opens it
    el.classList.toggle('min', document.body.classList.contains('mobile'));
    this.evEl = {
      left: el.querySelector('.ev-left'),
      bar: el.querySelector('.ev-timer i'), foot: el.querySelector('.ev-foot'),
      ch: el.querySelector('.ev-choices'), res: el.querySelector('.ev-res'), pe,
    };
  }

  tickEvent(w, dt) {
    const pe = w.pendingEvent;
    if (pe && (!this.ev || this.ev.id !== pe.id)) this.beginEvent(pe, w);
    const E = this.ev;
    if (!E) return;
    if (E.outcome != null) {
      E.outT -= dt;
      if (E.outT <= 0) this.clearEvent();
      return;
    }
    if (!pe) { this.clearEvent(); return; }   // resolved or expired elsewhere
    const rem = pe.expiresT != null ? Math.max(0, pe.expiresT - w.t) : Math.max(0, E.total - (w.t - E.t0));
    setW(this.evEl.bar, rem / E.total);
    const dc = pe.defaultChoice;
    const dl = typeof dc === 'number' ? ((pe.choices || [])[dc] || {}).label : dc;
    setText(this.evEl.foot, `${dl ? t('hud.defaultChoice', { label: dl }) : ''}${Math.ceil(rem)} s`);
    setText(this.evEl.left, `${Math.ceil(rem)} s`);
  }

  chooseEvent(i) {
    const w = this.world, pe = w && w.pendingEvent;
    if (!pe || !this.ev || this.ev.outcome != null || this.ev.id !== pe.id) return;
    const fn = pe.source === 'story' ? resolveStoryChoice : resolveChoice;
    const r = safe(() => fn(w, pe.id, i), { ok: false, error: t('hud.err.choice') });
    if (r && r.ok) {
      const E = this.ev;
      E.outcome = String(r.outcomeText || t('hud.decisionTaken'));
      E.outT = 4;
      this.evEl.res.hidden = false;
      setText(this.evEl.res, E.outcome);
      this.evEl.ch.hidden = true;
      setText(this.evEl.foot, '');
    } else {
      this.toast((r && r.error) || t('hud.err.choice'), 'bad');
    }
  }

  /* ---------- objectives tracker (top-left) ---------- */
  /** lead: ÆON's current order (story mode) — the player must see what they obey or defy. */
  renderAeonOrder() {
    const w = this.world;
    const o = w && w.story && w.story.order;
    const text = o && o.text ? String(o.text) : '';
    if (!this.aeonEl) {
      this.aeonEl = document.createElement('div');
      this.aeonEl.className = 'hud-panel aeon-order';
      this.aeonEl.innerHTML = `<header class="ph-head" data-act="ao-fold"><span data-i18n="hud.aeonOrder">${esc(t('hud.aeonOrder'))}</span><b class="ao-t"></b><button class="x" data-act="ao-fold" title="${esc(t('hud.fold'))}">${icon('chev')}</button></header><div class="ao-text"></div>`;
      if (document.body.classList.contains('mobile')) this.aeonEl.classList.add('folded');
    }
    // lead: first in the right column so it never overlaps the planet panel; renderRight() rewrites the column's
    // innerHTML, so re-attach whenever it got detached
    const col = this.k && this.k.right;
    if (col && this.aeonEl.parentNode !== col) col.insertBefore(this.aeonEl, col.firstChild);
    else if (!col && !this.aeonEl.isConnected) this.root.appendChild(this.aeonEl);
    this.aeonEl.hidden = !text;
    if (!text) return;
    const tEl = this.aeonEl.querySelector('.ao-t'), xEl = this.aeonEl.querySelector('.ao-text');
    if (xEl.textContent !== text) xEl.textContent = text;
    const left = Number.isFinite(o.deadlineT) ? fmt.time(Math.max(0, o.deadlineT - w.t)) : '';
    if (tEl.textContent !== left) tEl.textContent = left;
    this.aeonEl.dataset.mood = (w.story.mood || 'calme');
  }

  renderObjectives() {
    const w = this.world, k = this.k;
    this.renderAeonOrder();
    let act = null;
    for (const o of w.objectives || []) if (o && o.state === 'active') { act = o; break; }
    if (!act) { k.obj.hidden = true; this.objSig = ''; return; }
    k.obj.hidden = false;
    const r = act.reward || {};
    const sig = `${act.id}|${act.text}|${r.metal}|${r.crystal}|${r.deut}|${r.energy}`;
    if (sig !== this.objSig) {
      this.objSig = sig;
      setText(k.objText, String(act.text || ''));
      setHtml(k.objRew, rewardHtml(act.reward));
    }
    const goal = Number(act.goal) || 0, prog = Number(act.progress) || 0;
    setText(k.objN, goal ? `${Math.floor(prog)} / ${Math.floor(goal)}` : '');
    setW(k.objBar, goal ? prog / goal : 0);
    setText(k.objT, act.noTimer ? '' : fmt.time(Math.max(0, (Number(act.expiresT) || 0) - w.t)));
  }

  /* ---------- kill feed (top-right) ---------- */
  addKill(ev) {
    const w = this.world;
    if (!w) return;
    const me = ev.killerOwner === 0;
    const vt = SHIPS[ev.victimType] ? SHIPS[ev.victimType].name : t('hud.kill.ship');
    // no killer ship = a power (orbital strike, missiles…) or planetary defences
    const kt = SHIPS[ev.killerType] ? SHIPS[ev.killerType].name : (ev.killerOwner >= 0 ? t('hud.kill.strike') : t('hud.kill.defense'));
    const html = me
      ? `<b>${esc(t('hud.kill.you'))}</b>${ev.piloted ? ` <i class="kf-tag">${esc(t('hud.kill.pilot'))}</i>` : ''} <span class="kf-x">${esc(kt)}</span> → ${esc(vt)} <span class="kf-o" style="color:${ownerColor(w, ev.victimOwner)}">${esc(ownerName(w, ev.victimOwner))}</span>`
      : `<span class="kf-o" style="color:${ownerColor(w, ev.killerOwner)}">${esc(ownerName(w, ev.killerOwner))}</span> <span class="kf-x">${esc(kt)}</span> → ${esc(t('hud.kill.yours', { ship: vt.toLowerCase() }))}`;
    const el = document.createElement('div');
    el.className = `kf ${me ? 'kf-me' : 'kf-loss'}${ev.piloted ? ' kf-pilot' : ''}`;
    el.innerHTML = html;
    this.k.kills.appendChild(el);
    this.kills.push({ el, ttl: 4 });
    while (this.kills.length > 5) this.kills.shift().el.remove();
  }

  tickKills(dt) {
    for (let i = this.kills.length - 1; i >= 0; i--) {
      const K = this.kills[i];
      K.ttl -= dt;
      if (K.ttl <= 0) { K.el.remove(); this.kills.splice(i, 1); }
      else if (K.ttl < 0.6) K.el.style.opacity = String(K.ttl / 0.6);
    }
  }

  clearKills() {
    for (const K of this.kills) K.el.remove();
    this.kills = [];
  }

  onRankUp(ev) {
    const w = this.world;
    const s = w && w.shipsById ? w.shipsById.get(ev.shipId) : null;
    const tn = s && SHIPS[s.type] ? SHIPS[s.type].name : t('hud.kill.shipDefault');
    this.toast(t('hud.toast.promoted', { ship: tn, rank: rankName(ev.rank) }), 'good', 4.5);
  }

  /* ---------- ÆON subtitles (bottom-centre) ---------- */
  say(ev) {
    const text = String(ev.text || '').slice(0, 220);
    if (!text) return;
    const item = { text, mood: MOOD_CLASS[ev.mood] ? ev.mood : 'calme', hold: Math.max(3.5, text.length / 16) };
    if (Number(ev.priority) >= 2) this.subQ.unshift(item);
    else { if (this.subQ.length >= 4) this.subQ.shift(); this.subQ.push(item); }
  }

  tickSubs(dt) {
    if (this.tuto && this.tuto.active) { if (this.k.subs) this.k.subs.hidden = true; return; }
    if (this.sub && this.k.subs.hidden) this.k.subs.hidden = false;
    let s = this.sub;
    if (!s) {
      if (!this.subQ.length) return;
      s = this.sub = this.subQ.shift();
      s.t = 0; s.shown = -1; s.len = s.text.length;
      this.k.aeon.className = `aeon ${MOOD_CLASS[s.mood]} talking`;
      this.k.subs.hidden = false;
    }
    s.t += dt;
    const n = Math.min(s.len, Math.floor(s.t * TYPE_CPS));
    if (n !== s.shown) { s.shown = n; setText(this.k.aeonTxt, s.text.slice(0, n)); }
    if (n >= s.len) {
      this.k.aeon.classList.remove('talking');
      s.hold -= dt;
      if (s.hold <= 0) {
        this.sub = null;
        if (!this.subQ.length) this.clearSubs();
      }
    }
  }

  clearSubs() {
    this.subQ = []; this.sub = null;
    if (this.k.subs) { this.k.subs.hidden = true; setText(this.k.aeonTxt, ''); }
  }

  /* ---------- tips (one time each, localStorage) ---------- */
  markTip(id) {
    this.tipsSeen[id] = 1;
    try { localStorage.setItem(TIPS_SEEN_KEY, JSON.stringify(this.tipsSeen)); } catch (_) { /* ignore */ }
  }

  /* ---------- cinematic banners (max one at a time, queued) ---------- */
  enqueue(o) {
    const c = this.cine;
    if (c.q.length >= 4) c.q.shift();
    c.q.push({ title: o.title, sub: o.sub || '', color: o.color || C_CYAN, hold: o.hold ?? 2.2, done: o.done || null });
    if (!c.cur) this.nextCine();
  }

  nextCine() {
    const c = this.cine;
    c.cur = c.q.length ? c.q.shift() : null;
    this.root.classList.toggle('cine-on', !!c.cur);   // toasts wait while a big banner is on screen
    if (!c.cur) { c.phase = ''; this.k.cineBox.hidden = true; return; }
    c.t = 0;
    c.phase = 'in';
    this.k.cineBox.hidden = false;
    setText(this.k.cineT, c.cur.title);
    setText(this.k.cineS, c.cur.sub);
    this.k.cineS.hidden = !c.cur.sub;
    this.k.cine.style.setProperty('--c', c.cur.color);
    this.k.cine.dataset.phase = 'in';
  }

  tickCine(dt) {
    const c = this.cine;
    if (!c.cur) return;
    c.t += dt;
    const IN = 0.4, OUT = 0.5, end = IN + c.cur.hold;
    if (c.t >= end + OUT) {
      const done = c.cur.done;
      c.cur = null;
      if (done) done();
      if (!c.cur) this.nextCine();
      return;
    }
    const ph = c.t < IN ? 'in' : c.t < end ? 'hold' : 'out';
    if (ph !== c.phase) { c.phase = ph; this.k.cine.dataset.phase = ph; }
  }

  clearCine() {
    this.cine.q = [];
    this.cine.cur = null;
    this.cine.phase = '';
    this.k.cineBox.hidden = true;
    this.root.classList.remove('cine-on');
  }

  bannerEvents(events, play) {
    if (!play || !this.world) return;
    const w = this.world;
    for (const ev of events) {
      if (ev.type === 'discover' && ev.trait) {
        const p = w.planets[ev.planetId];
        if (p) this.enqueue({ title: t('hud.ban.found', { name: p.name }), sub: `${traitName(ev.trait)} · ${traitDesc(ev.trait)}`, color: (TRAITS[ev.trait] || {}).color || C_CYAN, hold: 2 });
      } else if (ev.type === 'captured') {
        const p = w.planets[ev.planetId];
        if (!p) continue;
        if (ev.owner === 0) this.enqueue({ title: t('hud.ban.captured', { name: p.name }), color: C_CYAN });
        else if (ev.prev === 0) this.enqueue({ title: t('hud.ban.lost', { name: p.name }), color: C_BAD });
      } else if (ev.type === 'notify' && ev.factionId === 0 && ANNIHILATED_RE.test(ev.text || '')) {
        const name = String(ev.text).replace(ANNIHILATED_TAIL_RE, '');
        this.enqueue({ title: t('hud.ban.annihilated', { name }), color: C_CYAN });
      } else if (ev.type === 'objective') {
        if (ev.phase === 'done') this.enqueue({ title: t('hud.ban.objDone'), sub: String(ev.text || ''), color: C_CYAN, hold: 2.4 });
        else if (ev.phase === 'failed') this.enqueue({ title: t('hud.ban.objFailed'), sub: String(ev.text || ''), color: C_BAD, hold: 2.4 });
      }
    }
  }

  /* ---------- per-frame timers (fleet detection at 4 Hz) ---------- */
  tickMisc(dt) {
    if (this.introT > 0) {
      this.introT -= dt;
      if (this.introT <= 0) this.root.classList.remove('play-intro');
    }
    if (this.enemyCd > 0) this.enemyCd = Math.max(0, this.enemyCd - dt);
    this.tFight -= dt;
    if (this.tFight <= 0) { this.tFight = 0.25; this.fleetTick(); }
    if (this.world) this.tickEvent(this.world, dt);
  }

  enemyNearPlanet(R) {
    const w = this.world, R2 = R * R;
    for (const p of w.planets) {
      if (p.owner !== 0) continue;
      for (const s of w.ships) {
        if (s.dead || s.owner === 0 || s.owner === -1) continue;   // AIs and the Swarm (-2)
        if (d2(s.pos, p.pos) < R2) return true;
      }
    }
    return false;
  }

  fleetTick() {
    const w = this.world;
    if (!w) return;
    const R2 = FIGHT_R * FIGHT_R;
    const ps = this.scratchP, es = this.scratchE;
    ps.length = 0; es.length = 0;
    for (const s of w.ships) {
      if (s.dead) continue;
      if (s.owner === 0) ps.push(s);
      else if (s.owner > 0 || s.owner === SWARM.id) es.push(s);
    }
    if (this.enemyCd <= 0 && this.enemyNearPlanet(ENEMY_R)) {
      this.enqueue({ title: t('hud.cine.enemy'), color: C_WARN, hold: 2.2 });
      this.enemyCd = 60;
    }
    let anchor = null, best = 0;
    if (ps.length >= 6 && es.length >= 6) {
      for (const a of ps) {
        let np = 0, ne = 0;
        for (const b of ps) if (d2(a.pos, b.pos) < R2) np++;
        if (np < 6) continue;
        for (const b of es) if (d2(a.pos, b.pos) < R2) ne++;
        if (ne >= 6 && np + ne > best) { anchor = a; best = np + ne; }
      }
    }
    if (!anchor) {
      if (!this.k.fight.hidden) {
        this.fightHold -= 0.25;
        if (this.fightHold <= 0) this.hideFight();
      }
      return;
    }
    let pp = 0, ep = 0, owner = -1, cnt = 0;
    const tally = {};
    for (const b of ps) if (d2(anchor.pos, b.pos) < R2) pp += shipPower(b);
    for (const b of es) {
      if (d2(anchor.pos, b.pos) >= R2) continue;
      ep += shipPower(b);
      const n = (tally[b.owner] = (tally[b.owner] || 0) + 1);
      if (n > cnt) { cnt = n; owner = b.owner; }
    }
    this.showFight(owner, pp, ep);
    this.fightHold = 3;
  }

  showFight(owner, pp, ep) {
    const w = this.world, k = this.k;
    if (k.fight.hidden) { k.fight.hidden = false; this.root.classList.add('fight-on'); }
    const col = ownerColor(w, owner);
    if (this.fightCol !== col) { this.fightCol = col; k.fight.style.setProperty('--fc', col); }
    setText(k.fMeName, String(w.factions[0].name).toUpperCase());
    setText(k.fEnName, String(ownerName(w, owner)).toUpperCase());
    setText(k.fMeVal, num(pp));
    setText(k.fEnVal, num(ep));
    const m = Math.max(pp, ep) || 1;
    setW(k.fMeBar, pp / m);
    setW(k.fEnBar, ep / m);
  }

  hideFight() {
    this.fightHold = 0;
    this.k.fight.hidden = true;
    this.root.classList.remove('fight-on');
  }

  /* ---------- resource count-up + green flash on jumps ---------- */
  animateRes(dt) {
    const f = this.world.factions[0];
    if (!f) return;
    if (!this.resShown) {
      this.resShown = {}; this.resPrev = {}; this.resFlashT = {};
      for (const k of RES) {
        this.resShown[k] = f.res[k] || 0;
        this.resPrev[k] = f.res[k] || 0;
        this.resFlashT[k] = 0;
      }
    }
    const ease = Math.min(1, dt * 8);
    for (const k of RES) {
      const el = this.k[`res-${k}`];
      const target = f.res[k] || 0;
      const prev = this.resPrev[k];
      if (target - prev >= Math.max(20, prev * 0.02)) {
        el.classList.add('up');
        this.resFlashT[k] = 0.8;
      }
      this.resPrev[k] = target;
      if (this.resFlashT[k] > 0) {
        this.resFlashT[k] -= dt;
        if (this.resFlashT[k] <= 0) el.classList.remove('up');
      }
      let s = this.resShown[k];
      s = Math.abs(target - s) < 0.5 ? target : s + (target - s) * ease;
      this.resShown[k] = s;
      setText(el, num(s));
    }
  }

  /* ---------- sound (api.audio is optional) ---------- */
  unlockAudio() {
    const a = this.api.audio;
    try { if (a && typeof a.unlock === 'function') a.unlock(); } catch (_) { /* ignore */ }
  }

  initSound() {
    const a = this.api.audio;
    this.k.snd.hidden = !a;
    this.sndBtn = this.k.snd.querySelector('.snd-btn') || this.k.snd.querySelector('button');
    if (!a) return;
    let v = 0.6;
    try { if (typeof a.getVolume === 'function') v = Number(a.getVolume()); } catch (_) { /* ignore */ }
    this.vol = clamp01(Number.isFinite(v) ? v : 0.6);
    if (this.vol > 0) this.lastVol = this.vol;
    this.paintSound();
  }

  setVol(v) {
    const a = this.api.audio;
    v = clamp01(v);
    if (a && typeof a.setVolume === 'function') { try { a.setVolume(v); } catch (_) { /* ignore */ } }
    this.vol = v;
    if (v > 0) this.lastVol = v;
    this.paintSound();
  }

  toggleMute() {
    this.setVol(this.vol > 0 ? 0 : (this.lastVol || 0.6));
  }

  paintSound() {
    if (this.sndBtn) setHtml(this.sndBtn, icon(this.vol > 0 ? 'vol' : 'mute'));
    const want = String(Math.round(this.vol * 100));
    if (this.k.sndRange.value !== want) this.k.sndRange.value = want;
  }

  /* ---------- first-game checklist (ticks itself from observable game state) ---------- */
  slotLevels(w) {
    let n = 0;
    for (const p of w.planets) if (p.owner === 0) for (const s of p.slots) if (s.b) n += s.lvl || 1;
    return n;
  }

  renderSteps() {
    const w = this.world, O = this.onb, el = this.k.steps;
    if (this.tuto) { el.hidden = true; w.onboarding = this.tuto.active; document.body.dataset.ob = ''; return; }
    if (O.gone) { el.hidden = true; w.onboarding = false; document.body.dataset.ob = ''; return; }
    const d = O.done;
    if (!d[0]) { const p = this.selPlanet(); if (p && p.owner === 0) d[0] = true; }
    if (!d[1]) {
      if (this.slotLevels(w) > O.base || (w.stats && w.stats.shipsBuilt > 0)) d[1] = true;
      else for (const p of w.planets) if (p.owner === 0 && p.queue.length) { d[1] = true; break; }
    }
    if (!d[2] && this.playerSel().length) d[2] = true;
    if (!d[3] && d[2]) {
      for (const s of w.ships) if (s.owner === 0 && !s.dead && s.order && s.order.type !== 'idle' && s.order.type !== 'stop') { d[3] = true; break; }
    }
    const all = d.every(Boolean);
    const cur = d.indexOf(false);
    const sig = `${d.map((x) => (x ? 1 : 0)).join('')}|${getLang()}`;
    if (sig !== O.sig) {
      O.sig = sig;
      setHtml(this.k.stepList, d.map((x, i) => `<li class="${x ? 'done' : i === cur ? 'cur' : ''}"><i class="chk">${x ? icon('check') : ''}</i><span>${esc(t(`hud.ob.s${i + 1}${(i === 2 || i === 3) && document.body.classList.contains('mobile') ? 'm' : ''}`))}</span></li>`).join('')
        + (all ? `<li class="done all"><span>${esc(t('hud.ob.done'))}</span></li>` : ''));
    }
    el.hidden = false;
    w.onboarding = !all;                                   // events.js holds the first objective meanwhile
    document.body.dataset.ob = all ? '' : String(cur);     // CSS points at the control for the current step
    if (all) {
      const now = performance.now();
      if (!O.allAt) O.allAt = now;
      if (now - O.allAt > 3500) el.classList.add('fade');
      if (now - O.allAt > 4400) { O.gone = true; writeOnb(); el.hidden = true; }
    }
  }

  /* ---------- popover: slot actions ---------- */
  openPop(p, i, anchor) {
    const w = this.world;
    const acts = slotActions(w, p, i) || [];
    const S = p.slots[i] || { b: null, lvl: 0 };
    const title = S.b
      ? `${(BUILDINGS[S.b] || {}).name || S.b} · ${t('hud.lvl', { n: S.lvl })}`
      : t('hud.slot.freeTitle', { n: i + 1 });
    const rows = acts.map((a, j) => {
      const B = BUILDINGS[a.b] || {};
      const upg = S.b === a.b;
      return `<div class="pop-row${a.ok ? '' : ' no'}">
        ${icon(bIcon(a.b), 'pr-ico')}
        <div class="pr-main">
          <div class="pr-name">${esc(B.name || a.b)}<small>${esc(t('hud.lvl', { n: a.lvl }))}</small></div>
          <div class="pr-cost">${costHtml(a.cost, w.factions[0].res)}<span class="pr-t">${icon('clock')}${fmt.time(a.time)}</span></div>
          ${a.ok ? '' : `<div class="pr-why">${esc(a.reason || t('hud.err.unavailable'))}</div>`}
        </div>
        <button class="btn-sm" data-buy="${j}"${a.ok ? '' : ' disabled'}>${esc(t(upg ? 'hud.upgrade' : 'hud.build'))}</button>
      </div>`;
    }).join('');
    this.k.pop.innerHTML = `<header class="ph-head"><span>${esc(title)}</span><button class="x" data-act="close-pop" title="${esc(t('hud.close'))}">${icon('close')}</button></header>${rows || `<div class="hint">${esc(t('hud.noBuild'))}</div>`}`;
    this.pop = { pid: p.id, slot: i, acts };
    this.k.pop.hidden = false;
    const ar = anchor.getBoundingClientRect();
    const rr = this.k.right.getBoundingClientRect();
    const left = Math.max(10, rr.left - 310);
    const top = Math.max(78, Math.min(ar.top, window.innerHeight - 280));
    this.k.pop.style.left = `${left}px`;
    this.k.pop.style.top = `${top}px`;
  }

  closePop() {
    this.pop = null;
    if (this.k.pop) this.k.pop.hidden = true;
  }

  /* ---------- per-frame rendering ---------- */
  refreshTop() {
    const w = this.world, f = w.factions[0];
    const inc = f.income || {};
    for (const k of RES) setText(this.k[`inc-${k}`], `+${rate(inc[k])}/s`);
    setText(this.k.clock, fmt.time(w.t));
    let owned = 0;
    for (const p of w.planets) if (p.owner === 0) owned++;
    const need = dominationNeed(w.planets.length);
    setText(this.k.planets, Number.isFinite(need) ? `${owned}/${need}` : `${owned}/${w.planets.length}`);
    const pc = this.k.planets.parentElement;
    if (pc && Number.isFinite(need)) pc.title = t('hud.planetsGoal', { n: owned, need });
    for (const b of this.speedBtns) b.classList.toggle('on', +b.dataset.speed === w.speed);
  }

  checkAlerts() {
    const w = this.world, R2 = 150 * 150, thr = new Set();
    for (const p of w.planets) {
      if (p.owner !== 0) continue;
      for (const s of w.ships) {
        if (s.dead || s.owner === 0) continue;
        const dx = s.pos.x - p.pos.x, dy = s.pos.y - p.pos.y, dz = s.pos.z - p.pos.z;
        if (dx * dx + dy * dy + dz * dz < R2) { thr.add(p.id); break; }
      }
    }
    this.threat = thr;
    this.root.classList.toggle('danger', thr.size > 0);   // wow pass: red pulse at the screen edges while attacked
    const el = this.k.alert;
    if (!thr.size) { el.hidden = true; return; }
    const ids = [...thr];
    const first = w.planets[ids[0]];
    el.hidden = false;
    el.dataset.pid = String(first.id);
    const more = ids.length > 1
      ? `<small>${esc(ids.length > 2 ? t('hud.alert.moreS', { n: ids.length - 1 }) : t('hud.alert.more', { n: ids.length - 1 }))}</small>`
      : '';
    setHtml(el, `<div class="alert-card">${icon('warn')}<span>${esc(t('hud.alert.attacked', { name: first.name }))}</span>${more}<em>${esc(t('hud.alert.go'))}</em></div>`);
  }

  renderLeft() {
    const w = this.world, list = this.k.orbList;
    const sel = w.selection.planetId;
    const order = w.planets.slice().sort((a, b) => a.orbit.r - b.orbit.r);
    const meta = order.map((p) => ({
      p,
      sy: p.slots.some((s) => s.b === 'shipyard'),
      tur: p.slots.reduce((n, s) => n + (s.b === 'turret' ? 1 : 0), 0),
      warn: this.threat.has(p.id) || w.t - (this.attackedAt[p.id] ?? -1e9) < 8,
    }));
    const mine = meta.filter((m) => m.p.owner === 0).length;
    const all = this.pl.all || mine === 0;   // no planet left: show everything
    this.k.orbPanel.classList.toggle('folded', !!this.pl.fold);
    setText(this.k.plAll, this.pl.all ? t('hud.pl.mineOnly') : t('hud.pl.showAll', { n: meta.length }));
    this.k.plAll.hidden = mine === 0 || mine === meta.length;
    const fog = fogOn(w);
    const key = `${meta.map((m) => `${m.p.id}:${m.p.owner}:${m.sy ? 1 : 0}:${m.tur}:${m.warn ? 1 : 0}:${m.p.known ? 1 : 0}`).join('|')}|${sel}|${all ? 1 : 0}|${getLang()}`;
    if (key === this.sig.left) return;
    if (list.matches(':hover')) return;
    this.sig.left = key;
    const shown = meta.map((m, i) => [m, i]).filter(([m]) => all || m.p.owner === 0 || m.p.id === sel || m.warn);
    list.innerHTML = shown.map(([m, i]) => {
      if (fog && !m.p.known) return `<button class="orb-row unknown${sel === m.p.id ? ' sel' : ''}" data-pid="${m.p.id}"><span class="orb-badge">?</span><span class="orb-main"><span class="orb-name">${esc(t('hud.fog.row'))}</span></span></button>`;
      const T = PLANET_TYPES[m.p.type] || {};
      const col = (T.palette || [])[1] || '#5ef2e8';
      return `<button class="orb-row${sel === m.p.id ? ' sel' : ''}${m.warn ? ' warn' : ''}" data-pid="${m.p.id}">
        <span class="orb-badge" style="background:${col}">${i + 1}</span>
        <span class="orb-main"><span class="orb-name">${esc(m.p.name)}</span><span class="orb-own"><i class="dot" style="background:${ownerColor(w, m.p.owner)}"></i>${esc(ownerName(w, m.p.owner))}</span></span>
        <span class="orb-ico">${m.sy ? icon('ship') : ''}${m.tur ? `${icon('turret')}<small>${m.tur}</small>` : ''}${m.warn ? icon('warn', 'warn-ico') : ''}</span>
      </button>`;
    }).join('');
  }

  renderRight() {
    const p = this.selPlanet();
    if (this.details != null && (!p || p.id !== this.details)) this.details = null;
    if (p && fogOn(this.world) && !p.known) { this.renderUnknown(p); return; }
    if (p && this.simple && this.simple.on && this.details !== p.id) { this.simple.renderSheet(p); return; }
    if (p) this.renderPlanet(p);
    else this.renderNoPlanet();
  }

  /** colony pass: lift-off done, the space war starts (tutorial, banner) */
  onLaunch() {
    if (this.tuto) this.tuto.queue(4.5);
    this.enqueue({ title: t('hud.ban.space'), sub: t('hud.ban.spaceSub'), color: C_CYAN, hold: 2.6 });
  }
  surfaceReset() { if (this.surf) this.surf.reset(); }

  /** exploration pass: an undiscovered world only shows as a signal, with one button to send a scout */
  renderUnknown(p) {
    const w = this.world;
    const going = this.scoutFor(p);
    const sig = `u|${p.id}|${going ? 1 : 0}|${getLang()}`;
    if (this.sig.right === sig) return;
    this.sig.right = sig;
    this.closePop();
    this.planetRefs = null;
    const n = w.ships.filter((s) => !s.dead && s.owner === 0).length;
    this.k.right.innerHTML = `<section class="hud-panel simple-sheet unknown-sheet">
      <header class="ph-head ss-head"><span class="ss-name">? ${esc(t('hud.fog.title'))}</span><button class="x" data-act="close-planet" title="${esc(t('hud.close'))}">${icon('close')}</button></header>
      <div class="ss-body"><div class="ss-info">${esc(t('hud.fog.txt'))}</div>
      ${going ? `<div class="ss-info good">${esc(t('hud.fog.going'))}</div>` : n ? `<div class="sb-row"><button class="sbig explore" data-act="explore-planet">${icon('jump')}<b>${esc(t('hud.fog.go'))}</b></button></div>` : `<div class="ss-info warn">${esc(t('hud.fog.noShip'))}</div>`}
      </div></section>`;
  }

  /** an own ship already flying to that unknown world */
  scoutFor(p) {
    const w = this.world;
    for (const s of w.ships) {
      if (s.dead || s.owner !== 0 || !s.order) continue;
      if (s.order.scoutPid === p.id) return s;
      if (s.order.type === 'attackPlanet' && s.order.planetId === p.id) return s;
    }
    return null;
  }

  /** send the fastest idle ship towards a planet (or point); the camera rides along. Returns the ship or null. */
  exploreTo(p, opt = {}) {
    const w = this.world;
    if (!w || !p) return null;
    const mine = w.ships.filter((s) => !s.dead && s.owner === 0 && !s.piloted && !(opt.exclude && opt.exclude.has(s.id)));
    const idle = mine.filter((s) => !s.order || s.order.type === 'idle' || s.order.type === 'defend');
    const pool = (idle.length ? idle : mine).slice();
    pool.sort((a, b) => ((SHIPS[b.type].speed || 0) - (SHIPS[a.type].speed || 0)) || (Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) - Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z)));
    const sc = pool[0];
    if (!sc) { if (!opt.quiet) this.toast(t('hud.fog.noShip'), 'bad'); return null; }
    // stop short of the world (its turrets) : the sensors reach it from there
    const dx = sc.pos.x - p.pos.x, dz = sc.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1, k = (p.radius || 20) * 2.5 + 70;
    issueOrder(w, [sc.id], { type: 'move', point: { x: p.pos.x + (dx / d) * k, y: 0, z: p.pos.z + (dz / d) * k }, scoutPid: p.id });
    if (opt.quiet) return sc;
    this.toast(t('hud.fog.sent'), 'good');
    if (this.controls && this.controls.followShip) this.controls.followShip(sc.id, 110, Math.atan2(sc.pos.z, sc.pos.x) + Math.PI - 1.1);
    this.sig.right = null;
    return sc;
  }

  /** Nothing selected: the right column stays empty (the full tips live in the help overlay, F1). */
  renderNoPlanet() {
    if (this.sig.right === 'none') return;
    this.closePop();
    this.planetRefs = null;
    this.sig.right = 'none';
    this.k.right.innerHTML = '';
  }

  renderPlanet(p) {
    const w = this.world, own = p.owner === 0;
    if (this.pop && (this.pop.pid !== p.id || !own)) this.closePop();
    const sy = own ? shipyardLevel(p) || 0 : 0;
    const avail = own && sy > 0 ? availableShips(p) || [] : [];
    const sig = [
      p.id, p.owner, sy, avail.join(','), p.home ? 1 : 0,
      p.slots.map((s) => `${s.b || '-'}${s.lvl}`).join(','),
      p.queue.map((q) => `${q.kind}:${q.b || q.ship || ''}:${q.toLvl || ''}:${q.slot ?? ''}`).join(','),
    ].join('|');
    if (sig !== this.sig.right || this.forceRight) {
      if (!this.forceRight && (this.k.right.matches(':hover') || rightHeld()) && this._rightPid === p.id) { if (this.planetRefs) this.updatePlanetDyn(p); return; }
      this.forceRight = false;
      this.sig.right = sig;
      keepRightScroll(this, p.id, () => { this.k.right.innerHTML = this.planetHtml(p, sy, avail); });
      this.refreshPlanetRefs();
    }
    if (this.planetRefs) this.updatePlanetDyn(p);
  }

  planetHtml(p, sy, avail) {
    const w = this.world, own = p.owner === 0, T = PLANET_TYPES[p.type] || {};
    const pal = T.palette || ['#ffffff', '#8a94a8', '#222a3a'];
    const orbStyle = `background: radial-gradient(circle at 34% 30%, ${pal[0]} 0%, ${pal[1]} 45%, ${pal[2]} 100%)`;
    const slots = p.slots.map((s, i) => {
      if (!s.b) return `<button class="slot empty" data-slot="${i}"><span class="slot-ico">${icon('plus')}</span><span class="slot-name">${esc(t('hud.slot.free'))}</span></button>`;
      const B = BUILDINGS[s.b] || { name: s.b };
      return `<button class="slot" data-slot="${i}"><span class="slot-ico">${icon(bIcon(s.b))}</span><span class="slot-name">${esc(B.name)}</span><span class="slot-lvl">${esc(t('hud.lvl', { n: s.lvl }))}</span></button>`;
    }).join('');

    let prod = '';
    if (own && sy > 0) {
      prod = `<div class="sec"><span>${esc(t('hud.sec.prod'))}</span><b>${esc(t('hud.shipyardLvl', { n: sy }))}</b></div>
        <div class="prod">${BUILD_IDS.filter((id) => !SHIPS[id].arch || SHIPS[id].unlocked).map((id) => {
          const S = SHIPS[id], ok = avail.includes(id);
          return `<button class="prod-btn${ok ? '' : ' locked'}" data-ship="${id}"${ok ? '' : ' disabled'} title="${esc(S.desc)}">
            <span class="pb-top">${icon('ship')}<b>${esc(S.name)}</b></span>
            <span class="pb-cost">${costHtml(S.cost)}</span>
            <span class="pb-meta">${ok ? `${icon('clock')}${fmt.time(S.time)}` : esc(t('hud.shipyardLvl', { n: S.shipyard }))}</span>
          </button>`;
        }).join('')}</div>
        <div class="hint">${esc(t('hud.shiftHint'))}</div>`;
    } else if (own) {
      prod = `<div class="hint">${esc(t('hud.needShipyard'))}</div>`;
    }

    let queue = '';
    if (own) {
      queue = `<div class="sec"><span>${esc(t('hud.queue'))}</span><b>${p.queue.length}/${ECON.maxQueue}</b></div>
        <ul class="queue">${p.queue.length ? p.queue.map((it, i) => {
          const isB = it.kind === 'build';
          const name = isB ? `${(BUILDINGS[it.b] || {}).name || it.b} → ${t('hud.lvl', { n: it.toLvl })}` : (SHIPS[it.ship] || {}).name || it.ship;
          return `<li class="q-item">${icon(isB ? bIcon(it.b) : 'ship')}
            <div class="q-main"><span class="q-name">${esc(name)}</span><span class="q-track"><i data-qb="${i}"></i></span></div>
            <span class="q-t" data-qt="${i}"></span>
            <button class="x" data-cancel="${i}" title="${esc(t('hud.cancelQueue'))}">${icon('close')}</button></li>`;
        }).join('') : `<li class="q-empty">${esc(t('hud.queueEmpty'))}</li>`}</ul>`;
    }

    const hint = own ? '' : `<div class="hint">${esc(t('hud.attackHint'))}</div>`;
    return `<section class="hud-panel planet-panel">
      <header class="pp-head">
        <span class="orb" style="${orbStyle}"></span>
        <div class="pp-txt">
          <div class="pp-name">${esc(p.name)}</div>
          <div class="pp-type">${esc(T.label || p.type)}${p.home ? esc(t('hud.homeWorld')) : ''}</div>
          <div class="pp-owner"><i class="dot" style="background:${ownerColor(w, p.owner)}"></i>${esc(ownerName(w, p.owner))}</div>
        </div>
        <button class="x" data-act="close-planet" title="${esc(t('hud.close'))}">${icon('close')}</button>
      </header>${traitHtml(p)}<div class="pp-btns"><button class="btn-sm pp-surf" data-act="surface">${icon('planet')} ${esc(t(own ? 'hud.surf' : 'hud.visit'))}</button>${own && sy > 0 ? `<button class="btn-sm pp-surf" data-act="dock">${icon('ship')} ${esc(t('dk.btn'))}</button>` : ''}</div>
      <div class="pp-inc"><span class="lbl">${esc(t('hud.revenue'))}</span><b class="inc" data-inc></b></div>
      <div class="bars">
        <div class="bar-row"><span class="lbl">${icon('dome')}${esc(t('hud.dome'))}</span><div class="bar"><i data-dome></i></div><b class="val" data-domet></b></div>
        <div class="bar-row"><span class="lbl">${icon('turret')}${esc(t('hud.turrets'))}</span><div class="bar hot"><i data-tur></i></div><b class="val" data-turt></b></div>
      </div>
      <div class="capture" data-cap hidden><div class="cap-txt" data-capt></div><div class="bar cap"><i data-capb></i></div></div>
      <div class="sec"><span>${esc(t('hud.sec.slots'))}</span><b>${p.slots.filter((s) => s.b).length}/${p.slots.length}</b></div>
      <div class="slots${own ? '' : ' ro'}">${slots}</div>
      ${prod}
      ${queue}
      ${hint}
    </section>`;
  }

  refreshPlanetRefs() {
    const R = this.k.right;
    const q = (s) => R.querySelector(s);
    this.planetRefs = {
      inc: q('[data-inc]'),
      dome: q('[data-dome]'), domet: q('[data-domet]'),
      tur: q('[data-tur]'), turt: q('[data-turt]'),
      cap: q('[data-cap]'), capt: q('[data-capt]'), capb: q('[data-capb]'),
      qb: [...R.querySelectorAll('[data-qb]')],
      qt: [...R.querySelectorAll('[data-qt]')],
      ships: [...R.querySelectorAll('[data-ship]')],
    };
  }

  updatePlanetDyn(p) {
    const R = this.planetRefs, w = this.world;
    if (!R || !w) return;
    const d = p.defense;
    const inc = p.owner === 0 ? planetIncome(w, p) : null;
    setHtml(R.inc, inc
      ? RES.map((k) => `<span class="cost c-${k}">${icon(k)}+${rate(inc[k])}/s</span>`).join('')
      : '<span class="muted">—</span>');
    if (d.domeMax > 0) {
      setW(R.dome, d.dome / d.domeMax);
      setText(R.domet, `${Math.round(d.dome)} / ${Math.round(d.domeMax)}`);
    } else {
      setW(R.dome, 0);
      setText(R.domet, t('hud.none'));
    }
    if (d.turretHpMax > 0) {
      setW(R.tur, d.turretHp / d.turretHpMax);
      setText(R.turt, `${Math.round(d.turretHp)} / ${Math.round(d.turretHpMax)}`);
      if (R.tur.parentElement) R.tur.parentElement.title = t('hud.turStats', { dps: Math.round(d.dps), range: Math.round(d.range) });
    } else {
      setW(R.tur, 0);
      setText(R.turt, t('hud.noneF'));
    }
    const cap = p.capture;
    if (cap && cap.p > 0.001) {
      R.cap.hidden = false;
      setText(R.capt, t('hud.capture', { owner: ownerName(w, cap.by), p: Math.round(clamp01(cap.p) * 100) }));
      setW(R.capb, cap.p);
      R.capb.style.background = ownerColor(w, cap.by);
    } else {
      R.cap.hidden = true;
    }
    p.queue.forEach((it, i) => {
      if (R.qb[i]) setW(R.qb[i], 1 - it.t / (it.total || 1));
      if (R.qt[i]) setText(R.qt[i], fmt.time(it.t));
    });
    const res = w.factions[0].res;
    for (const btn of R.ships) {
      const S = SHIPS[btn.dataset.ship];
      if (S) btn.classList.toggle('cant', !afford(res, S.cost));
    }
  }

  renderFleet() {
    const w = this.world, el = this.k.fleet;
    const ships = [];
    for (const id of w.selection.ships) {
      const s = w.shipsById.get(id);
      if (s && !s.dead && s.owner === 0) ships.push(s);
    }
    if (ships.length && !this.tipsSeen.pilot && !document.body.classList.contains('mobile')) {
      this.markTip('pilot');
      this.toast(t('hud.toast.pilotTip'), 'info', 6);
    }
    let mineN = 0;
    for (const s of w.ships) if (s.owner === 0 && !s.dead) mineN++;
    setText(this.k.shipCount, String(mineN));
    this.k.fleetAll.disabled = mineN === 0;
    if (!ships.length) {
      // fleet bar only exists while ships are selected; "select all" lives in the powers dock
      if (this.sig.fleet !== 'empty') {
        this.sig.fleet = 'empty';
        this.fleetRefs = [];
        el.innerHTML = '';
      }
      return;
    }
    const g = {};
    let pow = 0;
    for (const s of ships) {
      const G = g[s.type] || (g[s.type] = { n: 0, hull: 0, hm: 0, sh: 0, sm: 0, rk: 0 });
      G.n++;
      G.hull += s.hull; G.hm += s.hullMax;
      G.sh += s.shield; G.sm += s.shieldMax;
      G.rk = Math.max(G.rk, s.rank || 0);
      pow += shipPower(s);
    }
    const types = SHIP_IDS.filter((tp) => g[tp]);
    const sig = types.map((tp) => `${tp}${g[tp].n}r${g[tp].rk}`).join(',') + `|${getLang()}`;
    if (sig !== this.sig.fleet) {
      if (el.matches(':hover')) return;
      this.sig.fleet = sig;
      el.innerHTML = `<section class="hud-panel fleet">
        <div class="fl-title"><span>${esc(t('hud.fleet.title'))}</span><small data-f="count"></small></div>
        <div class="fl-chips">${types.map((tp) => `<div class="chip">
          <div class="chip-top">${icon('ship')}<b>${esc(SHIPS[tp].name)}</b>${rankHtml(g[tp].rk)}<span class="chip-n">×${g[tp].n}</span></div>
          <div class="cb"><span class="cb-ico">${icon('shield')}</span><div class="bar sh"><i data-sh="${tp}"></i></div></div>
          <div class="cb"><span class="cb-ico">${icon('hull')}</span><div class="bar hu"><i data-hu="${tp}"></i></div></div>
        </div>`).join('')}</div>
        <div class="fl-side">
          <div class="fl-pow">${icon('bolt')}<span>${esc(t('hud.fleet.power'))}</span><b data-f="pow"></b></div>
          <div class="fl-btns">
            <button class="btn-ghost ab-btn" data-act="ability" title="${esc(t('hud.abilityTitle'))}">${icon('bolt')}<span>${esc(t('hud.ability'))}</span></button>
            <button class="btn-ghost" data-act="pilot" title="${esc(t('hud.pilotTitle'))}">${icon('ship')}${esc(t('hud.pilotBtn'))}</button>
            <button class="btn-ghost" data-fleet="stop">${icon('stop')}${esc(t('hud.stop'))}</button>
            <button class="btn-ghost" data-fleet="all">${esc(t('hud.all'))}</button>
            <button class="btn-ghost" data-fleet="none">${esc(t('hud.deselect'))}</button>
          </div>
        </div>
      </section>`;
      this.fleetRefs = types.map((tp) => ({
        t: tp,
        sh: el.querySelector(`[data-sh="${tp}"]`),
        hu: el.querySelector(`[data-hu="${tp}"]`),
      }));
    }
    for (const r of this.fleetRefs) {
      const G = g[r.t];
      if (!G) continue;
      setW(r.sh, G.sm ? G.sh / G.sm : 0);
      setW(r.hu, G.hm ? G.hull / G.hm : 0);
    }
    setText(el.querySelector('[data-f="count"]'), ships.length > 1 ? t('hud.fleet.countN', { n: ships.length }) : t('hud.fleet.count1', { n: ships.length }));
    setText(el.querySelector('[data-f="pow"]'), num(pow));
  }

  /* ---------- objective pin (start pass): where to act for the current objective ---------- */
  objTarget() {
    const w = this.world, os = w.objectives || [];
    const o = os.find((x) => x.state === 'active' && !x.bonus) || os.find((x) => x.state === 'active');
    if (!o) return null;
    if (o.pin) return { x: o.pin.x, y: 30, z: o.pin.z, label: t('hud.objpin.breach'), dist: 420 };   // campaign: the Breach
    if (o.planetId != null && w.planets[o.planetId]) { const p = w.planets[o.planetId]; return { x: p.pos.x, y: p.pos.y + p.radius * 1.3, z: p.pos.z, label: p.name, dist: p.radius * 6 }; }
    const home = w.planets.find((p) => p.owner === 0 && p.home) || w.planets.find((p) => p.owner === 0);
    if (o.kind === 'destroy' || o.kind === 'hunt') {
      const ref = home ? home.pos : { x: 0, z: 0 };
      let best = null, bd = Infinity;
      for (const sh of w.ships) {
        if (sh.dead || sh.owner <= 0 || (o.kind === 'hunt' && sh.type !== 'destroyer')) continue;
        const d = (sh.pos.x - ref.x) ** 2 + (sh.pos.z - ref.z) ** 2;
        if (d < bd) { bd = d; best = sh; }
      }
      if (best) return { x: best.pos.x, y: best.pos.y + 10, z: best.pos.z, label: t('hud.objpin.enemy'), dist: 320 };
    }
    if (o.kind === 'build' && home) return { x: home.pos.x, y: home.pos.y + home.radius * 1.3, z: home.pos.z, label: home.name, dist: home.radius * 6 };
    return null;
  }

  /** exploration pass: an arrow at the screen edge towards the nearest unknown signal (only when it is off screen) */
  tickFogPin() {
    const w = this.world;
    let el = this.fogPinEl;
    if (!el) {
      el = this.fogPinEl = document.createElement('button');
      el.className = 'obj-pin fog-pin off';
      el.innerHTML = '<i class="op-arr"></i><b>?</b>';
      el.addEventListener('click', () => { const id = this.fogPid; if (id != null) this.focusPlanet(id); });
      this.root.appendChild(el);
    }
    const cam = window.NV3 && window.NV3.ctx && window.NV3.ctx.camera;
    const cs = this.camState();
    if (!w || !cam || !fogOn(w) || this.screen !== 'play' || !cs) { el.hidden = true; return; }
    let best = null, bd = Infinity;
    for (const p of w.planets) {
      if (p.known) continue;
      const d = (p.pos.x - cs.target.x) ** 2 + (p.pos.z - cs.target.z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    if (!best) { el.hidden = true; return; }
    this.fogPid = best.id;
    const v = new cam.position.constructor(best.pos.x, best.pos.y, best.pos.z).project(cam);
    const W = window.innerWidth, H = window.innerHeight, mob = document.body.classList.contains('mobile') || W < 900;
    let x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
    const behind = v.z > 1;
    const L = mob ? 40 : 240, R = W - (mob ? 50 : 250), T = mob ? 70 : 90, B = H - (mob ? 100 : 140), cx = (L + R) / 2, cy = (T + B) / 2;
    const off = behind || x < 0 || x > W || y < 0 || y > H;
    el.hidden = !off;
    if (!off) return;
    let dx = x - cx, dy = y - cy;
    if (behind) { dx = -dx; dy = -dy; }
    const k = Math.min((R - L) / 2 / Math.max(1e-3, Math.abs(dx)), (B - T) / 2 / Math.max(1e-3, Math.abs(dy)));
    el.style.setProperty('--a', Math.atan2(dy, dx) + 'rad');
    el.style.left = (cx + dx * k).toFixed(0) + 'px';
    el.style.top = (cy + dy * k).toFixed(0) + 'px';
    el.title = t('hud.fog.title');
  }

  tickObjPin() {
    const tg = this.objTarget();
    this.objTgt = tg;
    let el = this.pinEl;
    if (!el) {
      el = this.pinEl = document.createElement('button');
      el.className = 'obj-pin';
      el.innerHTML = '<i class="op-arr"></i><b></b>';
      el.addEventListener('click', () => { const g = this.objTgt; if (g && this.controls) this.controls.focus({ x: g.x, y: 0, z: g.z }, g.dist, false); });
      this.root.appendChild(el);
    }
    const cam = window.NV3 && window.NV3.ctx && window.NV3.ctx.camera;
    const cs = this.camState();
    if (!tg || !cam || this.world.onboarding || (cs && cs.followShip != null)) { el.hidden = true; return; }
    el.hidden = false;
    el.title = t('hud.objpin.go');
    const lb = el.querySelector('b');
    if (lb.textContent !== tg.label) lb.textContent = tg.label;
    const v = new cam.position.constructor(tg.x, tg.y, tg.z).project(cam);
    const W = window.innerWidth, H = window.innerHeight;
    let x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
    const behind = v.z > 1;
    // safe rectangle: clear of the side columns, the top bar, the dock and the minimap
    const L = 250, R = W - 260, T = 90, B = H - 140, cx = (L + R) / 2, cy = (T + B) / 2;
    const off = behind || x < L || x > R || y < T || y > B;
    if (off) {
      let dx = x - cx, dy = y - cy;
      if (behind) { dx = -dx; dy = -dy; }
      const k = Math.min((R - L) / 2 / Math.max(1e-3, Math.abs(dx)), (B - T) / 2 / Math.max(1e-3, Math.abs(dy)));
      x = cx + dx * k; y = cy + dy * k;
      el.style.setProperty('--a', Math.atan2(dy, dx) + 'rad');
    }
    el.classList.toggle('off', off);
    el.style.left = x.toFixed(0) + 'px';
    el.style.top = y.toFixed(0) + 'px';
  }

  drawMinimap() {
    if (!FEATURES.minimap) return;
    const cv = this.k.map, c = cv.getContext('2d');
    if (!c) return;
    const w = this.world, dpr = window.devicePixelRatio || 1;
    if (cv.width !== MAP_SIZE * dpr) { cv.width = MAP_SIZE * dpr; cv.height = MAP_SIZE * dpr; }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const S = mapScale(this.world), C = MAP_SIZE / 2;
    c.fillStyle = 'rgba(4, 9, 22, 0.95)';
    c.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

    c.setLineDash([2, 3]);
    c.strokeStyle = 'rgba(120, 150, 210, 0.14)';
    c.lineWidth = 1;
    c.beginPath(); c.arc(C, C, (w.beltRadius || MAP.beltRadius) * S, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);

    const fog = fogOn(w);
    if (fog) {   // exploration pass: uncharted space is dark on the minimap too
      const F = w.fog;
      if (!this.fogCv) { this.fogCv = document.createElement('canvas'); this.fogCv.width = this.fogCv.height = FOG_N; this.fogVer = -1; }
      if (this.fogVer !== F.ver) {
        this.fogVer = F.ver;
        const g = this.fogCv.getContext('2d'), img = g.createImageData(FOG_N, FOG_N);
        for (let k = 0; k < FOG_N * FOG_N; k++) { img.data[k * 4] = 50; img.data[k * 4 + 1] = 120; img.data[k * 4 + 2] = 190; img.data[k * 4 + 3] = F.exp[k] ? 105 : 0; }
        g.putImageData(img, 0, 0);
        this.fogPct = Math.round(chartedShare(w) * 100);
      }
      const E = 1400 * S;
      c.imageSmoothingEnabled = true;
      c.drawImage(this.fogCv, C - E, C - E, E * 2, E * 2);
    }
    for (const p of w.planets) {
      if (fog && !p.known) continue;
      c.strokeStyle = p.owner === 0 ? 'rgba(94, 242, 232, 0.38)' : 'rgba(140, 160, 200, 0.18)';
      c.beginPath(); c.arc(C, C, p.orbit.r * S, 0, Math.PI * 2); c.stroke();
    }

    c.fillStyle = '#ffb347';
    c.beginPath(); c.arc(C, C, 2.6, 0, Math.PI * 2); c.fill();

    for (const s of w.ships) {
      if (s.dead || s.owner < 0 || s.hid) continue;
      c.fillStyle = ownerColor(w, s.owner);
      c.fillRect(C + s.pos.x * S - 0.7, C + s.pos.z * S - 0.7, 1.5, 1.5);
    }

    // happenings: the comet (white with a short tail) and the mothership (red ring)
    if (w.hap && w.hap.comet) {
      const cm = w.hap.comet, x = C + cm.pos.x * S, y = C + cm.pos.z * S;
      c.strokeStyle = 'rgba(220,240,255,0.8)'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - cm.vel.x * S * 1.2, y - cm.vel.z * S * 1.2); c.stroke();
      c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x, y, 2.6, 0, Math.PI * 2); c.fill();
    }
    if (w.hap && w.hap.boss) {
      const b = w.shipsById.get(w.hap.boss.id);
      if (b && !b.hid) { c.strokeStyle = '#ff4d6d'; c.lineWidth = 2; c.beginPath(); c.arc(C + b.pos.x * S, C + b.pos.z * S, 5, 0, Math.PI * 2); c.stroke(); }
    }
    // the Swarm nest: a green hexagon
    if (w.swarm && w.swarm.state === 'active' && w.swarm.nestPos && !(fogOn(w) && !w.fog.exp[Math.floor((w.swarm.nestPos.z + 1400) / (2800 / FOG_N)) * FOG_N + Math.floor((w.swarm.nestPos.x + 1400) / (2800 / FOG_N))])) {
      const x = C + w.swarm.nestPos.x * S, y = C + w.swarm.nestPos.z * S;
      c.strokeStyle = SWARM.color; c.lineWidth = 2; c.beginPath();
      for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI * 2; c[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * 6, y + Math.sin(a) * 6); }
      c.stroke();
    }
    // exploration: relics as small pulsing diamonds (gold cache, cyan beacon, orange derelict)
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 300);
    for (const r of w.relics || []) {
      if (fog && !w.fog.exp[Math.floor((r.pos.z + 1400) / (2800 / FOG_N)) * FOG_N + Math.floor((r.pos.x + 1400) / (2800 / FOG_N))]) continue;
      const x = C + r.pos.x * S, y = C + r.pos.z * S;
      c.fillStyle = r.type === 'beacon' ? '#5ef2e8' : r.type === 'derelict' ? '#ff9a4d' : '#ffd666';
      c.globalAlpha = pulse;
      c.beginPath(); c.moveTo(x, y - 3.4); c.lineTo(x + 2.6, y); c.lineTo(x, y + 3.4); c.lineTo(x - 2.6, y); c.closePath(); c.fill();
      c.globalAlpha = 1;
    }
    const sel = w.selection.planetId;
    for (const p of w.planets) {
      const x = C + p.pos.x * S, y = C + p.pos.z * S;
      if (fog && !p.known) {   // unknown signal: a small pulsing "?"
        c.globalAlpha = 0.6 + 0.4 * pulse; c.fillStyle = '#b8f2ff'; c.font = 'bold 12px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('?', x, y); c.globalAlpha = 1;
        if (sel === p.id) { c.strokeStyle = '#5ef2e8'; c.lineWidth = 1.2; c.beginPath(); c.arc(x, y, 4.8, 0, Math.PI * 2); c.stroke(); }
        continue;
      }
      c.fillStyle = ownerColor(w, p.owner);
      c.beginPath(); c.arc(x, y, p.home ? 3.2 : 2.3, 0, Math.PI * 2); c.fill();
      if (this.threat.has(p.id)) {
        c.strokeStyle = '#ff5d7a'; c.lineWidth = 1.2;
        c.beginPath(); c.arc(x, y, 6, 0, Math.PI * 2); c.stroke();
      }
      if (sel === p.id) {
        c.strokeStyle = '#5ef2e8'; c.lineWidth = 1.2;
        c.beginPath(); c.arc(x, y, 4.8, 0, Math.PI * 2); c.stroke();
      }
    }

    if (this.objTgt) {   // objective target: pulsing gold ring
      const g = this.objTgt, k = 0.5 + 0.5 * Math.sin(performance.now() / 260);
      c.strokeStyle = 'rgba(255, 210, 122, ' + (0.55 + 0.45 * k).toFixed(2) + ')'; c.lineWidth = 1.6;
      c.beginPath(); c.arc(C + g.x * S, C + g.z * S, 6 + 3 * k, 0, Math.PI * 2); c.stroke();
    }
    const st = this.camState();
    if (st && st.target) {
      const h = Math.min(260, (st.dist || 300) * 0.45) * S;
      const tx = C + st.target.x * S, ty = C + st.target.z * S;
      c.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      c.lineWidth = 1;
      c.strokeRect(tx - h, ty - h, h * 2, h * 2);
    }
    if (fogOn(w) && this.fogPct != null && this.fogPct < 100) {
      c.font = '700 11px system-ui,sans-serif'; c.textAlign = 'left'; c.textBaseline = 'bottom';
      c.fillStyle = 'rgba(143, 230, 255, 0.85)';
      c.fillText(t('hud.fog.charted', { n: this.fogPct }), 4, MAP_SIZE - 3);
    }
  }
}

/** exploration pass: a discovered world's trait (coloured line under its name) */
function traitHtml(p) {
  if (!p || !p.trait || !TRAITS[p.trait]) return '';
  return `<div class="pp-trait" style="--tc:${TRAITS[p.trait].color}"><b>★ ${esc(traitName(p.trait))}</b><small>${esc(traitDesc(p.trait))}</small></div>`;
}
export { traitHtml };

export function createHud(root, api) {
  const h = new Hud(root, api);
  return {
    setWorld: (w, c) => h.setWorld(w, c),
    update: (dt) => h.update(dt),
    consume: (events) => h.consume(events),
    showMenu: () => h.showMenu(),
    showOutcome: (o) => h.showOutcome(o),
    onLaunch: () => h.onLaunch(),
    setScenes: (c) => { h.scenes = c; },
    setBattleCam: (b) => { h.bcam = b; },
    surfaceReset: () => h.surfaceReset(),
    dockReset: () => { if (h.dock) h.dock.reset(); },
  };
}
