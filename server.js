/**
 * @file HTTP server. Serves the built site and sends contact-form mail.
 * @author Eneko Sanz <contact@eneko.me>
 * @copyright 2020–2026 Eneko Sanz
 * @license MIT
 */

// Express, nodemailer and global middleware.
import express from 'express';
import nodemailer from 'nodemailer';
import morgan from 'morgan';
import bodyParser from 'body-parser';
import compression from 'compression';
import { createRateLimiter } from './rate-limiter.js';

// Nodemailer's Gmail transporter with OAuth2 authentication to send mails
// on behalf of <contact@eneko.me> (Google Apps account with custom domain).
const gmTransporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  auth: {
    type: 'OAuth2',
    user: 'contact@eneko.me',
    clientId: process.env.GM_CLIENT_ID,
    clientSecret: process.env.GM_CLIENT_SECRET,
    refreshToken: process.env.GM_REFRESH_TOKEN
  }
});

const app = express();

// Sets server port.
app.set('port', process.env.PORT || 3000);

// Use gzip compression.
app.use(compression());

// Logging middleware in the development environment.
// Environment mode (app.get('env') or app.settings.env) defaults to
// process.env.NODE_ENV environmental var ('development' if not set).
if (app.get('env') === 'development') {
  app.use(morgan('dev'));
}

// Parse application/json content-type bodies (populates req.body).
// 64kb covers a max-length message; the field caps below are the real limit.
app.use(bodyParser.json({ limit: '64kb' }));

// Rate limiter for the /contact endpoint. We are using the defaults from
// rate-limiter.js here, so: globalHourMax = 20, globalDayMax = 50, ipHourMax = 5
// and ipGapMs = 30 * 1000 milliseconds.
const contactLimiter = createRateLimiter();

// Field caps for the /contact endpoint.
const NAME_MAX = 200;
const EMAIL_MAX = 254;
const TEXT_MAX = 5000;

/**
 * Returns the trimmed fields, or an error.
 *
 * @param {object} body
 * @returns {{ name: string, email: string, text: string } | { error: string }}
 */
function contactPayload(body) {
  if (!body || typeof body !== 'object') {
    return { error: 'Invalid message format.' };
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const text = typeof body.text === 'string' ? body.text.trim() : '';

  if (!email || email.length > EMAIL_MAX || !/^.+@.+\..+$/.test(email)) {
    return { error: 'Wrong e-mail address.' };
  }

  if (!name || name.length > NAME_MAX || !text || text.length > TEXT_MAX) {
    return { error: 'Message is too long.' };
  }

  return { name: name, email: email, text: text };
}

// Serve built assets (bundled, minified, fingerprinted...) from the /dist
// folder. Try 'npm run dev' to build, start a dev server, load env vars
// from a local .env file and watch for changes while developing.
app.use(express.static('dist'));

// Contact endpoint, sends an e-mail on behalf of <contact@eneko.me>.
// The slot is taken before SMTP, so a failed send still counts.
app.post('/contact', function(req, res) {
  const message = contactPayload(req.body);
  if (message.error) {
    res.status(400).send({ error: message.error });
    return;
  }

  // Fly.io sets Fly-Client-IP to the address it accepted and overwrites any
  // value the client sent. A missing header shares the 'unknown' bucket.
  const decision = contactLimiter.tryAccept(req.get('fly-client-ip'));
  if (!decision.ok) {
    res.set('Retry-After', String(decision.retryAfter));
    res.status(429).send({
      error: 'Too many messages.',
      retryAfter: decision.retryAfter
    });
    return;
  }

  gmTransporter.sendMail({
    from: 'contact@eneko.me',
    to: 'contact@eneko.me',
    subject: '[eneko.me] [' + message.name + ', ' + message.email + ']',
    text: message.text
  }, function(error) {
    if (error) {
      console.log(error);
      res.status(500).send({ error: 'Something blew up...' });
    } else {
      res.send();
    }
  });
});

// Reply with a 404 if nothing previously matches.
app.use(function(req, res) {
  res.status(404).send('Not found!');
});

// Start the HTTP server.
app.listen(app.get('port'), function() {
  console.log('HTTP server listening on port ' + app.get('port'));
});
