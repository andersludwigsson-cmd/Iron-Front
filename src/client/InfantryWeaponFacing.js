/** Resolve infantry weapon heading from live combat intent, not the stale last shot.
 * Presentation-only. No effect on targeting, combat, pathfinding or hitboxes.
 */
class InfantryWeaponFacing {
  static isInfantry(type) {
    return type === 'ranger' || type === 'rocket' || type === 'shock';
  }

  static target(entity) {
    const body = Number.isFinite(entity.angle) ? entity.angle : 0;
    // Combat simulation updates weaponAimActive on every tick. It becomes false
    // immediately when a target is lost, so marching troops turn their weapons.
    return entity.weaponAimActive && Number.isFinite(entity.turretAngle)
      ? entity.turretAngle
      : body;
  }
}

export { InfantryWeaponFacing };
