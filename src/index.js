const CREW = ["Angga", "Kemala", "Rizki", "Ari", "Wendi", "Dias"];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Buat polling baru
    if (url.pathname === "/api/create" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));

      if (!body.name || !body.date || !body.time || !body.location) {
        return json({ error: "Data event belum lengkap." }, 400);
      }

      const id = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
      const stub = env.CREW_POLL.getByName(id);

      await stub.fetch("https://internal/init", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          event: {
            name: String(body.name),
            date: String(body.date),
            time: String(body.time),
            location: String(body.location)
          }
        })
      });

      return json({
        id,
        url: new URL("/e/" + id, url.origin).toString()
      });
    }

    // API polling
    const api = url.pathname.match(
      /^\/api\/event\/([a-zA-Z0-9]+)\/(data|vote)$/
    );

    if (api) {
      const stub = env.CREW_POLL.getByName(api[1]);

      return stub.fetch(
        new Request(
          "https://internal/" + api[2],
          request
        )
      );
    }

    // Halaman polling crew
    if (/^\/e\/[a-zA-Z0-9]+$/.test(url.pathname)) {
      return new Response(APP_HTML, {
        headers: {
          "content-type": "text/html; charset=UTF-8"
        }
      });
    }

    // Halaman admin
    return new Response(ADMIN_HTML, {
      headers: {
        "content-type": "text/html; charset=UTF-8"
      }
    });
  }
};


// ===============================
// DURABLE OBJECT
// ===============================

export class CrewPoll {
  constructor(ctx) {
    this.storage = ctx.storage;
  }

  async fetch(request) {
    const url = new URL(request.url);

    // Inisialisasi event
    if (url.pathname === "/init" && request.method === "POST") {
      const body = await request.json();

      await this.storage.put("event", body.event);

      await this.storage.put(
        "crew",
        CREW.map(name => ({
          name,
          status: null
        }))
      );

      return json({ ok: true });
    }

    // Ambil data polling
    if (url.pathname === "/data") {
      const event = await this.storage.get("event");

      if (!event) {
        return json(
          { error: "Event tidak ditemukan." },
          404
        );
      }

      const crew =
        (await this.storage.get("crew")) ||
        CREW.map(name => ({
          name,
          status: null
        }));

      return json({
        event,
        crew
      });
    }

    // Simpan jawaban crew
    if (
      url.pathname === "/vote" &&
      request.method === "POST"
    ) {
      const body = await request
        .json()
        .catch(() => ({}));

      if (
        !CREW.includes(body.name) ||
        !["ready", "no"].includes(body.status)
      ) {
        return json(
          { error: "Vote tidak valid." },
          400
        );
      }

      const crew =
        (await this.storage.get("crew")) ||
        CREW.map(name => ({
          name,
          status: null
        }));

      const updated = crew.map(person => {
        if (person.name === body.name) {
          return {
            ...person,
            status: body.status
          };
        }

        return person;
      });

      await this.storage.put("crew", updated);

      return json({
        ok: true
      });
    }

    return json(
      { error: "Not found" },
      404
    );
  }
}


// ===============================
// JSON HELPER
// ===============================

function json(data, status = 200) {
  return new Response(
    JSON.stringify(data),
    {
      status,
      headers: {
        "content-type":
          "application/json; charset=UTF-8",
        "cache-control": "no-store"
      }
    }
  );
}


// ===============================
// CSS
// ===============================

const CSS = `
* {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: #f4f6f8;
  color: #111827;
  font-family:
    system-ui,
    -apple-system,
    BlinkMacSystemFont,
    "Segoe UI",
    sans-serif;
  padding: 18px;
}

.wrap {
  max-width: 720px;
  margin: auto;
}

.card {
  background: white;
  border-radius: 22px;
  padding: 22px;
  margin-bottom: 16px;
  box-shadow: 0 7px 25px #0000000d;
}

h1 {
  margin: 0 0 8px;
  font-size: 28px;
}

p {
  color: #667085;
  line-height: 1.5;
}

label {
  display: block;
  font-weight: 800;
  margin: 14px 0 7px;
}

input {
  width: 100%;
  padding: 14px;
  border: 1px solid #d0d5dd;
  border-radius: 12px;
  font-size: 16px;
}

button {
  border: 0;
  border-radius: 12px;
  padding: 12px 14px;
  font-weight: 800;
  font-size: 14px;
  cursor: pointer;
}

.primary {
  width: 100%;
  margin-top: 18px;
  background: #111827;
  color: white;
}

.ready {
  background: #dcfce7;
  color: #166534;
}

.no {
  background: #fee2e2;
  color: #991b1b;
}

.person {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 8px;
  align-items: center;
  padding: 13px 0;
  border-bottom: 1px solid #eaecf0;
}

.person:last-child {
  border: 0;
}

.name {
  font-weight: 800;
}

.dot {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #cbd5e1;
  margin-right: 8px;
}

.green {
  background: #22c55e;
}

.red {
  background: #ef4444;
}

.meta {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 12px;
}

.stat {
  background: #f8fafc;
  border-radius: 14px;
  text-align: center;
  padding: 12px;
}

.stat b {
  display: block;
  font-size: 25px;
}

.small {
  font-size: 12px;
  color: #667085;
}

.ok {
  margin-top: 15px;
  padding: 14px;
  background: #ecfdf3;
  color: #027a48;
  border-radius: 12px;
  word-break: break-all;
}

.copy {
  width: 100%;
  background: #eef2ff;
  color: #3730a3;
  margin-top: 10px;
}

@media(max-width:520px) {
  .person button {
    padding: 10px 8px;
    font-size: 12px;
  }
}
`;


// ===============================
// ADMIN PAGE
// ===============================

const ADMIN_HTML = `
<!doctype html>
<html lang="id">

<head>
<meta charset="utf-8">
<meta name="viewport"
content="width=device-width,initial-scale=1">

<title>Crew Ready</title>

<style>
${CSS}
</style>

</head>

<body>

<main class="wrap">

<div class="card">

<h1>🟢 Crew Ready</h1>

<p>
Buat polling ketersediaan crew,
lalu kirim link-nya ke grup WhatsApp.
</p>

<label>Nama event</label>

<input
id="name"
value="Wedding"
>

<label>Tanggal</label>

<input
id="date"
type="date"
>

<label>Waktu</label>

<input
id="time"
value="06:00 s/d selesai"
>

<label>Lokasi</label>

<input
id="location"
value="Bale Ageung Tasikmalaya"
>

<button
class="primary"
onclick="create()"
>
BUAT POLLING
</button>

<div id="result"></div>

</div>

</main>


<script>

let pollUrl = "";

async function create() {

  const data = {
    name: name.value,
    date: date.value,
    time: time.value,
    location: location.value
  };

  if (
    !data.name ||
    !data.date ||
    !data.time ||
    !data.location
  ) {
    alert("Lengkapi semua data.");
    return;
  }

  const response = await fetch(
    "/api/create",
    {
      method: "POST",
      headers: {
        "content-type":
          "application/json"
      },
      body: JSON.stringify(data)
    }
  );

  const x = await response.json();

  if (x.url) {

    pollUrl = x.url;

    result.innerHTML = \`
      <div class="ok">

        <b>Polling berhasil dibuat!</b>

        <br><br>

        \${x.url}

        <button
          class="copy"
          onclick="copyLink()"
        >
          SALIN LINK
        </button>

        <a
          style="
            display:block;
            text-align:center;
            margin-top:12px;
            font-weight:800
          "
          href="\${x.url}"
        >
          BUKA POLLING →
        </a>

      </div>
    \`;

  } else {

    result.textContent =
      x.error || "Gagal membuat polling.";

  }
}


function copyLink() {

  navigator.clipboard.writeText(
    pollUrl
  );

  alert("Link berhasil disalin!");
}

</script>

</body>
</html>
`;


// ===============================
// CREW POLLING PAGE
// ===============================

const APP_HTML = `
<!doctype html>
<html lang="id">

<head>

<meta charset="utf-8">

<meta
name="viewport"
content="width=device-width,initial-scale=1"
>

<title>Crew Ready</title>

<style>
${CSS}
</style>

</head>

<body>

<main class="wrap">

<div class="card">

<h1 id="title">
Memuat...
</h1>

<div id="details"></div>

</div>


<div class="card">

<div class="meta">

<div class="stat">

<b id="ready">0</b>

<span class="small">
READY
</span>

</div>


<div class="stat">

<b id="no">0</b>

<span class="small">
TIDAK
</span>

</div>


<div class="stat">

<b id="pending">0</b>

<span class="small">
BELUM JAWAB
</span>

</div>

</div>


<div id="list"></div>

</div>


<div class="card">

<button
class="copy"
onclick="exportJpeg()"
>
📸 EXPORT HASIL KE JPEG
</button>

</div>

</main>


<canvas
id="canvas"
style="display:none"
></canvas>


<script>

const id =
location.pathname
.split("/")
.pop();

let current;


async function load() {

  const response =
    await fetch(
      "/api/event/" +
      id +
      "/data"
    );

  const x =
    await response.json();

  if (x.error) {

    document.body.innerHTML =
      "<div class='card'>" +
      "<h1>Event tidak ditemukan</h1>" +
      "</div>";

    return;
  }

  current = x;

  title.textContent =
    x.event.name;

  details.innerHTML =
    "📅 " +
    formatDate(x.event.date) +
    "<br>🕐 " +
    escapeHtml(x.event.time) +
    "<br>📍 " +
    escapeHtml(x.event.location);


  const count = {
    ready: 0,
    no: 0,
    pending: 0
  };


  x.crew.forEach(person => {

    count[
      person.status || "pending"
    ]++;

  });


  ready.textContent =
    count.ready;

  no.textContent =
    count.no;

  pending.textContent =
    count.pending;


  list.innerHTML =
    x.crew.map(person => \`

      <div class="person">

        <div class="name">

          <span
            class="dot
            \${
              person.status === "ready"
              ? "green"
              : person.status === "no"
              ? "red"
              : ""
            }"
          ></span>

          \${escapeHtml(person.name)}

        </div>


        <button
          class="ready"
          onclick="vote(
            '\${person.name}',
            'ready'
          )"
        >
          🟢 READY
        </button>


        <button
          class="no"
          onclick="vote(
            '\${person.name}',
            'no'
          )"
        >
          🔴 TIDAK
        </button>

      </div>

    \`).join("");

}


async function vote(
  name,
  status
) {

  await fetch(
    "/api/event/" +
    id +
    "/vote",
    {
      method: "POST",
      headers: {
        "content-type":
          "application/json"
      },
      body: JSON.stringify({
        name,
        status
      })
    }
  );

  await load();
}


function formatDate(value) {

  return new Date(
    value + "T00:00:00"
  ).toLocaleDateString(
    "id-ID",
    {
      day: "numeric",
      month: "long",
      year: "numeric"
    }
  );

}


function escapeHtml(value) {

  return String(value)
    .replace(
      /[&<>"']/g,
      character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[character])
    );

}


function exportJpeg() {

  const canvas =
    document.getElementById(
      "canvas"
    );

  const ctx =
    canvas.getContext("2d");

  canvas.width = 1200;
  canvas.height = 850;

  ctx.fillStyle = "#ffffff";

  ctx.fillRect(
    0,
    0,
    canvas.width,
    canvas.height
  );


  ctx.fillStyle = "#111827";

  ctx.font =
    "bold 48px Arial";

  ctx.fillText(
    current.event.name,
    70,
    80
  );


  ctx.font =
    "25px Arial";

  ctx.fillText(
    formatDate(
      current.event.date
    ) +
    " • " +
    current.event.time,
    70,
    125
  );


  ctx.fillText(
    current.event.location,
    70,
    165
  );


  let y = 235;


  current.crew.forEach(
    person => {

      ctx.fillStyle =
        person.status === "ready"
        ? "#16a34a"
        : person.status === "no"
        ? "#dc2626"
        : "#6b7280";


      ctx.beginPath();

      ctx.arc(
        85,
        y - 8,
        10,
        0,
        Math.PI * 2
      );

      ctx.fill();


      ctx.fillStyle =
        "#111827";

      ctx.font =
        "bold 29px Arial";

      ctx.fillText(
        person.name,
        115,
        y
      );


      ctx.font =
        "25px Arial";

      ctx.fillText(
        person.status === "ready"
        ? "READY"
        : person.status === "no"
        ? "TIDAK"
        : "BELUM JAWAB",
        410,
        y
      );


      y += 75;

    }
  );


  ctx.font =
    "bold 28px Arial";

  ctx.fillText(
    "READY " +
    ready.textContent +
    " • TIDAK " +
    no.textContent +
    " • BELUM JAWAB " +
    pending.textContent,
    70,
    720
  );


  const link =
    document.createElement("a");

  link.download =
    "crew-ready-" +
    id +
    ".jpg";

  link.href =
    canvas.toDataURL(
      "image/jpeg",
      0.92
    );

  link.click();

}


load();

setInterval(
  load,
  5000
);

</script>

</body>
</html>
`;
