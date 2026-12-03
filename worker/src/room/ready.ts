import {
  MIN_SEATED_PLAYERS,
  seatedMembers,
  type RoomMember,
} from './state';

/**
 * The run starts as soon as the lobby has enough seated players and every one
 * of them is ready. There is no separate start action. Spectators are ignored.
 */
export function shouldStartRun(members: readonly RoomMember[]): boolean {
  const seated = seatedMembers(members);

  return (
    seated.length >= MIN_SEATED_PLAYERS &&
    seated.every((member) => member.ready)
  );
}

/** True when the player asking to ready up currently holds a seat. */
export function canChangeReady(member: RoomMember): boolean {
  return member.role === 'seated';
}
