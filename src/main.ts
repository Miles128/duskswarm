import Phaser from "phaser";
import "./style.css";
import { BootScene } from "./scenes/BootScene";
import { GameScene } from "./scenes/GameScene";

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#0a0a0f",
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: "100%",
    height: "100%",
  },
  render: {
    antialias: true,
    roundPixels: false,
  },
  scene: [BootScene, GameScene],
};

declare global {
  interface Window {
    __DUSKSWARM__?: Phaser.Game;
  }
}

const game = new Phaser.Game(config);
window.__DUSKSWARM__ = game;
