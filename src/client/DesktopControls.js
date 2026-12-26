/** Single dispatch table for desktop keys; catalogue shortcuts are checked for collisions. */
class DesktopControls {
  static create(builds, units) {
    const bindings = new Map();
    const add = (key, action, type = null) => {
      key = key.toLowerCase();
      if (bindings.has(key)) throw new Error(`Duplicate desktop key: ${key}`);
      bindings.set(key, {action, type});
    };
    for (const [action, keys] of Object.entries({up:['w','arrowup'],down:['s','arrowdown'],left:['a','arrowleft'],right:['d','arrowright'],fast:['shift'],home:[' '],cancel:['escape'],context:['v'],attackMove:['x'],rally:['q']})) {
      for (const key of keys) add(key, action);
    }
    for (const [type, spec] of Object.entries(builds)) add(spec.hot, 'build', type);
    for (const [type, spec] of Object.entries(units)) add(spec.key, 'train', type);
    return new DesktopControls(bindings);
  }
  constructor(bindings) { this.bindings = bindings; }
  resolve(event) {
    const key = event.key.toLowerCase();
    if (event.altKey || event.isComposing) return null;
    if (event.ctrlKey || event.metaKey) return key === 'a' && !event.shiftKey && !event.repeat ? {action:'selectArmy',type:null} : null;
    const binding = this.bindings.get(key);
    if (!binding) return null;
    if (event.shiftKey && !this.isHeld(binding.action)) return null;
    if (event.repeat && !this.isHeld(binding.action)) return null;
    return binding;
  }
  isHeld(action) { return ['up','down','left','right','fast'].includes(action); }
  static rallyTarget(chosen, team) {
    const b = chosen.length === 1 ? chosen[0] : null;
    return b && b.team === team && b.kind === 'building' && b.hp > 0 && ['barracks','factory'].includes(b.type) ? b : null;
  }
}

export { DesktopControls };
