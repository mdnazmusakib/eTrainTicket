const allTrains = require('../../../data/trains_updated.json');

// Real trains from Chattogram (CGP) to Dhaka (DAC), and 802 for the way back:
// 701 direct at 07:00, 703 at 15:00, 741 over night at 23:30, 801 at 06:00.
// 703 and 741 run every day. All 122 trains would make the tests slow.
const FIVE_TRAINS = allTrains.filter(({ number }) =>
  [701, 703, 741, 801, 802].includes(Number(number)),
);

module.exports = { FIVE_TRAINS };
