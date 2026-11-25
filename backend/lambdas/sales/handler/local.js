// Runs the Sales API on this computer, without Lambda.
import { createConfiguredApp } from './configuredApp.js';

const port = 4001;
createConfiguredApp(process.env).listen(port, '127.0.0.1', () => console.log(`Sales API: http://127.0.0.1:${port}/api/sales`));
