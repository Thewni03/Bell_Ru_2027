import serverless from 'serverless-http';
import app from '../../api/index.js';
const run = serverless(app);
export const handler = (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;
  return run({ ...event, path: event.path.replace('/.netlify/functions/api', '/api') }, context);
};
