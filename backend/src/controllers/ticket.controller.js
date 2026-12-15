/**
 * @param {object} services
 * @param {ReturnType<import('../services/ticket.service').createTicketService>} services.ticketService
 */
function createTicketController({ ticketService }) {
  return {
    async check(req, res) {
      res.status(200).json(await ticketService.check(req.params.pnr));
    },
  };
}

module.exports = { createTicketController };
