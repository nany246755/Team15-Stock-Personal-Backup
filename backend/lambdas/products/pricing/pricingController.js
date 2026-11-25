import {
  applyRepricingBatch, createIndividualPricingRequest, createRepricingBatch,
  getPricingDetails, getPricingRules, getProductPriceHistory,
  getRepricingBatch, listRepricingBatches, previewRepricing,
  reviewRepricingBatch, setCategoryPricingRule, submitRepricingBatch
} from "./pricingService.js";

// Async handler wrapper translates expected validation/conflict cases and
// preserves a generic 500 response for unexpected database errors.
export function pricingAction(operation, handler) {
  return async (req, res) => {
    try {
      const { status = 200, data } = await handler(req, res.locals.pricingActor);
      return res.status(status).json(data);
    } catch (error) {
      if (error.status && error.status >= 400 && error.status < 500) {
        return res.status(error.status).json({
          code: error.code, message: error.message,
          ...(error.errors ? { errors: error.errors } : {})
        });
      }
      if (error.code === "23505") {
        return res.status(409).json({
          code: "DUPLICATE_REQUEST", message: "This request_id was already used."
        });
      }
      if (error.code === "22P02") {
        return res.status(400).json({ code: "INVALID_ID", message: "Invalid UUID." });
      }
      console.error(`Pricing API ${operation} failed:`, error);
      return res.status(500).json({
        code: "PRICING_FAILED", message: "Could not complete the pricing request."
      });
    }
  };
}

function queryLimit(value) {
  return value === undefined ? 50 : Number(value);
}

export const getPricing = pricingAction("product-details", async (req) => ({
  data: await getPricingDetails(req.params.id)
}));

export const getHistory = pricingAction("price-history", async (req) => {
  const history = await getProductPriceHistory(req.params.id, queryLimit(req.query.limit));
  return { data: { count: history.length, history } };
});

export const getRules = pricingAction("pricing-rules", async () => {
  const rules = await getPricingRules();
  return { data: { count: rules.length, rules } };
});

export const putRule = pricingAction("set-category-rule", async (req, actor) => ({
  data: { message: "Category pricing rule saved.", rule: await setCategoryPricingRule(req.params.category, req.body, actor) }
}));

export const preview = pricingAction("preview", async (req) => ({
  data: await previewRepricing(req.body)
}));

export const createBatch = pricingAction("create-batch", async (req, actor) => ({
  status: 201,
  data: { message: "Repricing draft created.", batch: await createRepricingBatch(req.body, actor) }
}));

export const createIndividual = pricingAction("individual-price", async (req, actor) => ({
  status: 201,
  data: { message: "Individual pricing draft created. Submit it for Owner review.", batch: await createIndividualPricingRequest(req.params.id, req.body, actor) }
}));

export const listBatches = pricingAction("list-batches", async (req, actor) => {
  const batches = await listRepricingBatches(actor, queryLimit(req.query.limit));
  return { data: { count: batches.length, batches } };
});

export const getBatch = pricingAction("get-batch", async (req, actor) => ({
  data: { batch: await getRepricingBatch(req.params.id, actor) }
}));

export const submitBatch = pricingAction("submit-batch", async (req, actor) => ({
  data: { message: "Repricing batch submitted for Owner review.", batch: await submitRepricingBatch(req.params.id, actor) }
}));

export const approveBatch = pricingAction("approve-batch", async (req, actor) => ({
  data: { message: "Repricing batch approved.", batch: await reviewRepricingBatch(req.params.id, actor, "APPROVED") }
}));

export const rejectBatch = pricingAction("reject-batch", async (req, actor) => ({
  data: { message: "Repricing batch rejected.", batch: await reviewRepricingBatch(req.params.id, actor, "REJECTED", req.body?.review_reason) }
}));

export const applyBatch = pricingAction("apply-batch", async (req, actor) => ({
  data: { message: "Approved prices applied and recorded in history.", batch: await applyRepricingBatch(req.params.id, actor) }
}));
