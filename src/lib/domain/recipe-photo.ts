// Recipe photos: filled in at step 2 of the photo capture build. Types the store already refers to.
import type { RecipeLine } from "../types";

/** A house sub-recipe (a sauce, a dough): its own lines for the batch it makes, used as one line in a dish. */
export interface SubRecipe { id: string; name: string; yieldQty: number; yieldUnit: "kg" | "l"; lines: RecipeLine[]; by: string; at: string; fromPhoto?: string; story?: string }
