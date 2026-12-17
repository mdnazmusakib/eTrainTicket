const express = require('express');

const { routes } = require('../../../frontend/vercel.json');

/**
 * A small copy of Vercel: it uses the real vercel.json. Only the parts that our file
 * needs, as the documents describe them
 * (https://vercel.com/docs/project-configuration/vercel-json#routes).
 *
 * @param {object} needs
 * @param {Record<string, string>} needs.env the settings in Vercel
 * @param {Record<string, string>} needs.files path -> text, the built website
 * @param {string} needs.visitor the address of the visitor
 * @returns {import('express').Express}
 */
function createFakeVercel({ env, files, visitor }) {
  const app = express();
  app.use(express.raw({ type: () => true }));

  app.use(async (req, res) => {
    const requestHeaders = {};
    let path = req.path;
    let onlyMissingFiles = false;

    for (const route of routes) {
      if (route.handle === 'filesystem') {
        if (files[path]) {
          break;
        }
        onlyMissingFiles = true;
        continue;
      }
      const match = new RegExp(`^${route.src}$`).exec(path);
      if (!match) {
        continue;
      }
      res.set(route.headers ?? {});
      for (const { type, target, args, env: names } of route.transforms ?? []) {
        const value = fill(args, names, env);
        if (type === 'request.headers') {
          requestHeaders[target.key] = value;
        } else {
          res.set(target.key, value);
        }
      }
      if (route.dest?.startsWith('https://')) {
        const address = fill(route.dest, route.env, env).replace(
          '$1',
          match[1],
        );
        await passOn(req, res, address, requestHeaders, visitor);
        return;
      }
      if (route.status) {
        res.status(route.status).end();
        return;
      }
      if (route.dest) {
        path = route.dest;
      }
      if (!route.continue && onlyMissingFiles) {
        break;
      }
    }
    res.type(path.endsWith('.js') ? 'js' : 'html').send(files[path]);
  });

  return app;
}

/** A name that is not in the list, or has no value, stays as it is. */
const fill = (text, names, env) =>
  text.replace(/\$\{(\w+)\}/g, (all, name) =>
    names?.includes(name) ? (env[name] ?? all) : all,
  );

async function passOn(req, res, address, extraHeaders, visitor) {
  const url = new URL(address.replace('https://', 'http://'));
  url.search = new URL(req.originalUrl, 'http://x').search;
  const headers = { ...req.headers };
  for (const name of ['host', 'content-length', 'connection']) {
    delete headers[name];
  }

  const answer = await fetch(url, {
    method: req.method,
    headers: {
      ...headers,
      // Vercel throws away what the visitor wrote here.
      'x-forwarded-for': visitor,
      ...extraHeaders,
    },
    body: Buffer.isBuffer(req.body) && req.body.length ? req.body : undefined,
  });
  for (const [name, value] of answer.headers) {
    if (
      ![
        'connection',
        'content-encoding',
        'content-length',
        'transfer-encoding',
      ].includes(name)
    ) {
      res.append(name, value);
    }
  }
  res.status(answer.status).send(Buffer.from(await answer.arrayBuffer()));
}

module.exports = { createFakeVercel };
