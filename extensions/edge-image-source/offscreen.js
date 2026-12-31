import { ext } from './ext-api.js';
import { handleProcessorMessage } from './processor.js';

ext.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.target !== 'offscreen' || sender.id !== ext.runtime.id) return;
  (async () => {
    try {
      reply(await handleProcessorMessage(message));
    } catch (error) {
      reply({ ok: false, error: error.message });
    }
  })();
  return true;
});
