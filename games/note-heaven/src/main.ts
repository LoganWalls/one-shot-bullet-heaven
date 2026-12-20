import { Game } from "./game/game";

async function boot() {
  const game = new Game();
  await game.init();

  // Expose for debugging / automated testing
  (window as any).__noteHeaven = game;

  // Optional auto-start for headless testing: ?autostart=1
  if (new URLSearchParams(location.search).has("autostart")) {
    game.startGame();
  }
}

boot().catch((err) => {
  console.error("Failed to start Note Heaven:", err);
});
