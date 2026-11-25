import serverless from 'serverless-http';
import { createConfiguredApp } from './configuredApp.js';

export const handler = serverless(createConfiguredApp(process.env), {
  request(request, event, context) {
    request.awsRequestId = context.awsRequestId;
  },
});
