import "./config/envConfig.js";
import { Pinecone } from "@pinecone-database/pinecone";

const apiKey = process.env.PINECONE_API_KEY?.trim();
const indexName = process.env.PINECONE_INDEX_NAME?.trim() || "pulseworks-vectors-2048";

if (!apiKey) {
  console.error("PINECONE_API_KEY is missing. Add it to your .env file before creating the index.");
  process.exit(1);
}

const pc = new Pinecone({ apiKey });

async function createIndex() {
  try {
    const existing = await pc.indexes.list();
    const alreadyExists = (existing?.indexes ?? []).some((item) => item.name === indexName);
    if (alreadyExists) {
      console.log(`Pinecone index "${indexName}" already exists.`);
      return;
    }

    await pc.indexes.create({
      name: indexName,
      schema: {
        fields: {
          _values: {
            type: "dense_vector",
            dimension: 2048,
            metric: "cosine",
          },
        },
      },
      deployment: {
        deploymentType: "managed",
        cloud: "aws",
        region: "us-east-1",
      },
      waitUntilReady: true,
    });

    console.log(`Pinecone index "${indexName}" created successfully.`);
  } catch (error) {
    console.error("Pinecone index creation failed:", error);
    process.exitCode = 1;
  }
}

createIndex();
