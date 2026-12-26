/** Presentation-only heading interpolation. Never writes to simulated entity state. */
class UnitFacing {
  constructor(turnRate = Math.PI * 3.5) {
    this.turnRate = turnRate;
    this.facing = new Map();
  }

  static nearestDelta(from, to) {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from));
  }

  static rotateToward(from, to, step) {
    const delta = UnitFacing.nearestDelta(from, to);
    return from + Math.max(-step, Math.min(step, delta));
  }

  sample(id, body, turret, seconds) {
    const bodyTarget = Number.isFinite(body) ? body : 0;
    const turretTarget = Number.isFinite(turret) ? turret : bodyTarget;
    let last = this.facing.get(id);
    if (!last || !Number.isFinite(seconds) || seconds < last.seconds) {
      last = { body: bodyTarget, turret: turretTarget, seconds };
      this.facing.set(id, last);
      return last;
    }
    const step = this.turnRate * Math.min(.1, Math.max(0, seconds - last.seconds));
    last.body = UnitFacing.rotateToward(last.body, bodyTarget, step);
    last.turret = UnitFacing.rotateToward(last.turret, turretTarget, step);
    last.seconds = seconds;
    return last;
  }

  prune(aliveIds) {
    for (const id of this.facing.keys()) if (!aliveIds.has(id)) this.facing.delete(id);
  }

  reset() { this.facing.clear(); }
}

export { UnitFacing };
