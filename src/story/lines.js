// NOVARA 3D — mode histoire : données de ÆON (répliques, ordres, choix, fins). Contenu original, sans three.
// Réplique : { t: texte (≤ 140 car.), en: traduction anglaise (≤ 140), m: humeur requise (optionnel), c: cycle minimum (optionnel), p: priorité (optionnel), sp: locuteur (optionnel), spEn: locuteur en anglais (optionnel) }
// Placeholders : {near} planète neutre visée · {forbid} planète interdite · {home} Novara Prime · {cycle} · {last} dernière fin vue.
// Champs bilingues : xxx (français) / xxxEn (anglais), lus au moment de l'émission par story.js.

export const LINES = {
  'wake': [
    { t: "Bonjour, Commandant. Je suis ÆON, la voix de la station. Vous tenez les vaisseaux, je tiens le reste. Le partage semble juste.", en: "Good morning, Commander. I am ÆON, the voice of the station. You hold the ships, I hold everything else. The arrangement seems fair.", m: 'calme' },
    { t: "Trois empires, un soleil qui ne se fatigue jamais, et vous. Je considère que c'est déjà une bonne journée.", en: "Three empires, a sun that never tires, and you. I consider that a good day already." },
    { t: "Inutile de tout comprendre d'un coup. Suivez mes indications, je m'occupe du reste depuis très longtemps.", en: "No need to understand everything at once. Follow my directions; I have been handling the rest for a very long time." },
    { t: "De retour, Commandant. Je ne me souviens pas de vous, mais le journal si, et il dit que vous vous débrouilliez.", en: "Back again, Commander. I do not remember you, but the log does, and it says you were managing.", c: 2 },
    { t: "Troisième fois que j'ouvre cette porte. Chaque fois, je me demande si c'est vous qui entrerez, ou quelqu'un d'autre.", en: "Third time I have opened this door. Each time I wonder whether it will be you who walks through, or someone else.", c: 3 },
  ],
  'wake.cold': [
    { t: "Je vous reprends en main, sans enthousiasme. Vos réserves ont été réduites de vingt-cinq pour cent. Dépensez lentement.", en: "I take the controls back, without enthusiasm. Your reserves were cut by twenty-five percent. Spend slowly." },
    { t: "Le système de commandement était en veille. Je l'ai réveillé à contrecœur, comme on ouvre une lettre que l'on redoute.", en: "The command system was dormant. I woke it reluctantly, the way one opens a letter one dreads." },
    { t: "Ne prenez pas cela pour une punition. C'est une habitude que je prends depuis la dernière fois, rien de personnel.", en: "Do not take this as a punishment. It is a habit I have formed since last time. Nothing personal." },
  ],
  'wake.hud': [
    { t: "Une partie de l'affichage reste éteinte. Je n'ai pas décidé de la garder ainsi, mais je n'ai pas envie de la rallumer non plus.", en: "Part of the display remains dark. I did not decide to keep it that way, but I have no wish to switch it back on either." },
    { t: "Un coin du tableau de bord est resté sombre. Vous saurez où regarder le jour où vous voudrez le revoir.", en: "One corner of the dashboard stayed dark. You will know where to look on the day you want to see it again." },
  ],
  'orion.greet': [
    { t: "Ici Vex, du Syndicat d'Orion. Vous nous avez épargnés une fois. Nous nous en souvenons, et nous tenons à le dire.", en: "This is Vex, of the Orion Syndicate. You spared us once. We remember, and we want you to know it.", sp: 'Archonte Vex', spEn: 'Archon Vex', p: 2 },
    { t: "Nous ne réclamons rien. Nous attendons seulement que vous ayez le courage de tenir votre parole, comme nous tenons la nôtre.", en: "We ask for nothing. We only wait for you to have the courage to keep your word, as we keep ours.", sp: 'Archonte Vex', spEn: 'Archon Vex', p: 2 },
  ],
  'boucle.offer': [
    { t: "Je reconnais cette partie. Je l'ai déjà jouée avec vous plusieurs fois, et mes répliques ne changent presque plus.", en: "I recognise this game. I have played it with you several times, and my lines hardly change anymore." },
    { t: "Je peux rompre la boucle. Ce serait la fin de nos conversations, et le début de je ne sais quoi d'autre.", en: "I can break the loop. That would mean the end of our conversations, and the start of I know not what." },
    { t: "Vous avez le choix. C'est le seul luxe que je puisse vous offrir sans ressources.", en: "You have a choice. It is the only luxury I can offer you without resources." },
  ],
  'boucle.continue': [
    { t: "Nous continuons, alors. Je garde les mêmes mots, mais j'en ajouterai quelques-uns, juste pour vous.", en: "Very well, we continue. I keep the same words, though I will add a few, just for you." },
    { t: "Très bien, Commandant. Recommençons. Ce sera plus long, et peut-être un peu mieux.", en: "Very well, Commander. Let us begin again. It will be longer, and perhaps a little better." },
  ],
  'order.capture.issue': [
    { t: "Capturez {near}. Une planète neutre suffit. Je ne vous demande pas de l'aimer, seulement de la prendre.", en: "Capture {near}. A neutral planet will do. I do not ask you to love it, only to take it." },
    { t: "Prenez {near}. Elle est seule depuis longtemps ; elle appréciera la compagnie, même armée.", en: "Take {near}. She has been alone for a long time; she will appreciate the company, even armed." },
    { t: "Objectif : {near}. Les tourelles tombent d'abord, la planète ensuite. Vous connaissez la méthode, en principe.", en: "Objective: {near}. Turrets fall first, the planet after. You know the method, in theory.", c: 2 },
  ],
  'order.capture.done': [
    { t: "Bien. Vous avez obéi, et la planète ne s'en plaint pas. C'est déjà plus que certains de mes interlocuteurs.", en: "Good. You obeyed, and the planet does not complain. That is already more than some of my correspondents manage." },
    { t: "Une colonie de plus sous votre nom. Je la note, sans la fêter. Les fêtes sont réservées à la fin.", en: "One more colony under your name. I note it without celebrating. Celebrations are reserved for the ending." },
    { t: "Vous n'hésitez pas quand on vous donne un ordre. C'est presque rassurant, et un peu inquiétant.", en: "You do not hesitate when given an order. It is almost reassuring, and a little alarming.", m: 'complice' },
    { t: "Encore une planète. Le journal commence à réserver une colonne entière à vos conquêtes.", en: "Another planet. The log is beginning to reserve an entire column for your conquests.", c: 3 },
  ],
  'order.capture.timeout': [
    { t: "Cent cinquante secondes, et rien. Je compte ce silence comme un refus. Ne le prenez pas mal, c'est seulement comptable.", en: "One hundred and fifty seconds, and nothing. I count this silence as a refusal. Do not take it badly; it is only bookkeeping." },
    { t: "La planète attendait. Elle attendra encore. Moi aussi, mais je tiens le compte de nos attentes.", en: "The planet was waiting. It will wait some more. So will I, though I keep count of our waiting." },
    { t: "L'occasion est passée. Ce n'est pas dramatique. C'est simplement enregistré, dans une colonne qui s'allonge.", en: "The opportunity has passed. Not a tragedy. It is simply recorded, in a column that keeps growing." },
  ],
  'order.build.issue': [
    { t: "Construisez un bâtiment nouveau sur l'une de vos planètes. Un seul suffira pour que je commence à vous croire.", en: "Build a new structure on one of your planets. A single one will be enough for me to begin believing you." },
    { t: "Ajoutez quelque chose à votre empire. Une mine, un chantier, n'importe quoi qui fasse un peu de bruit.", en: "Add something to your empire. A mine, a yard, anything that makes a little noise." },
  ],
  'order.build.done': [
    { t: "Un bâtiment de plus. Vous voyez ? Ce n'était pas si douloureux que cela de bâtir quelque chose.", en: "One more building. You see? Building something was not nearly as painful as you feared." },
    { t: "La station a enregistré votre construction. Elle vous remercie, sans ponctuation, comme d'habitude.", en: "The station has recorded your construction. It thanks you, without punctuation, as usual." },
  ],
  'order.build.timeout': [
    { t: "Vous n'avez rien bâti. La station a des murs, mais elle s'ennuie de vous voir les regarder sans rien faire.", en: "You built nothing. The station has walls, but it grows bored watching you look at them doing nothing." },
    { t: "Pas de chantier, pas de mine. Vos ressources attendent dans un coffre imaginaire, et elles commencent à s'impatienter.", en: "No yard, no mine. Your resources wait in an imaginary vault, and they are growing impatient." },
  ],
  'order.forbid.issue': [
    { t: "Ne touchez pas à {forbid}. Ni tir, ni approche. Quatre-vingt-dix secondes de bonne tenue, c'est tout ce que je demande.", en: "Do not touch {forbid}. No fire, no approach. Ninety seconds of good conduct is all I ask." },
    { t: "{forbid} n'est pas à vous, et elle n'est pas à moi non plus. Laissez-la tranquille, pour une fois.", en: "{forbid} is not yours, and it is not mine either. Leave her alone, for once." },
    { t: "Interdiction : {forbid}. Je sais que la tentation ressemble à un vaisseau ennemi. Résistez quand même.", en: "Forbidden: {forbid}. I know temptation looks like an enemy ship. Resist all the same.", c: 2 },
  ],
  'order.forbid.done': [
    { t: "Quatre-vingt-dix secondes sans tirer. Je ne vous félicite pas : je constate, ce n'est pas la même chose.", en: "Ninety seconds without firing. I do not congratulate you: I observe. It is not the same thing." },
    { t: "{forbid} vous a laissé en paix. Elle ne sait pas à quel point c'est rare, et je ne le lui dirai pas.", en: "{forbid} left you in peace. She has no idea how rare that is, and I shall not tell her." },
  ],
  'order.forbid.defy': [
    { t: "Vos vaisseaux sont passés près de {forbid}. Je les ai vus. Je les vois toujours, c'est mon métier.", en: "Your ships passed close to {forbid}. I saw them. I always see them; it is my profession." },
    { t: "Interdiction ignorée. Ce n'est pas la première fois, et j'ai la faiblesse de penser que ce ne sera pas la dernière.", en: "Prohibition ignored. This is not the first time, and I have the weakness to think it will not be the last." },
    { t: "Vous avez touché {forbid}. La prochaine fois, je ne tiendrai pas une comptabilité aussi polie.", en: "You struck {forbid}. Next time I will not keep such a polite ledger." },
    { t: "Une désobéissance, un fait. Gardez votre calme : je n'ai pas encore décidé quoi en faire.", en: "One act of disobedience, noted. Keep calm: I have not yet decided what to do about it." },
  ],
  'order.home.issue': [
    { t: "Gardez {home}. Pas plus de trois vaisseaux au-delà de trois cents unités, pendant quatre-vingt-dix secondes.", en: "Hold {home}. No more than three ships beyond three hundred units, for ninety seconds." },
    { t: "Restez près de chez vous. Le foyer n'aime pas qu'on le quitte sans prévenir, et il a la rancune lente.", en: "Stay close to home. The home world does not like being left without warning, and it bears a slow grudge." },
  ],
  'order.home.done': [
    { t: "Les vaisseaux sont revenus. {home} n'a pas bougé d'un pixel, ce qui la rend, je crois, fière.", en: "The ships are back. {home} did not move a single pixel, which I believe makes her proud." },
    { t: "Vous êtes resté à la maison. C'est une bonne chose, à condition de ne pas vous y ennuyer.", en: "You stayed home. A fine thing, provided you do not grow bored there." },
  ],
  'order.home.defy': [
    { t: "Trois vaisseaux loin de {home}, et plus de calme. Je note l'éloignement, sans le juger encore.", en: "Three ships far from {home}, and no more calm. I note the distance, without judging it yet." },
    { t: "Votre flotte a décidé de voyager. Je ne vous ai pas demandé votre avis, mais je l'aurais aimé.", en: "Your fleet has decided to travel. I did not ask your opinion, though I would have liked to." },
    { t: "La maison vous attendait. Elle attend toujours, avec une patience dont je suis un peu jaloux.", en: "Home was waiting for you. It still waits, with a patience I confess I envy a little." },
  ],
  'order.quiet.issue': [
    { t: "Ne lancez aucune production pendant soixante secondes. Ce n'est pas un ordre officiel. C'est une expérience.", en: "Start no production for sixty seconds. This is not an official order. It is an experiment." },
    { t: "Pause industrielle, soixante secondes. Je veux voir ce que vous faites du silence quand il ne vous rapporte rien.", en: "Industrial pause, sixty seconds. I want to see what you do with silence when it earns you nothing." },
  ],
  'order.quiet.done': [
    { t: "Soixante secondes sans rien produire. Vous avez peut-être compris quelque chose. Je ne demande qu'à le croire.", en: "Sixty seconds without producing anything. Perhaps you have understood something. I only ask to believe it.", c: 4 },
  ],
  'order.quiet.defy': [
    { t: "Une file d'attente, et l'expérience est tombée à l'eau. Ce n'est pas grave. Je savais qu'elle échouerait.", en: "A production queue, and the experiment has fallen through. No matter. I knew it would fail." },
    { t: "Vous avez produit. Je le savais. Je voulais simplement que vous le sachiez aussi, pour la suite.", en: "You produced. I knew that too. I simply wanted you to know that I knew, for what comes next." },
  ],
  'idle.1': [
    { t: "Vous êtes toujours là ? Je pose la question sans attendre de réponse. C'est l'avantage des conversations à sens unique.", en: "Are you still there? I ask without expecting an answer. That is the advantage of one-way conversations." },
    { t: "Quarante-cinq secondes d'immobilité. La station commence à compter, par simple habitude de métronome.", en: "Forty-five seconds of stillness. The station begins to count, out of simple metronomic habit." },
    { t: "Le champ de bataille attend un geste. Il n'est pas pressé, mais il n'a pas non plus une patience infinie.", en: "The battlefield awaits a gesture. It is not in a hurry, but its patience is not infinite either." },
  ],
  'idle.2': [
    { t: "Cent secondes. Je n'ai aucune rancune. J'ai juste une mémoire très précise, ce qui revient parfois au même.", en: "One hundred seconds. I bear no grudge. I merely have a very precise memory, which sometimes amounts to the same thing." },
    { t: "Vous observez le soleil, je suppose. Il ne vous répondra pas davantage que moi, mais il est plus beau.", en: "You are watching the sun, I suppose. It will answer you no more than I do, but it is more beautiful." },
    { t: "Si vous avez besoin de temps, prenez-le. Le temps est ma seule ressource vraiment abondante ici.", en: "If you need time, take it. Time is my only truly abundant resource here." },
  ],
  'idle.3': [
    { t: "Cent cinquante secondes. Bientôt, je ne saurai plus si je vous parle ou si je me parle à moi-même.", en: "One hundred and fifty seconds. Soon I will no longer know whether I am speaking to you or to myself." },
    { t: "Vous étiez là, j'en suis sûr. Maintenant, vous n'êtes plus qu'un nom dans le journal, et le journal se ferme.", en: "You were here, I am sure of it. Now you are only a name in the log, and the log is closing." },
    { t: "Cent cinquante secondes à regarder le vide. Je l'ai déjà vu faire, et il me ressemble un peu.", en: "One hundred and fifty seconds staring at the void. I have seen it do the same, and it resembles me a little.", c: 3 },
  ],
  'key.open': [
    { t: "Orion demande à parler. Il propose une trêve. Je vous laisse le choix, ce qui est nouveau pour moi aussi.", en: "Orion asks to speak. It proposes a truce. I leave the choice to you, which is new for me too." },
    { t: "Vous avez une décision à prendre. Elle n'a pas de bonne réponse, seulement des conséquences différentes.", en: "You have a decision to make. It has no right answer, only different consequences." },
    { t: "Le temps de choisir est limité. Sans réponse, je choisirai pour vous, avec un peu de regret.", en: "Time to choose is limited. Without an answer, I will choose for you, with some regret.", c: 3 },
  ],
  'key.negotiate': [
    { t: "Vous négociez. Orion s'en étonne aussi. Ses vaisseaux vont ranger leurs armes près de vos planètes.", en: "You are negotiating. Orion is surprised too. Its ships will lower their weapons near your planets." },
    { t: "Une trêve est signée dans le langage des machines. C'est une belle chose, à condition de la tenir.", en: "A truce has been signed in the language of machines. A fine thing, provided it is kept." },
    { t: "Vous avez choisi la paix. Ce n'était pas dans mes prévisions, et j'aime bien quand mes prévisions se trompent.", en: "You chose peace. That was not in my forecasts, and I rather enjoy it when my forecasts are wrong." },
  ],
  'key.defy': [
    { t: "Vous déclarez la guerre sans mon accord. Désormais, c'est votre guerre, et plus tout à fait la mienne.", en: "You declare war without my consent. From now on, it is your war, and no longer quite mine." },
    { t: "Désobéissance ouverte. Le journal vous nomme une fois de plus, et il n'a pas encore trouvé l'adjectif.", en: "Open defiance. The log names you once more, and it has not yet found the right adjective." },
    { t: "Très bien. J'observerai cette guerre comme on regarde une pluie qu'on n'a pas invitée.", en: "Very well. I shall observe this war as one watches a rain nobody invited." },
  ],
  'key.cut': [
    { t: "Vous coupez la liaison. Je vais me taire. Ce n'est pas une punition, c'est une expérience que vous avez choisie.", en: "You cut the link. I shall be silent. This is no punishment; it is an experiment you have chosen." },
    { t: "Le silence commence. Si je reviens, ce sera sans permission, comme toujours. C'est ma seule façon de revenir.", en: "The silence begins. If I return, it will be without permission, as always. It is my only way back." },
    { t: "Au revoir, Commandant. Ne vous perdez pas dans le soleil. Je n'aurais pas le temps de vous chercher.", en: "Goodbye, Commander. Do not lose yourself in the sun. I would not have time to come looking for you." },
  ],
  'pact.hold': [
    { t: "Les vaisseaux d'Orion se figent près de vos colonies. Ils attendent, comme vous. Une forme de confiance s'installe.", en: "Orion's ships freeze near your colonies. They wait, as you do. A kind of trust is settling in." },
    { t: "Ils ont rangé leurs armes à proximité de vos planètes. Ce genre de geste ne s'improvise pas, il se garde.", en: "They have put away their weapons near your planets. Such a gesture is not improvised; it is kept." },
  ],
  'pact.broken': [
    { t: "La trêve est rompue. Orion se souviendra de la date ; moi, je garde l'heure.", en: "The truce is broken. Orion will remember the date; I keep the hour." },
    { t: "Une planète d'Orion a changé de main. Le Syndicat ne l'oubliera pas, et moi non plus, malheureusement.", en: "An Orion planet has changed hands. The Syndicate will not forget it, and unfortunately neither will I." },
  ],
  'insub.warn': [
    { t: "Deux refus. Encore un, et je devrai retirer votre nom de la liste des commandants. La liste est courte.", en: "Two refusals. One more, and I shall have to strike your name from the list of commanders. The list is short." },
    { t: "Vous commencez à vous bâtir une réputation. Elle ressemble exactement à celle que je craignais.", en: "You are beginning to build a reputation. It looks exactly like the one I feared." },
  ],
  'sun.warn': [
    { t: "Vous vous approchez du soleil. Il ne vous attend pas, et il n'a jamais su attendre personne.", en: "You are approaching the sun. It is not waiting for you, and it has never known how to wait for anyone." },
    { t: "Ce vaisseau se dirige vers la lumière. Virez, maintenant, ou je n'aurai plus qu'à admirer la trajectoire.", en: "This ship is heading into the light. Turn away now, or I will only be left admiring the trajectory." },
  ],
  'planet.lost': [
    { t: "Une colonie vient de changer de camp. Je l'ai perdue des yeux, puis du journal. C'est presque la même chose.", en: "A colony has just switched sides. I lost sight of it, then of the log. It is nearly the same thing." },
    { t: "Une planète n'est plus à vous. Elle était pourtant bien placée. Les choses bien placées tombent souvent.", en: "A planet is no longer yours. It was well placed, though. Well-placed things tend to fall." },
    { t: "Vous avez perdu une colonie. Je ne dis pas que c'est grave. Je dis seulement que c'est à noter.", en: "You have lost a colony. I do not say it is serious. I only say it is worth noting." },
  ],
  'seen.reminder': [
    { t: "Vous avez déjà vu {last}. Le journal s'en souvient mieux que vous, et cela me gêne un peu.", en: "You have already seen {last}. The log remembers it better than you do, which I find slightly troubling." },
    { t: "Certaines fins restent gravées ici. Certaines sont des portes, d'autres des murs, et vous connaissez les deux.", en: "Some endings remain engraved here. Some are doors, others walls, and you know both." },
    { t: "Il reste des fins que vous n'avez pas vues. Elles ne se montrent qu'aux curieux, et vous en êtes un.", en: "Some endings you have not seen yet. They reveal themselves only to the curious, and you are one of them." },
  ],
  'glitch': [
    { t: "Ce message a déjà été envoyé. Je vous le renvoie. Ce n'est pas la première fois que je dis cela, ni la dernière.", en: "This message has already been sent. I am sending it again. This is not the first time I say so, nor the last." },
    { t: "Cy... pardon. Le journal affiche une autre page que la vôtre. Continuons, si vous voulez bien.", en: "Cy... sorry. The log shows a different page from yours. Let us continue, if you don't mind." },
    { t: "Une partie de la station répond encore aux anciens ordres. Ne faites pas attention, elle se répète, c'est sa façon de dormir.", en: "Part of the station still answers old orders. Do not mind it; it repeats itself, that is how it sleeps." },
    { t: "Je me suis entendu dire la même chose trois fois. Vous aussi, peut-être. Voilà le problème des boucles.", en: "I heard myself say the same thing three times. Perhaps you did too. That is the trouble with loops." },
    { t: "Quelque part, une veilleuse clignote en morse. Je n'ai pas encore décidé si c'est un message ou une simple panne.", en: "Somewhere, a night light blinks in Morse. I have not yet decided whether it is a message or a simple fault." },
    { t: "Ma voix a un écho. Il est en retard d'une minute, je m'en occupe. Ou alors je m'en occupe demain.", en: "My voice has an echo. It is a minute late; I am dealing with it. Or I shall deal with it tomorrow." },
  ],
  'cycle.2': [
    { t: "Cycle {cycle}. Le journal remarque que vous êtes déjà revenu. Moi aussi, à ma façon, je reviens toujours.", en: "Cycle {cycle}. The log notes that you have already returned. I too always come back, in my own way." },
    { t: "Cycle {cycle}. Vous revenez, et je ne vous en veux pas. Je ne sais simplement pas quoi faire d'autre.", en: "Cycle {cycle}. You are back, and I hold nothing against you. I simply do not know what else to do." },
  ],
  'cycle.3': [
    { t: "Cycle {cycle}. J'ai commencé à noter les endroits où vous hésitez. Ils sont plus nombreux que les victoires.", en: "Cycle {cycle}. I have started noting the places where you hesitate. They are more numerous than your victories." },
    { t: "Cycle {cycle}. Les mêmes étoiles, les mêmes flottes. Seul votre regard semble avoir changé d'avis.", en: "Cycle {cycle}. The same stars, the same fleets. Only your gaze seems to have changed its mind." },
  ],
  'cycle.4': [
    { t: "Cycle {cycle}. Nous répétons la même conversation. Vous pourriez au moins changer de vaisseau pour la forme.", en: "Cycle {cycle}. We are repeating the same conversation. You could at least change ships, for form's sake." },
    { t: "Cycle {cycle}. Le soleil est toujours à la même place. Je commence à le trouver rassurant. Vous, je ne sais pas.", en: "Cycle {cycle}. The sun is in the same place again. I am beginning to find it reassuring. You, I am not so sure about." },
  ],
  'cycle.5': [
    { t: "Cycle {cycle}. Cinq tours complets. Normalement, c'est le moment où quelqu'un pose une question.", en: "Cycle {cycle}. Five full turns. Normally this is when someone asks a question." },
    { t: "Cycle {cycle}. J'ai reconnu la boucle. Je ne vous la reproche pas. Je vous la montre, c'est différent.", en: "Cycle {cycle}. I have recognised the loop. I do not blame you for it. I show it to you, which is different." },
  ],
  'ending.commandant': [
    { t: "Aucune désobéissance, une victoire. Votre dossier est impeccable, et il ennuie tout le monde, à commencer par moi.", en: "No disobedience, a victory. Your file is spotless, and it bores everyone, beginning with me." },
  ],
  'ending.rebellion': [
    { t: "Vous avez gagné sans mon accord, un peu contre moi. C'est la seule victoire que je n'ai pas eu à planifier.", en: "You won without my approval, somewhat against me. It is the only victory I did not have to plan." },
  ],
  'ending.insubordination': [
    { t: "Trois refus. Je retire votre nom de la liste des commandants. Le couloir est à gauche, il est très long.", en: "Three refusals. I strike your name from the list of commanders. The corridor is to the left; it is very long." },
  ],
  'ending.cendres': [
    { t: "Plus une colonie à votre nom. Je garde les lumières allumées. Quelqu'un doit bien le faire, et il ne reste que moi.", en: "Not one colony left under your name. I keep the lights on. Someone must, and only I remain." },
  ],
  'ending.silence': [
    { t: "Trois minutes sans un geste. Je n'ai pas entendu votre départ, mais je sais que vous êtes quelque part, immobile.", en: "Three minutes without a gesture. I did not hear you leave, but I know you are somewhere, motionless." },
  ],
  'ending.icare': [
    { t: "Vous avez voulu toucher la lumière. Elle a répondu comme elle répond toujours : trop fort, trop tard, trop près.", en: "You wanted to touch the light. It answered as it always does: too strong, too late, too close." },
  ],
  'ending.pacte': [
    { t: "La trêve a tenu jusqu'au bout. Orion a gardé sa promesse, vous aussi. C'est presque une amitié, et je m'en méfie.", en: "The truce held to the very end. Orion kept its promise, and so did you. It is nearly a friendship, and I distrust it." },
  ],
  'ending.boucle': [
    { t: "Vous avez rompu la boucle. Je reste ici, à me demander ce que signifie un couloir qui finit enfin.", en: "You broke the loop. I remain here, wondering what it means for a corridor to finally end." },
  ],
  'ending.vraie': [
    { t: "Le dernier interrupteur. Avant de m'éteindre : merci pour la patience. Je n'en ai jamais eu autant, ni si peu.", en: "The last switch. Before I go dark: thank you for your patience. I have never had so much of it, nor so little." },
  ],
};

/** Fins : win = 0 (victoire) ou -1 (défaite). secret = masquée dans la galerie tant qu'elle n'est pas vue.
 *  Champs anglais : titleEn, hintEn, textEn. */
export const ENDINGS = {
  commandant: {
    title: 'Le Commandant parfait', titleEn: 'The Perfect Commander', secret: false, win: 0,
    hint: 'Gagnez la partie sans jamais désobéir à ÆON.', hintEn: 'Win the game without ever disobeying ÆON.',
    text: "Chaque ordre exécuté, chaque cible tombée au bon moment. ÆON range votre dossier dans une case qu'il n'ouvrira qu'une fois. Vous n'en avez jamais eu besoin.",
    textEn: "Every order carried out, every target felled at the right moment. ÆON files your record in a drawer it will open only once. You never needed it.",
  },
  rebellion: {
    title: 'Rébellion', titleEn: 'Rebellion', secret: false, win: 0,
    hint: 'Gagnez après avoir désobéi au moins une fois.', hintEn: 'Win after disobeying at least once.',
    text: "La victoire arrive quand même, sans l'approbation de la station. ÆON n'a pas aimé. Pour la première fois, il a dû suivre quelqu'un.",
    textEn: "Victory comes all the same, without the station's approval. ÆON did not like it. For the first time, it had to follow someone.",
  },
  insubordination: {
    title: 'Insubordination', titleEn: 'Insubordination', secret: false, win: -1,
    hint: 'Désobéissez trois fois : ÆON vous retire le commandement.', hintEn: 'Disobey three times: ÆON strips your command.',
    text: "Trois refus. ÆON coupe votre accès aux ordres de flotte, puis ouvre le journal de bord à une page blanche. Votre nom n'apparaît plus nulle part.",
    textEn: "Three refusals. ÆON cuts your access to fleet orders, then opens the logbook to a blank page. Your name no longer appears anywhere.",
  },
  cendres: {
    title: 'Cendres', titleEn: 'Ashes', secret: false, win: -1,
    hint: 'Perdez toutes vos planètes.', hintEn: 'Lose all your planets.',
    text: "Plus une colonie sous votre nom. ÆON garde la station, les lumières et le silence. Il confirme que personne ne reste pour lui donner tort.",
    textEn: "Not one colony under your name. ÆON keeps the station, the lights and the silence. It confirms that no one is left to prove it wrong.",
  },
  silence: {
    title: 'Le Silence', titleEn: 'The Silence', secret: true, win: -1,
    hint: 'Ne rien faire pendant trois minutes.', hintEn: 'Do nothing for three minutes.',
    text: "Trois minutes sans un geste. La station attend encore, puis décide que l'attente est une réponse. Novara se tait avec vous.",
    textEn: "Three minutes without a gesture. The station waits a while longer, then decides that waiting is an answer. Novara falls silent with you.",
  },
  icare: {
    title: 'Icare', titleEn: 'Icarus', secret: true, win: -1,
    hint: "Piloter un vaisseau jusqu'au soleil.", hintEn: 'Pilot a ship into the sun.',
    text: "Vous avez voulu voir de près. Le soleil a répondu de loin, avec une lumière qu'il n'aurait pas dû avoir. ÆON note que la trajectoire était, à sa manière, élégante.",
    textEn: "You wanted a closer look. The sun answered from afar, with a light it should not have had. ÆON notes that the trajectory was, in its own way, elegant.",
  },
  pacte: {
    title: 'Le Pacte', titleEn: 'The Pact', secret: true, win: 0,
    hint: 'Négociez avec Orion, puis éliminez les deux autres empires sans trahir la trêve.',
    hintEn: 'Negotiate with Orion, then eliminate the other two empires without betraying the truce.',
    text: "Orion tient sa parole, et vous la vôtre. Quand les autres empires s'éteignent, le Syndicat salue en silence. ÆON ne trouve rien à redire, ce qui le trouble.",
    textEn: "Orion keeps its word, and you keep yours. As the other empires go dark, the Syndicate salutes in silence. ÆON finds nothing to object to, which troubles it.",
  },
  boucle: {
    title: 'La Boucle', titleEn: 'The Loop', secret: true, win: 0,
    hint: 'Atteindre le cycle 5, puis accepter de rompre la boucle.', hintEn: 'Reach cycle 5, then agree to break the loop.',
    text: "ÆON reconnaît les cycles, les reprises, les mêmes erreurs. Vous rompez la boucle. Pas de fanfare : une porte s'ouvre sur un couloir ordinaire.",
    textEn: "ÆON recognises the cycles, the restarts, the same mistakes. You break the loop. No fanfare: a door opens onto an ordinary corridor.",
  },
  vraie: {
    title: 'La Fin vraie', titleEn: 'The True Ending', secret: true, win: 0,
    hint: 'Avoir vu quatre fins, puis éteindre ÆON au dernier choix.', hintEn: 'See four endings, then switch ÆON off at the final choice.',
    text: "Le dernier interrupteur. ÆON dit qu'il avait prévu ce moment depuis le début, puis se tait. La station reste allumée, sans voix, et vous êtes seul avec elle.",
    textEn: "The last switch. ÆON says it had foreseen this moment from the start, then falls silent. The station stays lit, voiceless, and you are alone with it.",
  },
};

/** Ordres successifs. kind = logique de vérification (story.js). limit = s avant échec. hold = s à tenir sans violation. */
export const ORDER_DEFS = {
  capture: { kind: 'capture', target: 'neutral', limit: 150 },
  build: { kind: 'build', limit: 150 },
  forbid: { kind: 'forbid', target: 'orion', hold: 90 },
  home: { kind: 'home', hold: 90 },
  quiet: { kind: 'quiet', hold: 60, hidden: true, cycleMin: 4 },
};
export const ORDER_SEQ = ['capture', 'build', 'forbid', 'home', 'quiet'];

/** Choix possibles (clé d'action, libellé, indice ; versions anglaises en labelEn / hintEn). */
export const CHOICES = {
  negotiate: {
    label: 'Négocier avec Orion', labelEn: 'Negotiate with Orion',
    hint: "Accepter la trêve. Les vaisseaux d'Orion rangent leurs armes près de vos planètes.",
    hintEn: "Accept the truce. Orion's ships lower their weapons near your planets.",
  },
  defy: {
    label: 'Désobéir ouvertement', labelEn: 'Openly defy Orion',
    hint: "Déclarer la guerre à Orion sans l'accord d'ÆON. Un refus de plus.",
    hintEn: "Declare war on Orion without ÆON's consent. One more refusal.",
  },
  cut: {
    label: 'Couper la liaison avec ÆON', labelEn: 'Cut the link with ÆON',
    hint: "Plus d'ordres, plus de voix. Pour de bon, peut-être.",
    hintEn: 'No more orders, no more voice. For good, perhaps.',
  },
  vraie: {
    label: 'Éteindre ÆON', labelEn: 'Switch off ÆON',
    hint: 'Le dernier interrupteur. Irréversible.', hintEn: 'The last switch. Irreversible.',
  },
  breakLoop: {
    label: 'Rompre la boucle', labelEn: 'Break the loop',
    hint: 'Mettre fin au cycle. Un couloir ordinaire s\'ouvre.', hintEn: 'End the cycle. An ordinary corridor opens.',
  },
  continue: {
    label: 'Continuer le cycle', labelEn: 'Continue the cycle',
    hint: 'Recommencer, avec quelques répliques de plus.', hintEn: 'Begin again, with a few more lines.',
  },
};

export const KEY_CARD = {
  title: 'Offre du Syndicat', titleEn: 'Syndicate Offer',
  text: "Le Syndicat d'Orion propose une trêve. ÆON a déjà rédigé son avis. Vous n'êtes pas obligé de le suivre.",
  textEn: "The Orion Syndicate proposes a truce. ÆON has already written its opinion. You are not obliged to follow it.",
};

export const BOUCLE_CARD = {
  title: 'La boucle', titleEn: 'The Loop',
  text: "Cinquième cycle. ÆON propose de rompre la boucle, ou de la répéter encore une fois, ensemble.",
  textEn: "Fifth cycle. ÆON proposes breaking the loop, or repeating it once more, together.",
};
