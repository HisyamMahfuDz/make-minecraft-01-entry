// Minimal Chrome DevTools Protocol driver for the local Skybloom checks and
// screenshot runs. Node 24 ships a global WebSocket, so this needs no deps.

import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const CHROME = process.env.CHROME_BIN || 'google-chrome';
const DEVTOOLS_POLL_ATTEMPTS = 80;
const DEVTOOLS_POLL_MS = 100;

export async function launch({ port = 9333, profile = '/tmp/skybloom-chrome', width = 1440, height = 900 } = {}) {
  rmSync(profile, { recursive: true, force: true });

  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--window-size=${width},${height}`,
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ];
  const child = spawn(CHROME, args, { stdio: 'ignore' });

  let version = null;
  for (let attempt = 0; attempt < DEVTOOLS_POLL_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) {
        version = await res.json();
        break;
      }
    } catch {
      // Chrome has not opened its debugging port yet.
    }
    await delay(DEVTOOLS_POLL_MS);
  }
  if (!version) throw new Error(`Chrome did not expose a debugging port on 127.0.0.1:${port}`);

  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  if (!page?.webSocketDebuggerUrl) throw new Error('Chrome exposed no page target to debug');
  const session = await connect(page.webSocketDebuggerUrl);
  return { child, session, port };
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    let nextId = 1;
    const pending = new Map();
    const listeners = new Set();

    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const { resolve: done, reject: fail } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) fail(new Error(`${message.error.message} (${message.error.code})`));
        else done(message.result);
        return;
      }
      for (const listener of listeners) listener(message);
    });

    socket.addEventListener('error', (err) => reject(err));
    socket.addEventListener('open', () => {
      resolve({
        send(method, params = {}) {
          return new Promise((done, fail) => {
            const id = nextId++;
            pending.set(id, { resolve: done, reject: fail });
            socket.send(JSON.stringify({ id, method, params }));
          });
        },
        on(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        close() {
          socket.close();
        },
      });
    });
  });
}

export async function openPage(session, url) {
  const logs = [];
  const detach = session.on((message) => {
    if (message.method === 'Runtime.consoleAPICalled') {
      const text = message.params.args
        .map((a) => a.value ?? a.description ?? a.type)
        .join(' ');
      logs.push({ type: message.params.type, text });
    }
    if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails;
      logs.push({ type: 'error', text: detail.exception?.description || detail.text });
    }
    if (message.method === 'Log.entryAdded') {
      logs.push({ type: message.params.entry.level, text: message.params.entry.text });
    }
  });

  await session.send('Runtime.enable');
  await session.send('Log.enable');
  await session.send('Page.enable');
  await session.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await session.send('Page.navigate', { url });
  return { logs, detach };
}

export async function waitFor(session, expression, { timeout = 20000, interval = 120 } = {}) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const result = await session.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.result?.value) return result.result.value;
    await delay(interval);
  }
  throw new Error(`Timed out after ${timeout}ms waiting for: ${expression}`);
}

export async function evaluate(session, expression) {
  const result = await session.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result?.value;
}

export async function screenshot(session, path, quality = 90) {
  await delay(250);
  const shot = await session.send('Page.captureScreenshot', { format: 'jpeg', quality, fromSurface: true });
  writeFileSync(path, Buffer.from(shot.data, 'base64'));
}

export async function close(browser) {
  try {
    browser.session.close();
  } catch {
    // The session is already gone.
  }
  browser.child.kill('SIGTERM');
  await delay(300);
  browser.child.kill('SIGKILL');
}
