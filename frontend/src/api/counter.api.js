import { authorizedRequest } from './session';

/**
 * A ticket that was sold at the counter (R1.9).
 *
 * @typedef {object} CounterTicket
 * @property {number} id
 * @property {'CONFIRMED' | 'CANCELLED'} status
 * @property {string} pnr
 * @property {{ train: { number: number, nameEn: string }, cancelReason: string | null }} trip
 * @property {string} from station code
 * @property {string} to
 * @property {string} class
 * @property {boolean} isExtra
 * @property {boolean} isStanding a ticket without a seat
 * @property {{ label: string }[]} seats
 * @property {number} totalPaisa
 * @property {string} soldAt
 * @property {{ name: string, nid: string, phone: string }} passenger only the last 4 digits of the numbers
 * @property {object | null} cancellation what goes back now. null = it is cancelled
 * @property {{ status: 'PENDING' | 'PAID', amountPaisa: number, paidAt: string | null } | null} refund
 */

/** @typedef {{ pnr: string, nid: string }} TicketProof both must fit (BR-39) */

const post = (path, body) =>
  authorizedRequest(`/counter${path}`, { method: 'POST', body });

/**
 * @param {object} input the seats, and name, phone and nid of the customer
 * @returns {Promise<{ booking: CounterTicket }>}
 */
export const sellTicket = (input) => post('/sales', input);

/**
 * @param {object} input the journey, and name, phone and nid of the customer
 * @returns {Promise<{ booking: CounterTicket }>}
 */
export const sellStandingTicket = (input) => post('/sales/standing', input);

/** @param {TicketProof} proof @returns {Promise<{ booking: CounterTicket }>} */
export const findTicket = (proof) => post('/tickets/find', proof);

/**
 * @param {TicketProof} proof
 * @param {number} refundPaisa the amount that the page has shown
 * @returns {Promise<{ booking: CounterTicket }>}
 */
export const cancelTicket = (proof, refundPaisa) =>
  post('/tickets/cancel', { ...proof, refundPaisa });

/** @param {TicketProof} proof @returns {Promise<{ booking: CounterTicket }>} */
export const payRefund = (proof) => post('/tickets/pay-refund', proof);
