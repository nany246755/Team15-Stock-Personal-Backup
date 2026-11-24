import { randomUUID } from 'node:crypto';

export function requestId(req, res, next) {
  req.requestId = req.awsRequestId ?? randomUUID();
  res.set('X-Request-Id', req.requestId);
  next();
}
