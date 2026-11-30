// The authoritative game: players, shooting, lives, respawns and round flow.
// Runs in the browser for solo games and in Node for multiplayer.
//
// Humans move themselves (client-authoritative movement) and report their
// position via setPlayerState(). Bots are simulated here. All damage is
// decided here, in fire().

import { SPAWN_POINTS } from './arena.js';
import { createBody, moveBody, viewDirection, eyePosition, raycastWorld, rayAabb, playerHitBox } from './physics.js';
import { createBotBrain, updateBot } from './bot.js';
import {
  FIRE_INTERVAL, BODY_DAMAGE, HEAD_DAMAGE, HEAD_HEIGHT, WEAPON_RANGE, MAX_HEALTH, LIVES,
  RESPAWN_DELAY, SPAWN_PROTECTION, COUNTDOWN, END_SCREEN_TIME, PLAYER_COLORS, BOT_NAMES, MAX_PLAYERS, MAX_LIVES,
} from './constants.js';

const round2 = (v) => Math.round(v * 100) / 100;
const nameKey = (name) => name.trim().toLowerCase();

export class Game {
  constructor() {
    this.players = new Map();
    this.state = 'lobby'; // lobby | countdown | playing | ended
    this.timer = 0;
    this.time = 0;
    this.winnerId = null;
    this.events = [];
    this.nextBotId = 1;
    // Lives the host has given people, by name, so a setting survives a
    // player reloading the page or rejoining.
    this.livesByName = new Map();
  }

  get humanCount() {
    let n = 0;
    for (const p of this.players.values()) if (!p.isBot) n++;
    return n;
  }

  _freeColor() {
    const used = new Set([...this.players.values()].map((p) => p.color));
    return PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[this.players.size % PLAYER_COLORS.length];
  }

  addPlayer(id, name, isBot = false, difficulty = 'normal') {
    const cleanName = String(name || 'Player').slice(0, 16);
    const p = {
      id,
      name: cleanName,
      isBot,
      startLives: (!isBot && this.livesByName.get(nameKey(cleanName))) || LIVES,
      color: this._freeColor(),
      body: createBody(0, 0, 0),
      yaw: 0,
      pitch: 0,
      hp: MAX_HEALTH,
      lives: 0,
      alive: false,
      inRound: false,
      kills: 0,
      deaths: 0,
      place: 0,
      respawnAt: 0,
      protectedUntil: 0,
      lastFire: -Infinity,
      spawnSeq: 0,
      brain: isBot ? createBotBrain(difficulty) : null,
    };
    this.players.set(id, p);
    this.events.push({ type: 'join', id, name: p.name, isBot });
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.events.push({ type: 'leave', id, name: p.name });
  }

  /**
   * Host control: how many lives a human player starts each round with.
   * The host can only give extra lives, never fewer than the normal number.
   * Mid-round, a player who is still in gets the difference straight away
   * (but never comes back from being out).
   *
   * Extra lives are a secret from the players: see shownLives().
   */
  setStartLives(id, lives) {
    const p = this.players.get(id);
    if (!p || p.isBot || !Number.isInteger(lives)) return false;
    const n = Math.max(LIVES, Math.min(MAX_LIVES, lives));
    const delta = n - p.startLives;
    p.startLives = n;
    this.livesByName.set(nameKey(p.name), n);
    if (p.inRound && p.lives > 0 && (this.state === 'countdown' || this.state === 'playing')) {
      p.lives = Math.max(1, Math.min(MAX_LIVES, p.lives + delta));
    }
    return true;
  }

  /**
   * Lives as the players see them. Extra lives from the host stay hidden:
   * the hearts count down from the normal number as usual and then sit on
   * the last one for as long as the secret extras last.
   */
  shownLives(p) {
    if (p.lives <= 0) return 0;
    return Math.min(p.lives, Math.max(1, LIVES - p.deaths));
  }

  /** Start a new round, replacing any old bots with `bots` new ones. */
  startRound({ bots = 3, difficulty = 'normal' } = {}) {
    for (const p of [...this.players.values()]) if (p.isBot) this.players.delete(p.id);
    const room = MAX_PLAYERS - this.players.size;
    const n = Math.max(0, Math.min(bots, room));
    for (let i = 0; i < n; i++) {
      this.addPlayer(`bot${this.nextBotId++}`, BOT_NAMES[i % BOT_NAMES.length], true, difficulty);
    }

    const spawns = [...SPAWN_POINTS].sort(() => Math.random() - 0.5);
    let i = 0;
    for (const p of this.players.values()) {
      p.inRound = true;
      p.lives = p.startLives;
      p.kills = 0;
      p.deaths = 0;
      p.place = 0;
      this._spawn(p, spawns[i++ % spawns.length]);
    }
    this.state = 'countdown';
    this.timer = COUNTDOWN;
    this.winnerId = null;
    this.events.push({ type: 'roundStart' });
  }

  _spawn(p, sp) {
    p.body = createBody(sp.x, sp.y, sp.z);
    p.yaw = sp.yaw;
    p.pitch = 0;
    p.hp = MAX_HEALTH;
    p.alive = true;
    p.protectedUntil = this.time + SPAWN_PROTECTION;
    p.spawnSeq++;
    if (p.brain) p.brain = createBotBrain(p.brain.difficulty);
    this.events.push({ type: 'spawn', id: p.id, x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, seq: p.spawnSeq });
  }

  /** Spawn point furthest from every living opponent. */
  _safestSpawn(p) {
    let best = SPAWN_POINTS[0];
    let bestScore = -Infinity;
    for (const sp of SPAWN_POINTS) {
      let nearest = Infinity;
      for (const q of this.players.values()) {
        if (q === p || !q.alive) continue;
        nearest = Math.min(nearest, Math.hypot(q.body.x - sp.x, q.body.z - sp.z));
      }
      const score = nearest + Math.random() * 3;
      if (score > bestScore) { bestScore = score; best = sp; }
    }
    return best;
  }

  /**
   * A human's client reports where it is. Updates sent before the player's
   * latest (re)spawn are ignored so a respawn teleport isn't undone.
   */
  setPlayerState(id, s) {
    const p = this.players.get(id);
    if (!p || p.isBot || !p.alive || s.seq !== p.spawnSeq) return;
    const nums = [s.x, s.y, s.z, s.yaw, s.pitch];
    if (!nums.every((v) => typeof v === 'number' && Number.isFinite(v))) return;
    p.body.x = s.x;
    p.body.y = s.y;
    p.body.z = s.z;
    p.yaw = s.yaw;
    p.pitch = Math.max(-1.5, Math.min(1.5, s.pitch));
  }

  /** Fire the blaster. Returns true if a shot was taken. */
  fire(id, yaw, pitch) {
    const p = this.players.get(id);
    if (!p || !p.alive || this.state !== 'playing') return false;
    if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return false;
    // Small tolerance so network jitter doesn't eat legitimate shots.
    if (this.time - p.lastFire < FIRE_INTERVAL * 0.9) return false;
    p.lastFire = this.time;

    const origin = eyePosition(p.body);
    const dir = viewDirection(yaw, pitch);
    let best = raycastWorld(origin, dir, WEAPON_RANGE);
    let victim = null;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || !q.inRound) continue;
      const hb = playerHitBox(q.body);
      const t = rayAabb(origin, dir, hb.min, hb.max);
      if (t < best) { best = t; victim = q; }
    }
    const to = origin.map((o, i) => round2(o + dir[i] * best));
    this.events.push({ type: 'shot', id, from: origin.map(round2), to, hit: !!victim });

    if (victim) {
      const head = origin[1] + dir[1] * best - victim.body.y >= HEAD_HEIGHT;
      this._damage(victim, head ? HEAD_DAMAGE : BODY_DAMAGE, p, head);
    }
    return true;
  }

  _damage(victim, dmg, attacker, head) {
    if (this.time < victim.protectedUntil) return;
    victim.hp = Math.max(0, victim.hp - dmg);
    this.events.push({ type: 'hit', id: victim.id, by: attacker.id, dmg, head, hp: victim.hp });
    if (victim.hp > 0) return;

    victim.alive = false;
    victim.lives--;
    victim.deaths++;
    attacker.kills++;
    this.events.push({ type: 'kill', victim: victim.id, killer: attacker.id, head, livesLeft: this.shownLives(victim) });
    if (victim.lives > 0) {
      victim.respawnAt = this.time + RESPAWN_DELAY;
    } else {
      victim.place = this._contenders().length + 1;
      this.events.push({ type: 'eliminated', id: victim.id, place: victim.place });
    }
  }

  _contenders() {
    return [...this.players.values()].filter((p) => p.inRound && p.lives > 0);
  }

  tick(dt) {
    this.time += dt;

    if (this.state === 'countdown') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.state = 'playing';
        this.events.push({ type: 'go' });
      }
    } else if (this.state === 'playing') {
      for (const p of this.players.values()) {
        if (!p.inRound) continue;
        if (!p.alive) {
          if (p.lives > 0 && this.time >= p.respawnAt) this._spawn(p, this._safestSpawn(p));
          continue;
        }
        if (p.isBot) {
          const out = updateBot(this, p, dt);
          p.yaw = out.yaw;
          p.pitch = out.pitch;
          moveBody(p.body, out.input, p.yaw, dt);
          if (out.fire) this.fire(p.id, out.fireYaw, out.firePitch);
        }
      }
      // Everyone human left mid-round: don't let the bots play on forever.
      if (![...this.players.values()].some((p) => p.inRound && !p.isBot)) {
        this._toLobby();
        return;
      }
      const left = this._contenders();
      const inRound = [...this.players.values()].filter((p) => p.inRound).length;
      if (left.length <= 1 && (inRound >= 2 || left.length === 0)) {
        this.state = 'ended';
        this.timer = END_SCREEN_TIME;
        const winner = left[0] || null;
        this.winnerId = winner ? winner.id : null;
        if (winner) winner.place = 1;
        this.events.push({ type: 'roundEnd', winnerId: this.winnerId, winnerName: winner ? winner.name : null });
      }
    } else if (this.state === 'ended') {
      this.timer -= dt;
      if (this.timer <= 0) this._toLobby();
    }
  }

  _toLobby() {
    this.state = 'lobby';
    for (const p of [...this.players.values()]) {
      if (p.isBot) this.players.delete(p.id);
      p.inRound = false;
      p.alive = false;
    }
    this.events.push({ type: 'lobby' });
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** reveal: include the real lives and host settings (host controls only). */
  snapshot({ reveal = false } = {}) {
    return {
      state: this.state,
      timer: round2(Math.max(0, this.timer)),
      winnerId: this.winnerId,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        isBot: p.isBot,
        x: round2(p.body.x),
        y: round2(p.body.y),
        z: round2(p.body.z),
        yaw: round2(p.yaw),
        pitch: round2(p.pitch),
        hp: p.hp,
        lives: reveal ? p.lives : this.shownLives(p),
        ...(reveal && { startLives: p.startLives }),
        alive: p.alive,
        inRound: p.inRound,
        kills: p.kills,
        place: p.place,
        shielded: this.time < p.protectedUntil,
        respawnIn: !p.alive && p.lives > 0 && p.inRound ? round2(Math.max(0, p.respawnAt - this.time)) : 0,
      })),
    };
  }
}
