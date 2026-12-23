const { maxBytes } = require('./http');

// Returns read(name, description, inputSchema, run): registers a read-only tool.
module.exports = function makeRead(server) {
  return function read(name, description, inputSchema, run) {
    server.registerTool(name, {
      description, inputSchema, annotations: { readOnlyHint: true }
    }, async args => {
      try {
        const text = JSON.stringify(await run(args));
        if (Buffer.byteLength(text) > maxBytes) throw Error('Result too large');
        return { content: [{ type: 'text', text }] };
      } catch (e) {
        // The reason goes to the server log only, never to the client.
        console.error('Read failed for ' + name + ': ' + e.message);
        return { isError: true, content: [{ type: 'text',
          text: 'Read failed. Check access, service availability and result size.' }] };
      }
    });
  };
};