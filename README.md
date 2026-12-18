# HomeBank

Application de gestion de finances personnelles inspirée de [HomeBank](http://www.homebank.free.fr/),
avec un backend **Java / Spring Boot** et un frontend **Vue.js 3**.

## Fonctionnalités

- **Comptes** (courant, épargne, espèces, carte de crédit, placement) : solde courant, opérations
  à traiter par compte, archivage,
  virements entre comptes, rapprochement avec un relevé et ajustement de solde
- **Transactions** : saisie et modification directement dans la liste, solde après chaque opération
  (liste filtrée sur un compte), duplication (bouton ou
  touche `D`, nouvelle transaction pré-remplie datée du jour), division en deux parties,
  modification en masse, statut « à traiter » / validée, dépenses périodiques et transactions
  exceptionnelles (exclues des tableaux de bord), avertissement en cas de double saisie
- **Annuler la dernière action** (bandeau de 10 s, ou `Ctrl+Z`) sur toutes les pages : création,
  modification, suppression, division, virement, archivage, rapprochement, ajustement de solde,
  suggestions périodiques et doublons ignorés, catégorisation automatique des tiers, fusions de tiers
  et de catégories
- **Recherche** : tiers, catégorie, mémo, libellé du relevé importé ou montant, plusieurs critères séparés par `;`,
  correspondance exacte entre guillemets, comparaison de montant (`> 100`, `>= 100`, `< -20`, `<= -20`,
  `= 1 042,50`)
- **Catégories et sous-catégories** (deux niveaux) : catégories masquées, catégories annuelles
  (lissées sur 12 mois), fusion, accès direct aux transactions de chaque catégorie
- **Tiers** : reconnaissance par motif à l'import, catégorie par défaut, catégorisation automatique, fusion,
  filtre des tiers inutilisés et suppression groupée ; le nombre de transactions ouvre leur liste ;
  nettoyage avec aperçu des faux tiers copiés d'un libellé de virement ou d'ajustement
- **Prêts** : échéancier d'amortissement, capital restant dû, intérêts totaux
- **Tableau de bord** : évolution et prévision du solde, épargne mensuelle, répartition des dépenses,
  cartes repliables (état mémorisé), couleur fixe par catégorie (la même dans les puces, la
  répartition et les tableaux),
  analyse mensuelle par catégorie avec comparaison aux mêmes 12 mois de l'année précédente (colonnes
  « 12 mois préc. » et « Évol. », ligne « vs … » des cartes du haut), export PDF automatique par
  l'application de bureau (à chaque rapprochement validé et à sa fermeture) dans `tableau-de-bord.pdf`
  (A4 : soldes, comptes et évolution du solde, tableaux de 12 mois en paysage dès la page 2, puis page Prêts avec la courbe du capital restant dû)
- **Sauvegarde complète** (page Importer, ou `Ctrl+K` « Télécharger une sauvegarde ») : un fichier JSON
  de toutes les données, restaurable tel quel (les données remplacées sont d'abord sauvegardées, et
  « Annuler » les remet en place). Une sauvegarde est aussi écrite automatiquement au premier démarrage
  de chaque jour dans le sous-dossier `sauvegardes/` du dossier de sortie (30 conservées) : celui de la
  variable d'environnement `EXPORT_DOSSIER_SORTIE`, sinon `export/sortie/` ; voir `sauvegarde.*` dans
  `application.properties`. Ce dossier contient toutes les données bancaires
- **Transactions d'un compte** : en-tête avec le solde, les opérations à traiter et la date jusqu'à
  laquelle tout est validé
- **Export CSV** des transactions affichées (filtres et recherche compris), au format d'import
- **Import CSV/QIF** avec détection des doublons et bouton « Annuler cet import » (les transactions
  créées sont supprimées, le relevé peut être réimporté) :
  - CSV au format d'export HomeBank (`date;paymode;info;payee;memo;amount;category;tags`, tags ignorés)
  - CSV brut téléchargé depuis une banque, colonnes reconnues par leur nom
    (`Date;Libellé;Montant` ou `Date;Date de valeur;Débit;Crédit;Libellé;Solde`, par exemple)
  - QIF (Quicken Interchange Format)
  - Encodages reconnus : UTF-8, Windows-1252 et UTF-16 (avec sa marque en début de fichier)
- Page **Doublons** et suggestions de **transactions périodiques**
- Palette de commandes (`Ctrl+K`), raccourcis clavier (`?`), thèmes clair/sombre

Tous les montants sont en euros (une seule devise).

Non inclus (pistes d'évolution) : opérations planifiées générées automatiquement, multi-utilisateurs.

**Pas de budgets** : budgets mensuels, enveloppes, objectifs par catégorie et toute fonctionnalité
de ce genre sont exclus par choix du propriétaire de l'application. Ne pas les proposer ni les
ajouter.

Deux comptes ne peuvent pas porter le même nom (casse ignorée).
Une transaction saisie ne peut pas avoir un montant nul (une ligne importée à 0 reste modifiable).
Les champs texte (noms, mémos, notes) sont limités à 255 caractères ; à l'import, un mémo ou un
libellé plus long est tronqué plutôt que de faire rejeter la ligne.

## Architecture

```
homebank/
├── backend/     Spring Boot 4 (Java 25), API REST, PostgreSQL via JPA/Hibernate
└── frontend/    Vue 3 + Vite, Chart.js pour les graphiques
```

## Prérequis

- Java 25+ (`JAVA_HOME` doit pointer dessus) et Maven (ou utilisez le wrapper `mvnw` si vous en ajoutez un)
- Node.js 18+ et npm
- PostgreSQL 14+ (local ou distant)

## 1. Préparer la base de données

```sql
CREATE DATABASE homebank;
CREATE USER homebank WITH PASSWORD 'homebank';
GRANT ALL PRIVILEGES ON DATABASE homebank TO homebank;
```

Le schéma des tables est créé au démarrage du backend par **Flyway**, à partir des scripts
versionnés de `backend/src/main/resources/db/migration`. Une base existante, créée par une
version précédente (Hibernate `ddl-auto=update`), est simplement enregistrée en version 1
sans qu'aucune donnée ne soit modifiée. Hibernate vérifie ensuite que le schéma correspond
aux entités (`ddl-auto=validate`) ; en cas de blocage au démarrage, `JPA_DDL_AUTO=update`
rétablit temporairement l'ancien comportement.

Vous pouvez surcharger la connexion via variables d'environnement :

```bash
export DB_URL=jdbc:postgresql://localhost:5432/homebank
export DB_USER=homebank
export DB_PASSWORD=homebank
```

## 2. Lancer le backend

```bash
cd backend
mvn spring-boot:run
```

L'API démarre sur **http://127.0.0.1:8080**. Vérifiez avec :

```bash
curl http://127.0.0.1:8080/api/accounts
```

Elle n'écoute que sur la boucle locale : l'API n'a pas d'authentification, et un autre appareil
du réseau ne doit pas pouvoir lire les comptes. Elle refuse aussi toute requête dont l'en-tête
`Host` n'est pas local, pour qu'un site web ne puisse pas l'atteindre par « DNS rebinding ». Pour
l'ouvrir volontairement au réseau, définir `SERVER_ADDRESS=0.0.0.0` avant de lancer le backend
(ce contrôle est alors désactivé).

## 3. Lancer le frontend

```bash
cd frontend
npm install
npm run dev
```

L'application est disponible sur **http://localhost:5173** (le proxy Vite redirige
automatiquement `/api/*` vers le backend sur le port 8080).

## 4. Premiers pas dans l'application

1. Onglet **Comptes** : créez au moins un compte (nom, type, solde initial).
2. Onglet **Catégories** : créez vos catégories et sous-catégories (ex : "Alimentation" > "Supermarché").
3. Onglet **Transactions** : ajoutez vos opérations, ou passez par **Import CSV/QIF**
   pour charger un relevé exporté depuis HomeBank ou votre banque.
4. **Tableau de bord** : naviguez de mois en mois (flèches ou `←` / `→`) pour visualiser vos
   dépenses et revenus ; un clic sur un montant ouvre les transactions correspondantes.

## Format d'import CSV (HomeBank)

Chaque ligne (séparateur `;`) :

```
date;paymode;info;payee;memo;amount;category;tags
14-08-26;1;;Supermarché Dupont;Courses semaine;-54.30;Alimentation:Supermarché;
```

- `date` : `jj-mm-aa`, `jj-mm-aaaa` ou `jj/mm/aaaa`
- `amount` : négatif pour une dépense, positif pour un revenu (`,` ou `.` acceptés comme séparateur décimal)
- `category` : `Parent:Enfant` pour cibler une sous-catégorie (créée automatiquement si elle n'existe pas)

Le séparateur est détecté sur la première ligne : `;` par défaut, sinon tabulation ou `,` (montants
à virgule décimale alors entre guillemets). Le bouton **Exporter en CSV** de la page Transactions
produit ce même format (colonne `info` = nom du compte), réimportable tel quel.

## Format d'import QIF

Champs reconnus : `D` (date), `T`/`U` (montant), `P` (tiers), `M` (mémo), `L` (catégorie), `^` (fin d'enregistrement),
dans les sections `!Type:Bank`, `!Type:CCard` (carte de crédit), `!Type:Cash`, `!Type:Oth A` et `!Type:Oth L`
(les autres sections, catégories ou placements, sont ignorées).

## Build de production

```bash
# Backend : génère un jar exécutable
cd backend && mvn clean package
java -jar target/homebank-1.0.0.jar

# Frontend : génère les fichiers statiques dans frontend/dist
cd frontend && npm run build
```

Pour la prod, servez `frontend/dist` derrière un reverse proxy (nginx, etc.) qui redirige
`/api/*` vers le backend Spring Boot, ou packagez le build Vue dans
`backend/src/main/resources/static` pour tout servir depuis le même jar.

## Démo web (sans serveur)

Version de l'interface qui tourne seule dans un navigateur, avec les données
fictives du profil `test`. Les modifications (transactions, catégories, tiers,
comptes, prêts) sont gardées en mémoire le temps de la visite : soldes et
rapports sont recalculés dans le navigateur (`frontend/src/demo/`), et tout
repart des données de départ au rechargement. Les dates sont décalées pour
que la démo montre toujours une activité récente. Import, rapprochement et
sauvegarde n'y sont pas disponibles.

1. Lancer le backend en profil test (H2 en mémoire, jamais la vraie base),
   par exemple sur le port 18291 :
   `java -jar homebank-1.0.0.jar --spring.profiles.active=test --server.port=18291`
2. Enregistrer les données de départ : `node scripts/enregistrer-demo-web.mjs` dans
   `frontend/` (écrit `frontend/demo-web/donnees-demo.json`).
3. Construire : `npm run build:demo-web` (résultat dans `frontend/dist-demo-web/`,
   à héberger tel quel comme site statique).

Les calculs de la démo (`frontend/src/demo/rapportsDemo.js`) reprennent les
règles du backend : après une modification de ces règles côté Java,
`npm run verifier:demo-web` dans `frontend/` les compare au vrai serveur. Le
script démarre lui-même un serveur jetable en profil test (jar construit par
`mvn package -DskipTests`), compare soldes, rapports de chaque mois et détail
des cases avant et après une série de modifications, et échoue au moindre écart.

## Application de bureau (`desktop/`, raccourci « HomeBank » du menu Démarrer)

La façon de lancer HomeBank au quotidien : une vraie application Windows (Electron), avec sa propre
fenêtre, son nom et son icône dans la barre des tâches et le menu Démarrer. Elle démarre le serveur
elle-même ; IntelliJ (« All TEST », « All PROD ») reste réservé au développement.

```bash
cd desktop
npm install              # une seule fois
npm run construire       # à relancer après chaque modification du code (~2 min 30)
npm run construire -- --demo   # version de démonstration (base de test), voir plus bas
npm test                 # tests de desktop/
```

- **Construction** (`desktop/scripts/construire.mjs`) : interface compilée, serveur compilé avec son
  contexte Spring précalculé (`mvn -Papplication`, dans `backend/target-application`), Java 25 réduit
  aux modules utiles, cache AOT de Java préparé par un démarrage d'entraînement (lectures seulement),
  puis le raccourci « HomeBank » du menu Démarrer (`npm run construire -- --raccourci` pour ne refaire
  que lui). JDK 25 requis (`HOMEBANK_JDK` sinon le plus récent d'Eclipse Adoptium). Rien n'est compilé
  au lancement : c'est ce qui la rend rapide.
- **Lancement** : l'interface s'affiche en ~0,7 s, lue sur le disque à l'adresse `homebank://app/`
  (`desktop/src/protocole.js`), pendant que le serveur démarre (~1,9 s sur la vraie base) : ses appels
  `/api` lui sont relayés et patientent jusqu'à ce qu'il réponde. Le serveur sert aussi l'interface
  (`homebank.interface.dossier`, voir `config/InterfaceCompilee`) pour l'export PDF. Polices livrées
  avec l'interface (`@fontsource-variable`), plus de Google Fonts. Port **8090**, distinct de 8080 :
  IntelliJ peut tourner en même temps.
- **Une seule instance** : relancer HomeBank ramène la fenêtre existante au premier plan.
- **Export PDF** : à la fermeture et après chaque rapprochement validé, le PDF du tableau de bord
  (avec la page Prêts) est produit par une fenêtre invisible de l'application (`desktop/src/exportPdf.js`, ~3 s, durée de
  chaque étape dans le journal), puis tout s'arrête. Relancer pendant ce temps rouvre la même fenêtre.
  Arrêt de Windows avec HomeBank ouvert : l'arrêt patiente le temps de cette même fermeture (écran
  « HomeBank empêche l'arrêt » quelques secondes), au lieu de perdre l'export. Dans un navigateur
  (serveur de dev), il n'y a pas d'export PDF.
- **Dossier de sortie** (PDF et sauvegardes quotidiennes) : celui de la variable d'environnement
  `EXPORT_DOSSIER_SORTIE`, sinon `export/sortie/` à la racine du projet. Il n'est envoyé sur Google
  Drive que si Google Drive pour ordinateur tourne : l'application le démarre s'il était fermé.
- **Fenêtre** : taille, position, écran, état agrandi et zoom (Ctrl +/-) retrouvés au lancement
  suivant (`reglages.json` dans `%APPDATA%\HomeBank`, voir `desktop/src/reglages.js`) ; agrandie
  sur l'écran principal au premier lancement ou si son écran a été débranché.
- **Journaux** : `logs/application.log` (application) et `logs/application-serveur.log` (serveur).
- **Démonstration** (`--demo`) : profil `test` (base H2 en mémoire), port 18090, PDF et journaux dans
  `desktop/out/demo-donnees` ; elle ne touche ni la vraie base ni le dossier synchronisé.
- Les réglages de l'interface (thème…) sont propres à l'application : à redéfinir une fois.

Dans un navigateur (serveur de dev), une seule fenêtre est active à la fois : une deuxième (Ctrl+N,
lien ouvert dans une nouvelle fenêtre…) affiche « HomeBank est déjà ouvert » sans rien charger,
prend le relais dès que l'autre est fermée, ou tout de suite avec « Utiliser cette fenêtre »
(`frontend/src/services/singleWindow.js`).
