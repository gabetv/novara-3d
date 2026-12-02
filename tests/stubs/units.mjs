// TEMPORARY stub of src/sim/units.js for economy tests only.
import { SHIPS } from '../../src/data.js';

export function spawnShip(w, type, owner, pos) {
  const def = SHIPS[type];
  const ship = {
    id: w.nextId++, type, owner, pos: { ...pos }, ppos: { ...pos }, vel: { x: 0, y: 0, z: 0 }, yaw: 0,
    hull: def.hull, hullMax: def.hull, shield: def.shield, shieldMax: def.shield, lastHitT: -99,
    order: { type: 'idle' }, targetId: null, targetPlanetId: null, cd: 0, form: { x: 0, y: 0, z: 0 },
    dead: false, bornT: w.t,
  };
  w.ships.push(ship);
  w.shipsById.set(ship.id, ship);
  return ship;
}

export function issueOrder(w, shipIds, order) {
  for (const id of shipIds) {
    const s = w.shipsById.get(id);
    if (s) s.order = order;
  }
}

export function stepUnits() {}
export function formationOffsets() { return []; }
