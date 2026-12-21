# Audit des poses de la V23 SNES

L’audit utilise l’archive compilée servie par Vercel. Il couvre huit duels, rejoués en inversant les deux joueurs, avec les seize combattants. Le script relève l’action native et les PV à chaque image. Les captures portent sur des images précises du combat, au format natif de 256 × 224 pixels.

## Goku Ultra Instinct contre Beerus

| État | Observation en V23 | Critère pour la prochaine révision |
| --- | --- | --- |
| Goku UI au neutre | Jambes très écartées, buste engagé et deux poings prêts à frapper. La silhouette évoque une garde de duel classique. | Chercher un axe calme et des épaules relâchées, avec une tension lisible au moment de l’esquive ou du contre. [Présentation d’Ultra Instinct par Bandai Namco](https://www.bandainamcoent.com/pt_br/news/dbfz-dlc-ultra-instinct-goku) |
| Goku UI au saut | Genou remonté et appuis rapprochés. La silhouette se compacte aussi sur les images natives. | Comparer la tête, le buste et les segments de jambe entre neutre, impulsion et sommet. Conserver les proportions et la taille apparente du corps quand la jambe se replie. |
| Beerus au neutre | Genoux fléchis, épaules relevées et avant-bras disposés comme pour parer. | Viser le neutre demandé, bras croisés et haut du corps relâché. Réserver la tête rentrée et la fermeture du buste à la garde. [Portrait officiel de Beerus](https://en.dragon-ball-official.com/news/01_689.html) |
| Beerus au saut | Buste rejeté en arrière, tête relevée et bassin en avant. Le saut `0x19` laisse les PV intacts. Lors du coup reçu au sol, Beerus prend un appui plus large et se penche vers l’avant. L’état est `0x2f` et il perd 18 PV dans ce duel. | Revoir la silhouette de l’impulsion et de la montée pour que l’intention du saut se lise dès le départ. |
| Beerus en marche | Les appuis alternent sur les images échantillonnées. Le haut du corps reste fermé, comme dans la garde du neutre. | Décaler le transfert du poids, le contact du pied et le mouvement de la queue. Évaluer toute la boucle en vitesse réelle, puis vérifier le raccord marche → neutre et l’orientation opposée. |

Le saut de Goku UI passe par `0x04` et revient au neutre à l’image 63. Beerus revient au neutre à l’image 51. Le coup de pied aérien prend également un état distinct chez chacun, `0x209` pour Goku et `0x25d` pour Beerus. Les deux côtés donnent les mêmes traces pour ce duel.

## Résultats sur le roster

- Les 32 passages individuels ont déclenché le neutre, la marche avant, la marche arrière, un saut volontaire, un coup de pied aérien et un impact au sol. Les sauts seuls et les essais de coup de pied en l’air ont laissé les PV du personnage piloté intacts.
- Huit combattants passent par le saut `0x04`, sept par `0x19`, et Goku Blue par `0x0a`. Ces codes groupent le comportement moteur. Les dessins peuvent diverger entre combattants à l’intérieur d’un groupe.
- La revue visuelle compare le neutre et deux images de saut pour chacun des seize combattants. Hit relève les deux poings au neutre. Golden Frieza et Black Frieza adoptent tous deux la même silhouette en boule et la conservent sur les deux images de saut. Jiren croise déjà les bras au neutre et ouvre la silhouette à l’envol. Ces observations guident une revue des boucles complètes.
- Le bouton de vol pressé pendant le saut, suivi d’un déplacement, a donné la même suite de codes que le saut seul. Ce scénario reste à remplacer par une transition de vol confirmée. La chute provoquée par un coup en l’air et la réception après cette chute restent également à tester.

## Attitudes et contresens à vérifier

Les indications de cette grille servent de critères de revue pour les dessins du projet. Les références éclairent le comportement des personnages. Les poses exactes, le rythme et le découpage restent des choix d’animation.

| Combattant | Lecture recherchée | Lecture à écarter |
| --- | --- | --- |
| Goku Ultra Instinct | Économie au neutre, appui mobile et réaction brève. [Bandai Namco](https://www.bandainamcoent.com/pt_br/news/dbfz-dlc-ultra-instinct-goku) | Deux poings montés en permanence, tête et buste qui paraissent rétrécir à l’impulsion. |
| Goku God | Axe léger, transfert rapide d’un appui à l’autre. [Bandai Namco](https://www.bandainamcoent.com/news/dragon-ball-the-breakers-season-4) | Décollage lourd ou buste rejeté comme après un impact. |
| Goku Blue | Appuis fermes et accélération nette au départ de l’attaque. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_970.html) | Même relâchement au neutre que Goku UI ou même préparation pour toutes les attaques. |
| Beerus | Neutre détendu, geste bref quand il agit, marche portée par le bassin. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_689.html) | Garde permanente, saut qui lit comme un recul subi, pieds qui glissent. |
| Jiren | Masse stable et frappe rapide, lisible dès le transfert de poids. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_3039.html) | Épaules qui se dérobent au décollage ou préparation qui amortit chaque accélération. |
| Golden Frieza | Vitesse et reprises rapides, avec queue et appuis qui accompagnent l’élan. [Bandai Namco](https://www.bandainamcoent.com/news/dragon-ball-the-breakers-season-8) | Même pose au neutre et au décollage, queue figée sur tout le cycle. |
| Hit | Attente contenue, main qui se découvre au moment de frapper, retour court. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_1858.html) | Poings constamment exposés, grande préparation qui annonce le contre. |
| Goku Black Rosé | Port assuré et gestes délibérés, avec une signature distincte de Goku au neutre. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_3039.html) | Même ligne d’épaules, mêmes mains et même rythme que Goku, distinction par la couleur seule. |
| Broly | Appuis lourds et élan ample, suivis par une réception qui absorbe la masse. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_2256.html) | Saut qui allège visuellement le corps, arrêt net sans transfert de poids. |
| Moro | Gestes économes, avec une préparation lisible pour la prise d’énergie. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_900.html) | Torse et mains ouverts de la même façon à l’attente, au saut et à la prise d’énergie. |
| Black Frieza | Attente stable, attaque brève et décision lisible au premier geste. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_1574.html) | Coups préparés longuement ou départ visuellement confondu avec Golden Frieza. |
| Vegeta Ultra Ego | Garde expansive et reprise vers l’avant après avoir encaissé. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_1574.html) | Buste constamment replié ou même pose sur la montée du saut et au recul de l’impact. |
| Gohan Beast | Concentration, montée de tension puis geste précis et bref. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_2398.html) | Cri ou charge permanente au neutre, départ de contre illisible. |
| Vegeta Blue | Garde compacte, appuis contrôlés et passage franc au geste offensif. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_971.html) | Même ouverture de poitrine et même reprise que Vegeta Ultra Ego. |
| Granolah | Regard et ligne de visée posés, mouvement bref avant le contact. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_4361.html) | Grandes rotations à tous les départs, silhouette de visée qui se confond avec la garde. |
| Trunks du futur | Passage identifiable entre attente, préparation et geste à l’épée. [Dragon Ball Official](https://en.dragon-ball-official.com/news/01_4421.html) | Main et poignée qui changent de position sans transition, même silhouette avant et après le dégainé. |

## Rejouer les tests

Depuis la racine du dépôt, utiliser le ZIP original et Node.js 22 ou 24. `--pair` limite le rejeu à Goku UI et Beerus. `--frames=répertoire` exporte des images locales du neutre, de la marche avant, du saut, du coup de pied en l’air et de l’impact. L’option ajoute aussi les images du scénario d’entrée de vol. Le JSON indique les codes et les PV perdus.

```sh
v23_audit_dir=$(mktemp -d)
unzip -p private/v23/DBS-SNES-V23-static.zip index.html > "$v23_audit_dir/index.html"
node tools/sprites/audit-v23-motion.cjs "$v23_audit_dir/index.html" \
  --frames="$v23_audit_dir/frames" > "$v23_audit_dir/trace.json"
```

## Modifier les poses puis publier

Pour remonter à la cause d’une anomalie, comparer le dessin HD, son export indexé et son placement à la même image de combat. Vérifier la tête, le buste et la longueur des segments, car le rectangle opaque change naturellement quand on replie une jambe. Vérifier ensuite le pivot, l’appui du pied qui porte le poids et les poses réellement lues entre impulsion, sommet et réception. Rejouer de chaque côté, à vitesse réelle et image par image. Pour la marche, suivre le pied qui porte le poids pendant que la caméra se déplace.

Le ZIP en ligne contient les patchs d’art, les identifiants des dessins et le jeu assemblé. La modification reproductible passe par la récupération des planches HD éditables, de la table des poses par état et du projet d’assemblage V23 de la session DBS SNES. La nouvelle archive peut alors passer par la [procédure de déploiement Vercel](deployment.md) sur le compte personnel.
