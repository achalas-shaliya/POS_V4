self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (
    request.method !== "GET" ||
    request.mode !== "navigate" ||
    new URL(request.url).origin !== self.location.origin
  ) {
    return;
  }

  event.respondWith(
    fetch(request).catch(
      () =>
        new Response(
          `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#0f766e">
    <title>Connection unavailable - POS Console</title>
    <style>
      body { margin: 0; padding: 2rem; background: #f6f5ef; color: #13202a; font-family: sans-serif; }
      main { max-width: 32rem; margin: 10vh auto; }
      a { display: inline-block; padding: .75rem 1rem; background: #0f766e; color: white; text-decoration: none; border-radius: .5rem; }
    </style>
  </head>
  <body>
    <main>
      <h1>Connection unavailable</h1>
      <p>POS Console needs a connection to the cloud server.</p>
      <a href="/dashboard">Try again</a>
    </main>
  </body>
</html>`,
          {
            status: 503,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          },
        ),
    ),
  );
});