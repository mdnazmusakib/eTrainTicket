/**
 * @typedef {object} ChosenSeat
 * @property {number} coachId
 * @property {string} coachCode
 * @property {number} seatNumber
 * @property {string} label for example "KA-12"
 */

const isSame = (a, b) =>
  a.coachId === b.coachId && a.seatNumber === b.seatNumber;

/**
 * @param {ChosenSeat[]} seats
 * @param {{ coachId: number, seatNumber: number }} seat
 */
export function isChosen(seats, seat) {
  return seats.some((other) => isSame(other, seat));
}

/**
 * Adds the seat, or takes it away when it is chosen already.
 *
 * @param {ChosenSeat[]} seats
 * @param {ChosenSeat} seat
 * @returns {ChosenSeat[]} a new list
 */
export function toggleSeat(seats, seat) {
  return isChosen(seats, seat)
    ? seats.filter((other) => !isSame(other, seat))
    : [...seats, seat];
}

/**
 * Compares the chosen seats with the newest seat map.
 *
 * @param {ChosenSeat[]} seats
 * @param {{ id: number, takenSeats: Record<number, 'BOOKED' | 'IN_PROGRESS' | 'MINE'> }[]} coaches
 * @returns {{ free: ChosenSeat[], lost: ChosenSeat[] }} lost = somebody else has them now.
 *   Seats that this user is already holding are in neither list.
 */
export function checkSeats(seats, coaches) {
  const stateOf = ({ coachId, seatNumber }) =>
    coaches.find(({ id }) => id === coachId)?.takenSeats[seatNumber];

  return {
    free: seats.filter((seat) => !stateOf(seat)),
    lost: seats.filter((seat) =>
      ['BOOKED', 'IN_PROGRESS'].includes(stateOf(seat)),
    ),
  };
}
