// The client talks to the game through a transport with the same shape for
// solo (game runs in this tab) and multiplayer (game runs on the host Mac).
//
//   transport.myId
//   transport.onMessage = (snapshot, events) => {}
//   transport.update(dt), sendState(s), fire(yaw, pitch), start(opts), close()

import { Game } from '/shared/game.js';

export class LocalTransport {
  constructor(name) {
    this.game = new Game();
    this.myId = 'me';
    this.game.addPlayer(this.myId, name);
    this.onMessage = () => {};
    this.paused = false;
  }

  start(opts) { this.game.startRound(opts); }
  sendState(s) { this.game.setPlayerState(this.myId, s); }
  fire(yaw, pitch) { this.game.fire(this.myId, yaw, pitch); }

  update(dt) {
    if (!this.paused) this.game.tick(dt);
    this.onMessage(this.game.snapshot(), this.game.drainEvents());
  }

  close() {}
}

export class NetTransport {
  /** Resolves once the server has accepted us. */
  static connect(name) {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${location.host}`);
      const t = new NetTransport(ws);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name }));
      ws.onerror = () => reject(new Error('Could not reach the game server.'));
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.t === 'welcome') { t.myId = msg.id; t._attach(); resolve(t); }
        else if (msg.t === 'full') reject(new Error('The game is full.'));
      };
    });
  }

  constructor(ws) {
    this.ws = ws;
    this.myId = null;
    this.onMessage = () => {};
    this.onClose = () => {};
    this.lastSnap = null;
    this.pending = [];
    this.stateTimer = 0;
  }

  _attach() {
    this.ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.t !== 'snap') return;
      this.lastSnap = msg.snap;
      this.pending.push(...msg.events);
    };
    this.ws.onclose = () => this.onClose();
  }

  _send(obj) {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
  }

  start(opts) { this._send({ t: 'start', ...opts }); }
  fire(yaw, pitch) { this._send({ t: 'fire', yaw, pitch }); }

  sendState(s) {
    // About 60 updates a second is plenty on home Wi-Fi.
    if (this.stateTimer > 0) return;
    this.stateTimer = 1 / 60;
    this._send({ t: 'state', ...s });
  }

  update(dt) {
    this.stateTimer -= dt;
    if (!this.lastSnap) return;
    const events = this.pending;
    this.pending = [];
    this.onMessage(this.lastSnap, events);
  }

  close() { this.ws.close(); }
}
