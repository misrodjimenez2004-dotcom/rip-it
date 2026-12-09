import Phaser from 'phaser';

const columns = 6;
const rows = 4;
const tile = 64;
const targets = [[2, 1], [4, 2], [5, 3]];
const directions = { left: [-1, 0], up: [0, -1], down: [0, 1], right: [1, 0] };
const arrowDirections = {
  ArrowLeft: 'left',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowRight: 'right',
};
const status = document.querySelector('#status');
const center = coordinate => (coordinate + 0.5) * tile;

class TestScene extends Phaser.Scene {
  create() {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const color = (row + column) % 2 ? 0x263855 : 0x1c2a43;
        this.add.rectangle(center(column), center(row), tile, tile, color);
      }
    }

    this.markers = targets.map(([x, y]) => ({
      x, y, shape: this.add.circle(center(x), center(y), 12, 0xfbbf24),
    }));
    this.player = this.add.rectangle(center(0), center(0), 28, 28, 0x67e8f9);
    this.column = 0;
    this.row = 0;
    this.updateStatus();

    this.input.on('pointerdown', pointer => {
      this.moveTo(Math.floor(pointer.x / tile), Math.floor(pointer.y / tile));
    });

    const controls = new AbortController();
    window.addEventListener('keydown', event => {
      const direction = arrowDirections[event.key];
      if (!direction || event.altKey || event.ctrlKey || event.metaKey) return;

      event.preventDefault();
      this.moveBy(...directions[direction]);
    }, { signal: controls.signal });
    document.querySelectorAll('[data-direction]').forEach(button => {
      button.addEventListener('click', () => this.moveBy(...directions[button.dataset.direction]), {
        signal: controls.signal,
      });
    });
    document.querySelector('#restart').addEventListener('click', () => this.scene.restart(), {
      signal: controls.signal,
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => controls.abort());
  }

  moveBy(dx, dy) {
    this.moveTo(this.column + dx, this.row + dy);
  }

  moveTo(column, row) {
    if (!this.markers.length || column < 0 || column >= columns || row < 0 || row >= rows) return;

    this.column = column;
    this.row = row;
    this.player.setPosition(center(column), center(row));

    const index = this.markers.findIndex(marker => marker.x === column && marker.y === row);
    if (index >= 0) {
      const [marker] = this.markers.splice(index, 1);
      marker.shape.destroy();
      this.updateStatus();
    }
  }

  updateStatus() {
    const collected = targets.length - this.markers.length;
    status.textContent = this.markers.length
      ? `Collected ${collected} of ${targets.length}`
      : 'All 3 markers collected. Press Restart to play again.';
  }
}

new Phaser.Game({
  type: Phaser.CANVAS,
  parent: 'scene',
  width: columns * tile,
  height: rows * tile,
  scene: TestScene,
});
