import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../db";
import { productionCards, productionImages } from "../db/schema";

const PICTURE = /\/api\/production\/images\/([0-9a-f-]{36})/g;

// Deletes the pictures of removed cards. Call it after the cards are gone: a picture another card still shows is kept.
export async function deletePicturesOf(details: string[], organizationId: string) {
  const ids = [...new Set(details.flatMap(text => [...text.matchAll(PICTURE)].map(match => match[1])))];
  if (!ids.length) return;
  await getDb().delete(productionImages).where(and(
    eq(productionImages.organizationId, organizationId),
    inArray(productionImages.id, ids),
    sql`NOT EXISTS (SELECT 1 FROM ${productionCards} WHERE position(${productionImages.id} in ${productionCards.details}) > 0)`,
  ));
}
