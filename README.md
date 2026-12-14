# La Guerre des Sucreries

Jeu de plateforme 3D jouable dans le navigateur, avec sa page d’accueil. Trois héros sucrés (Mallow, Gus, Mina), trois mondes (Collines Guimauve, Forêt Acidulée, Forteresse Cacao) et trois boss légumes.

## Lancer en local

```bash
python3 -m http.server 4173 --directory royaume-sucre/dist
```

Puis ouvrir http://localhost:4173.

## Mise en ligne

Le site est 100 % statique (HTML, CSS, JavaScript, Three.js r160 embarqué), sans étape de build.

- **Vercel** : importer le dépôt, laisser les réglages par défaut. `vercel.json` indique déjà le dossier publié (`royaume-sucre/dist`), sans installation ni build, avec les en-têtes de cache.
- **GitHub Pages** : publier la branche `main` à la racine, `index.html` redirige vers le jeu.

## Organisation

- `royaume-sucre/dist/index.html`, `style.css`, `app.js` : page d’accueil, dialogues, sauvegarde locale.
- `royaume-sucre/dist/game.js` : moteur du jeu (île aux portails, niveaux, boss, caméras, tactile, pause, rendu 4K).
- `royaume-sucre/dist/figurines.js` : personnages 3D.
- `royaume-sucre/dist/decor.js` : décors 3D des mondes.

## Commandes

ZQSD / WASD / flèches pour se déplacer, Espace pour sauter (double saut), F ou clic pour tirer, V pour changer de vue, P ou Échap pour la pause. Sur téléphone : joystick, glisser pour regarder, boutons de saut et de tir.
