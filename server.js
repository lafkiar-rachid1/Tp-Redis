const express = require("express");
const { MongoClient } = require("mongodb");
const { createClient } = require("redis");
const { performance } = require("node:perf_hooks");

const app = express();
const port = Number(process.env.PORT) || 3000;
const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const mongoDatabase = process.env.MONGODB_DATABASE || "products_api";
const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
const cacheTtlSeconds = Number(process.env.CACHE_TTL_SECONDS) || 60;
const cachePrefix = "products:";

const mongoClient = new MongoClient(mongoUri);
const redisClient = createClient({ url: redisUrl });

redisClient.on("error", (error) => {
  console.error("Erreur Redis :", error);
});

function parseNonNegativeInteger(value, defaultValue, name) {
  if (value === undefined) {
    return defaultValue;
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new RangeError(`Le paramètre ${name} doit être un entier positif ou nul.`);
  }

  return parsed;
}

app.get("/seed/products", async (_req, res) => {
  try {
    const response = await fetch("https://dummyjson.com/products?limit=0");
    if (!response.ok) {
      throw new Error(`DummyJSON a répondu avec le statut ${response.status}.`);
    }

    const data = await response.json();
    if (!Array.isArray(data.products)) {
      throw new Error("La réponse de DummyJSON ne contient pas de liste de produits.");
    }

    const products = mongoClient
      .db(mongoDatabase)
      .collection("products");
    await products.createIndex({ id: 1 }, { unique: true });

    let inserted = 0;
    if (data.products.length > 0) {
      const result = await products.bulkWrite(
        data.products.map((product) => ({
          updateOne: {
            filter: { id: product.id },
            update: { $setOnInsert: product },
            upsert: true
          }
        })),
        { ordered: false }
      );
      inserted = result.upsertedCount;
    }

    let cursor = "0";
    do {
      const result = await redisClient.scan(cursor, {
        MATCH: `${cachePrefix}*`,
        COUNT: 100
      });
      cursor = result.cursor;
      if (result.keys.length > 0) {
        await redisClient.del(result.keys);
      }
    } while (cursor !== "0");

    res.json({
      message: "Produits DummyJSON ajoutés s'ils n'existaient pas.",
      total: data.products.length,
      inserted
    });
  } catch (error) {
    console.error("Erreur lors du seed des produits :", error);
    res.status(500).json({ error: "Impossible de charger les produits." });
  }
});

app.get("/products", async (req, res) => {
  const startedAt = performance.now();

  try {
    const limit = parseNonNegativeInteger(req.query.limit, 10, "limit");
    const skip = parseNonNegativeInteger(req.query.skip, 0, "skip");
    const cacheKey = `${cachePrefix}${req.originalUrl}`;
    const cachedProducts = await redisClient.get(cacheKey);

    if (cachedProducts !== null) {
      return res.json({
        ...JSON.parse(cachedProducts),
        cache: "HIT",
        duration: Number((performance.now() - startedAt).toFixed(2))
      });
    }

    const collection = mongoClient
      .db(mongoDatabase)
      .collection("products");
    const [products, total] = await Promise.all([
      limit === 0
        ? Promise.resolve([])
        : collection.find({}, { projection: { _id: 0 } })
          .sort({ id: 1 })
          .skip(skip)
          .limit(limit)
          .toArray(),
      collection.countDocuments()
    ]);

    const result = { products, total, skip, limit };
    await redisClient.set(cacheKey, JSON.stringify(result), {
      EX: cacheTtlSeconds
    });

    res.json({
      ...result,
      cache: "MISS",
      duration: Number((performance.now() - startedAt).toFixed(2))
    });
  } catch (error) {
    if (error instanceof RangeError) {
      return res.status(400).json({ error: error.message });
    }

    console.error("Erreur lors de la récupération des produits :", error);
    res.status(500).json({ error: "Impossible de récupérer les produits." });
  }
});

async function startServer() {
  await Promise.all([mongoClient.connect(), redisClient.connect()]);
  app.listen(port, () => {
    console.log(`API disponible sur http://localhost:${port}`);
  });
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error("Impossible de démarrer l'API :", error);
    process.exitCode = 1;
  });
}

module.exports = { app, startServer };
