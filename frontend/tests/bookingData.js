import { DAY_TRAIN } from './travelData';

export const PNR = 'K7M2XW9QTB';

/** A hold of Rahim, as the backend sends it: 2 seats, 8 minutes. */
export const BOOKING = {
  id: 9,
  status: 'HELD',
  expiresAt: '2026-12-14T06:08:00.000Z',
  remainingMs: 480_000,
  payRemainingMs: 480_000,
  payment: null,
  paymentProvider: null,
  refunds: [],
  trip: { id: 1, train: DAY_TRAIN.train, cancelReason: null },
  class: 'SNIGDHA',
  isExtra: false,
  isRefundable: true,
  from: 'CGP',
  to: 'DAC',
  departureAt: DAY_TRAIN.departureAt,
  arrivalAt: DAY_TRAIN.arrivalAt,
  seats: [
    {
      label: 'JA-55',
      coachId: 11,
      seatNumber: 55,
      farePaisa: 85_500,
      serviceChargePaisa: 2_000,
    },
    {
      label: 'NEO-55',
      coachId: 12,
      seatNumber: 55,
      farePaisa: 85_500,
      serviceChargePaisa: 2_000,
    },
  ],
  totalPaisa: 171_000,
  pnr: null,
  passenger: { name: 'Rahim Uddin', nid: '******7890', phone: '*******5678' },
  feedback: { phase: 'NONE', stars: null },
  cancellation: null,
};

/** The same seats, paid. */
export const PAID = {
  ...BOOKING,
  status: 'CONFIRMED',
  remainingMs: 0,
  payRemainingMs: 0,
  payment: 'PAID',
  paymentProvider: 'TEST',
  pnr: PNR,
  feedback: { phase: 'TOO_EARLY', stars: null },
  // 10% of 2 x 835 taka.
  cancellation: {
    phase: 'OPEN',
    percent: 10,
    deductionPaisa: 16_700,
    refundPaisa: 150_300,
    serviceChargePaisa: 4_000,
    validUntil: '2026-12-18T01:00:00.000Z',
    trainFrom: 'CGP',
    trainDepartureAt: DAY_TRAIN.departureAt,
  },
};

/** A refund, as the backend sends it. */
export const createRefund = (change) => ({
  reason: 'RELEASED',
  status: 'PENDING',
  amountPaisa: 171_000,
  deductionPaisa: 0,
  paidAt: null,
  ...change,
});

/** The answer of GET /bookings. */
export const createList = (change) => ({
  open: [],
  upcoming: [],
  past: [],
  hasMorePast: false,
  ticketsLeftToday: 2,
  ...change,
});
