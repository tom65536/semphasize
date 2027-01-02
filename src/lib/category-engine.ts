/** Finds passages that belong to a category, named by a line of a profile. */
import { ModelHolder } from "./engine";
import type { Entity } from "./gliner";
import type { EngineRequest, SearchReply, SemanticMatch } from "./protocol";

export interface CategoryModel {
  /** Entities of one text; `label` is the position in `labels`. */
  find(text: string, labels: readonly string[], threshold: number): Promise<Entity[]>;
}

/** Score from which on a hit gets the full color. */
const FULL_SCORE = 0.9;

export class CategoryEngine {
  private readonly holder: ModelHolder<CategoryModel>;

  constructor(load: (onProgress: (fraction: number) => void) => Promise<CategoryModel>) {
    this.holder = new ModelHolder(load);
  }

  async handle(request: EngineRequest): Promise<SearchReply> {
    switch (request.type) {
      case "ensureModel":
        return this.holder.ensure();
      case "clearCache":
        return this.holder.reset();
      case "search":
        return this.holder.use(async (model) => {
          const matches: SemanticMatch[] = [];
          // One run per profile: its categories compete for each passage.
          for (const [chunkIndex, chunk] of request.chunks.entries()) {
            for (const { id, phrases, threshold } of request.profiles) {
              const range = Math.max(FULL_SCORE - threshold, 0.01);
              for (const found of await model.find(chunk, phrases, threshold)) {
                const strength = Math.min((found.score - threshold) / range, 1);
                const { start, end, label: termId, score } = found;
                matches.push({ chunkIndex, profileId: id, termId, score, strength, start, end });
              }
            }
          }
          return { status: "ready", matches };
        });
      default:
        return this.holder.state;
    }
  }
}
