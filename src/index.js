const CREW = [“Angga”, “Kemala”, “Rizki”, “Ari”, “Wendi”, “Dias”];

export default { async fetch(request, env) { const url = new
URL(request.url);

    // =========================================
    // BUAT POLLING BARU
    // =========================================
    if (url.pathname === "/api/create" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));

      if (!body.name || !body.date || !body.time || !body.location) {
        return json({ error: "Data event belum lengkap." }, 400);
      }

      const id = crypto.randomUUID().replaceAll("-", "").slice(0, 10);

      const masterStub = env.CREW_POLL.getByName("MASTER");
      const masterResponse = await masterStub.fetch(
        "https://internal/master/data"
      );

      const masterData = await masterResponse.json();

      const masterCrew =
        Array.isArray(masterData.crew) && masterData.crew.length
          ? masterData.crew
          : CREW;

      const stub = env.CREW_POLL.getByName(id);

      await stub.fetch("https://internal/init", {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({
          event: {
            name: String(body.name),
            date: String(body.date),
            time: String(body.time),
            location: String(body.location)
          },
          crew: masterCrew.map(name => ({
            name,
            status: null
          }))
        })
      });

      return json({
        id,
        url: new URL("/e/" + id, url.origin).toString()
      });
    }

    // =========================================
    // API MASTER CREW
    // =========================================
    if (url.pathname === "/api/crew" && request.method === "GET") {
      const stub = env.CREW_POLL.getByName("MASTER");
      return stub.fetch("https://internal/master/data");
    }

    if (url.pathname === "/api/crew" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));

      const stub = env.CREW_POLL.getByName("MASTER");

      return stub.fetch("https://internal/master/update", {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify(body)
      });
    }

    // =========================================
    // API POLLING
    // =========================================
    const api = url.pathname.match(

/^/api/event/([a-zA-Z0-9]+)/(data|claim|vote)$/ );

    if (api) {
      const stub = env.CREW_POLL.getByName(api[1]);

      const forwardRequest = new Request(
        "https://internal/" + api[2],
        {
          method: request.method,
          headers: request.headers,
          body:
            request.method === "GET" ||
            request.method === "HEAD"
              ? undefined
              : request.body
        }
      );

      return stub.fetch(forwardRequest);
    }

    // =========================================
    // HALAMAN POLLING CREW
    // =========================================
    if (/^\/e\/[a-zA-Z0-9]+$/.test(url.pathname)) {
      return new Response(APP_HTML, {
        headers: {
          "content-type": "text/html; charset=UTF-8"
        }
      });
    }

    // =========================================
    // HALAMAN ADMIN
    // =========================================
    return new Response(ADMIN_HTML, {
      headers: {
        "content-type": "text/html; charset=UTF-8"
      }
    });

} };

// ========================================= // DURABLE OBJECT //
=========================================

export class CrewPoll { constructor(ctx) { this.storage = ctx.storage; }

async fetch(request) { const url = new URL(request.url);

    // -----------------------------------------
    // MASTER CREW
    // -----------------------------------------
    if (url.pathname === "/master/data") {
      const crew =
        (await this.storage.get("masterCrew")) ||
        CREW;

      return json({ crew });
    }

    if (
      url.pathname === "/master/update" &&
      request.method === "POST"
    ) {
      const body = await request
        .json()
        .catch(() => ({}));

      let crew = Array.isArray(body.crew)
        ? body.crew
        : [];

      crew = crew
        .map(name => String(name).trim())
        .filter(Boolean)
        .filter(
          (name, i, list) =>
            list.indexOf(name) === i
        );

      if (!crew.length) {
        return json(
          {
            error: "Minimal harus ada 1 nama kru."
          },
          400
        );
      }

      await this.storage.put(
        "masterCrew",
        crew
      );

      return json({
        ok: true,
        crew
      });
    }

    // -----------------------------------------
    // INISIALISASI EVENT
    // -----------------------------------------
    if (
      url.pathname === "/init" &&
      request.method === "POST"
    ) {
      const body = await request.json();

      await this.storage.put(
        "event",
        body.event
      );

      const eventCrew =
        Array.isArray(body.crew) &&
        body.crew.length
          ? body.crew
          : CREW.map(name => ({
              name,
              status: null
            }));

      await this.storage.put("crew", eventCrew);

await this.storage.put(“claims”, {}); return json({ ok: true }); }

    // -----------------------------------------
    // AMBIL DATA POLLING
    // -----------------------------------------
    if (url.pathname === "/data") {
      const event =
        await this.storage.get("event");

      if (!event) {
        return json(
          {
            error: "Event tidak ditemukan."
          },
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

    // -----------------------------------------
    // SIMPAN JAWABAN CREW
    // -----------------------------------------
    if (url.pathname === "/claim" && request.method === "POST") {

const body = await request.json().catch(() => ({})); const name =
String(body.name || ““).trim(); const token = String(body.token
||”“).trim();

if (!name || !token) { return json({ error: “Login tidak valid.” },
400); }

const crew = (await this.storage.get(“crew”)) || CREW.map(name => ({
name, status: null }));

if (!crew.some(person => person.name === name)) { return json({ error:
“Nama crew tidak ditemukan.” }, 400); }

const claims = (await this.storage.get(“claims”)) || {};

if (claims[name] && claims[name] !== token) { return json({ error: “Nama
ini sudah login di perangkat lain.” }, 409); }

for (const [claimedName, claimedToken] of Object.entries(claims)) { if
(claimedToken === token && claimedName !== name) { return json({ error:
“Perangkat ini sudah terhubung ke nama lain.” }, 409); } }

claims[name] = token; await this.storage.put(“claims”, claims);

const person = crew.find(item => item.name === name);

return json({ ok: true, name, status: person?.status || null }); }

    if (
      url.pathname === "/vote" &&
      request.method === "POST"
    ) {
      const body = await request
        .json()
        .catch(() => ({}));

      const token = String(body.token || "").trim();
      const claims = (await this.storage.get("claims")) || {};

      if (!token || claims[body.name] !== token) {
        return json({
          error: "Silakan login dengan nama kamu terlebih dahulu."
        }, 403);
      }

      const crew =
        (await this.storage.get("crew")) ||
        CREW.map(name => ({
          name,
          status: null
        }));

      const person = crew.find(person => person.name === body.name);

      if (
        !person ||
        !["ready", "no"].includes(body.status)
      ) {
        return json({ error: "Vote tidak valid." }, 400);
      }

      if (person.status) {
        return json({
          error: "Status sudah terkunci. Hubungi admin jika ingin mengubahnya."
        }, 409);
      }

      const updated = crew.map(person => {
        if (person.name === body.name) {
          return {
            ...person,
            status: body.status
          };
        }

        return person;
      });

      await this.storage.put(
        "crew",
        updated
      );

      return json({
        ok: true
      });
    }

    return json(
      {
        error: "Not found"
      },
      404
    );

} }

// ========================================= // JSON HELPER //
=========================================

function json(data, status = 200) { return new Response(
JSON.stringify(data), { status, headers: { “content-type”:
“application/json; charset=UTF-8”, “cache-control”: “no-store” } } ); }

// ========================================= // CSS //
=========================================

const CSS = ` * { box-sizing: border-box; }

body { margin: 0; background: #f4f6f8; color: #111827; font-family:
system-ui, -apple-system, BlinkMacSystemFont, “Segoe UI”, sans-serif;
padding: 18px; }

.wrap { max-width: 720px; margin: auto; }

.card { background: white; border-radius: 22px; padding: 22px;
margin-bottom: 16px; box-shadow: 0 7px 25px #0000000d; }

.brand { text-align: center; margin-bottom: 25px; }

.brand-main { font-size: 14px; font-weight: 900; letter-spacing: 4px;
color: #667085; margin-bottom: 2px; }

.brand-title { font-size: 32px; font-weight: 950; letter-spacing: 1px;
color: #111827; }

h1 { margin: 0 0 8px; font-size: 28px; }

p { color: #667085; line-height: 1.5; }

label { display: block; font-weight: 800; margin: 14px 0 7px; }

input { width: 100%; padding: 14px; border: 1px solid #d0d5dd;
border-radius: 12px; font-size: 16px; background: white; }

button { border: 0; border-radius: 12px; padding: 12px 14px;
font-weight: 800; font-size: 14px; cursor: pointer; }

.primary { width: 100%; margin-top: 18px; background: #111827; color:
white; }

.primary:disabled { opacity: 0.6; cursor: wait; }

.ready { background: #dcfce7; color: #166534; }

.ready.selected { background: #16a34a; color: white; box-shadow: 0 0 0
3px #bbf7d0; }

.no { background: #fee2e2; color: #991b1b; }

.no.selected { background: #dc2626; color: white; box-shadow: 0 0 0 3px
#fecaca; }

.person { display: grid; grid-template-columns: 1fr auto auto; gap: 8px;
align-items: center; padding: 13px 0; border-bottom: 1px solid #eaecf0;
}

.person:last-child { border: 0; }

.name { font-weight: 800; }

.dot { display: inline-block; width: 12px; height: 12px; border-radius:
50%; background: #cbd5e1; margin-right: 8px; }

.green { background: #22c55e; }

.red { background: #ef4444; }

.meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;
margin-bottom: 12px; }

.stat { background: #f8fafc; border-radius: 14px; text-align: center;
padding: 12px; }

.stat b { display: block; font-size: 25px; }

.small { font-size: 12px; color: #667085; }

.event-info { background: #f8fafc; border-radius: 14px; padding: 14px;
line-height: 1.8; margin-top: 14px; }

.ok { margin-top: 15px; padding: 14px; background: #ecfdf3; color:
#027a48; border-radius: 12px; word-break: break-all; }

.copy { width: 100%; background: #eef2ff; color: #3730a3; margin-top:
10px; }

.whatsapp { width: 100%; background: #dcfce7; color: #166534;
margin-top: 10px; }

.open-link { display: block; text-align: center; margin-top: 12px;
font-weight: 800; text-decoration: none; color: #111827; }

.loading { text-align: center; padding: 20px; color: #667085; }

.login-overlay { position: fixed; inset: 0; background: rgba(17, 24, 39,
0.72); display: flex; align-items: center; justify-content: center;
padding: 18px; z-index: 9999; }

.login-box { width: min(100%, 430px); background: white; border-radius:
22px; padding: 24px; box-shadow: 0 20px 60px #00000033; }

.login-title { text-align: center; font-size: 24px; font-weight: 950;
margin-bottom: 8px; }

.login-subtitle { text-align: center; color: #667085; line-height: 1.5;
margin-bottom: 18px; }

.login-names { display: grid; gap: 9px; }

.login-name { width: 100%; background: #f8fafc; color: #111827; border:
1px solid #e2e8f0; text-align: left; padding: 14px 16px; }

.login-name:hover { background: #eef2ff; }

.login-error { margin-top: 12px; padding: 12px; border-radius: 12px;
background: #fef2f2; color: #b42318; font-weight: 700; }

.locked-message { grid-column: 1 / -1; margin-top: 5px; padding: 9px
10px; border-radius: 10px; background: #f8fafc; color: #667085;
font-size: 12px; font-weight: 700; text-align: center; }

.person.other-person button { opacity: 0.45; cursor: not-allowed; }

.person.my-person { background: #f8fafc; border-radius: 12px; padding:
13px 8px; }

button:disabled { cursor: not-allowed; }

@media(max-width:520px) { body { padding: 12px; }

.card { padding: 18px; border-radius: 18px; }

.brand-title { font-size: 27px; }

.person { grid-template-columns: 1fr auto auto; gap: 5px; }

.person button { padding: 10px 8px; font-size: 12px; }

.meta { gap: 5px; }

.stat { padding: 10px 5px; }

.stat b { font-size: 21px; } } `;

// ========================================= // ADMIN PAGE //
=========================================

const ADMIN_HTML = ` <!doctype html>
MAGICAL PROJECT - CREW READY
    <div class="brand">
      <div class="brand-main">MAGICAL PROJECT</div>
      <div class="brand-title">CREW READY</div>
    </div>

    <p>
      Buat polling ketersediaan crew,
      lalu kirim link-nya ke grup WhatsApp.
    </p>

    <label for="eventName">
      Nama event
    </label>

    <input
      id="eventName"
      value="Wedding"
      autocomplete="off"
    >

    <label for="eventDate">
      Tanggal
    </label>

    <input
      id="eventDate"
      type="date"
      value="2027-07-04"
    >

    <label for="eventTime">
      Waktu
    </label>

    <input
      id="eventTime"
      value="06:00 s/d selesai"
      autocomplete="off"
    >

    <label for="eventLocation">
      Lokasi
    </label>

    <input
      id="eventLocation"
      value="Gd. Bale Ageung Tasikmalaya"
      autocomplete="off"
    >

    <button
      id="createButton"
      class="primary"
      onclick="createPolling()"
    >
      BUAT POLLING
    </button>

    <div id="result"></div>

    <h1 style="font-size:22px;">👥 Kelola Crew</h1>

    <p>
      Daftar ini dipakai otomatis saat membuat event baru.
    </p>

    <div
      id="crewAdminList"
      class="loading"
    >
      Memuat daftar crew...
    </div>

    <div
      style="display:flex;gap:8px;margin-top:12px;"
    >
      <input
        id="newCrewName"
        placeholder="Nama kru baru"
        autocomplete="off"
      >

      <button
        style="background:#111827;color:white;white-space:nowrap;"
        onclick="addCrew()"
      >
        TAMBAH
      </button>
    </div>

`;

// ========================================= // CREW POLLING PAGE //
=========================================

const APP_HTML = ` <!doctype html>
MAGICAL PROJECT - CREW READY
    <div class="login-title">🔐 LOGIN NAMA MU</div>
    <div class="login-subtitle">Pilih nama kamu untuk mengisi ketersediaan crew.</div>
    <div id="loginNames" class="login-names"></div>
    <div id="loginError"></div>

    <div class="brand">
      <div class="brand-main">
        MAGICAL PROJECT
      </div>

      <div class="brand-title">
        CREW READY
      </div>
    </div>

    <h1 id="title">
      Memuat...
    </h1>

    <div
      id="details"
      class="event-info"
    >
      Memuat detail event...
    </div>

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

    <div id="list">

      <div class="loading">
        Memuat crew...
      </div>

    </div>

    <button
      class="copy"
      onclick="exportJpeg()"
    >
      📸 EXPORT HASIL KE JPEG
    </button>

`;
