import { REACH_DISTANCE } from "../core/config.js";
import { BlockId, getBlock } from "../world/blocks.js";

export function raycastBlock(world, origin, direction, maxDistance = REACH_DISTANCE, out = null) {
  const step = 0.045;
  let lastAirX = Math.floor(origin[0]);
  let lastAirY = Math.floor(origin[1]);
  let lastAirZ = Math.floor(origin[2]);

  for (let t = 0; t <= maxDistance; t += step) {
    const x = Math.floor(origin[0] + direction[0] * t);
    const y = Math.floor(origin[1] + direction[1] * t);
    const z = Math.floor(origin[2] + direction[2] * t);
    const id = world.getBlock(x, y, z);
    const block = getBlock(id);

    if (id !== BlockId.AIR && block.selectable) {
      const target = out ?? {};
      const place = target.place ?? {};
      const normal = target.normal ?? [0, 0, 0];
      place.x = lastAirX;
      place.y = lastAirY;
      place.z = lastAirZ;
      normal[0] = lastAirX - x;
      normal[1] = lastAirY - y;
      normal[2] = lastAirZ - z;
      target.x = x;
      target.y = y;
      target.z = z;
      target.id = id;
      target.metadata = world.getBlockMetadata(x, y, z);
      target.distance = t;
      target.place = place;
      target.normal = normal;
      return target;
    }

    lastAirX = x;
    lastAirY = y;
    lastAirZ = z;
  }

  return null;
}
