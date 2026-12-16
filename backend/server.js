import { createApp, RELEASE } from './app.js';

const port = Number(process.env.LLOYDS_WEALTH_PORT || process.env.PORT || 4010);
createApp().listen(port, () => {
  console.log(`Lloyds Wealth orders API ${RELEASE} listening on http://127.0.0.1:${port}`);
});
