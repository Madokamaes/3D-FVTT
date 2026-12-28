// Shared by startup hooks and the on-demand action runtime.
export const sceneKey = ({ game, canvas }) => canvas?.scene
  ? `${game?.world?.id ?? "world"}/${canvas.scene.id}` : null;
