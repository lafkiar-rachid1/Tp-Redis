# API Produits avec Express, MongoDB et Redis

API REST qui importe les produits de [DummyJSON](https://dummyjson.com/products) dans MongoDB et met en cache les réponses de `/products` avec Redis.

## Prérequis

- Node.js 18 ou plus récent
- MongoDB
- Redis

## Installation et lancement

```bash
npm install
npm start
```

Par défaut, l'API utilise MongoDB sur `mongodb://127.0.0.1:27017` et Redis sur `redis://127.0.0.1:6379`.
Ces valeurs peuvent être remplacées par les variables d'environnement :

| Variable | Valeur par défaut | Description |
| --- | --- | --- |
| `PORT` | `3000` | Port HTTP de l'API |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017` | URI de connexion MongoDB |
| `MONGODB_DATABASE` | `products_api` | Base MongoDB |
| `REDIS_URL` | `redis://127.0.0.1:6379` | URL de connexion Redis |
| `CACHE_TTL_SECONDS` | `60` | Durée de vie des entrées du cache |

## Endpoints

### `GET /seed/products`

Récupère tous les produits de DummyJSON et les ajoute dans MongoDB uniquement s'ils n'existent pas déjà. Les entrées du cache des produits sont supprimées après l'import.

### `GET /products?limit=10&skip=0`

Retourne les produits MongoDB triés par identifiant, avec pagination. `limit` et `skip` sont des entiers positifs ou nuls. Les valeurs par défaut sont `10` et `0`.

Chaque réponse contient `products`, `total`, `skip`, `limit`, `cache` et `duration`. `cache` vaut `HIT` si la réponse vient de Redis, sinon `MISS`; `duration` est exprimée en millisecondes.

Exemple :

```bash
curl "http://localhost:3000/products?limit=5&skip=0"
```
