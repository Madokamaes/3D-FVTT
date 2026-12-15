import { modelDescriptor } from "./scene.js";
import { libraryCharacterModel } from "./character-library.js";

export function characterModel(game, token) {
  const flags = token.flags?.["fvtt-browser-3d"];
  // A deliberate library choice overrides only the visual. Empty restores the
  // pre-existing descriptor/default; unknown IDs fail closed to a normal token.
  if (typeof flags?.modelId === "string" && flags.modelId) return libraryCharacterModel(flags.modelId);
  if (flags && Object.hasOwn(flags, "model")) return modelDescriptor(flags.model);
  return null;
}
