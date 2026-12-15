/**
 * @fileoverview APEX hosting: a request and a response as Vercel's Node
 * runtime hands them to a function in api/.
 *
 * req.query (a repeated key an array), req.body parsed by its content type;
 * res.statusCode / setHeader / end (and status, json, send). Used by
 * server/worker.js and by server/test.js, which runs the same functions in its
 * own process to compare the answers.
 */
'use strict';
/**
 * Builds the request as Vercel's Node runtime gives it.
 * @param {!Object} m The request as the worker received it: {method, url,
 *     headers (names in lower case), body (the text, or null), ip}.
 * @return {!Object} {method, url, headers, query, body, socket}: query with a
 *     repeated key as an array, body parsed by its content type (JSON or a
 *     form; else the text).
 */
function makeReq(m) {
  const u = new URL(m.url, 'http://x');
  const query = {};
  for (const [k, v] of u.searchParams) {
    query[k] = k in query ? [].concat(query[k], v) : v;
  }
  let body;
  if (m.body != null && m.body !== '') {
    const ct = String(m.headers['content-type'] || '').toLowerCase();
    if (ct.includes('application/json')) {
      try {
        body = JSON.parse(m.body);
      } catch (e) {
        body = m.body;
      }
    } else if (ct.includes('application/x-www-form-urlencoded')) {
      body = Object.fromEntries(new URLSearchParams(m.body));
    } else {
      body = m.body;
    }
  }
  return {
    method: m.method,
    url: m.url,
    headers: m.headers,
    query,
    body,
    socket: {remoteAddress: m.ip},
  };
}
/**
 * Builds a response with the parts of Vercel's that the api/ functions use.
 * @param {function(!Object)} done Called once, on the first end(), with the
 *     finished answer {status, headers (names in lower case), body (a string
 *     or a Buffer)}.
 * @return {!Object} The response.
 */
function makeRes(done) {
  const headers = {};
  const res = {
    statusCode: 200,
    headersSent: false,
    writableEnded: false,
    setHeader(k, v) {
      headers[String(k).toLowerCase()] = v;
      return res;
    },
    getHeader(k) {
      return headers[String(k).toLowerCase()];
    },
    removeHeader(k) {
      delete headers[String(k).toLowerCase()];
    },
    status(c) {
      res.statusCode = c;
      return res;
    },
    json(o) {
      if (!headers['content-type']) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
      }
      return res.end(JSON.stringify(o));
    },
    send(b) {
      return typeof b === 'object' && b !== null && !Buffer.isBuffer(b) ?
          res.json(b) :
          res.end(b);
    },
    end(b) {
      if (res.writableEnded) return res;
      res.writableEnded = res.headersSent = true;
      done({
        status: res.statusCode,
        headers,
        body: b == null        ? '' :
            Buffer.isBuffer(b) ? b :
                                 String(b),
      });
      return res;
    },
  };
  return res;
}

module.exports = {
  makeReq,
  makeRes,
};
