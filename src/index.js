const CREW = ["Angga", "Kemala", "Rizki", "Ari", "Wendi", "Dias"];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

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
      /^\/api\/event\/([a-zA-Z0-9]+)\/(data|claim|vote)$/
    );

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
  }
};


// =========================================
// DURABLE OBJECT
// =========================================

export class CrewPoll {
  constructor(ctx) {
    this.storage = ctx.storage;
  }

  async fetch(request) {
    const url = new URL(request.url);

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
      await this.storage.put("claims", {});
      return json({ ok: true });
    }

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
    // LOGIN / CLAIM NAMA CREW
    // -----------------------------------------
    if (url.pathname === "/claim" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const name = String(body.name || "").trim();
      const token = String(body.token || "").trim();

      if (!name || !token) {
        return json({
          error: "Login tidak valid."
        }, 400);
      }

      const crew =
        (await this.storage.get("crew")) ||
        CREW.map(name => ({
          name,
          status: null
        }));

      if (!crew.some(person => person.name === name)) {
        return json({
          error: "Nama crew tidak ditemukan."
        }, 400);
      }

      const claims =
        (await this.storage.get("claims")) || {};

      if (
        claims[name] &&
        claims[name] !== token
      ) {
        return json({
          error:
            "Nama ini sudah login di perangkat lain."
        }, 409);
      }

      for (
        const [claimedName, claimedToken]
        of Object.entries(claims)
      ) {
        if (
          claimedToken === token &&
          claimedName !== name
        ) {
          return json({
            error:
              "Perangkat ini sudah terhubung ke nama lain."
          }, 409);
        }
      }

      claims[name] = token;

      await this.storage.put(
        "claims",
        claims
      );

      const person =
        crew.find(
          item => item.name === name
        );

      return json({
        ok: true,
        name,
        status: person?.status || null
      });
    }

    // -----------------------------------------
    // SIMPAN JAWABAN CREW
    // -----------------------------------------
    if (
      url.pathname === "/vote" &&
      request.method === "POST"
    ) {
      const body = await request
        .json()
        .catch(() => ({}));

      const token =
        String(body.token || "").trim();

      const claims =
        (await this.storage.get("claims")) || {};

      if (
        !token ||
        claims[body.name] !== token
      ) {
        return json({
          error:
            "Silakan login dengan nama kamu terlebih dahulu."
        }, 403);
      }

      const crew =
        (await this.storage.get("crew")) ||
        CREW.map(name => ({
          name,
          status: null
        }));

      const person =
        crew.find(
          person => person.name === body.name
        );

      if (
        !person ||
        !["ready", "no"].includes(body.status)
      ) {
        return json(
          {
            error: "Vote tidak valid."
          },
          400
        );
      }

      if (person.status) {
        return json({
          error:
            "Status sudah terkunci. Hubungi admin jika ingin mengubahnya."
        }, 409);
      }

      const updated =
        crew.map(person => {

          if (
            person.name === body.name
          ) {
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
  }
}


// =========================================
// JSON HELPER
// =========================================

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


// =========================================
// CSS
// =========================================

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

.brand {
  text-align: center;
  margin-bottom: 25px;
}

.brand-main {
  font-size: 14px;
  font-weight: 900;
  letter-spacing: 4px;
  color: #667085;
  margin-bottom: 2px;
}

.brand-title {
  font-size: 32px;
  font-weight: 950;
  letter-spacing: 1px;
  color: #111827;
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
  background: white;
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

.primary:disabled {
  opacity: 0.6;
  cursor: wait;
}

.ready {
  background: #dcfce7;
  color: #166534;
}

.ready.selected {
  background: #16a34a;
  color: white;
  box-shadow: 0 0 0 3px #bbf7d0;
}

.no {
  background: #fee2e2;
  color: #991b1b;
}

.no.selected {
  background: #dc2626;
  color: white;
  box-shadow: 0 0 0 3px #fecaca;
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

.event-info {
  background: #f8fafc;
  border-radius: 14px;
  padding: 14px;
  line-height: 1.8;
  margin-top: 14px;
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

.whatsapp {
  width: 100%;
  background: #dcfce7;
  color: #166534;
  margin-top: 10px;
}

.open-link {
  display: block;
  text-align: center;
  margin-top: 12px;
  font-weight: 800;
  text-decoration: none;
  color: #111827;
}

.loading {
  text-align: center;
  padding: 20px;
  color: #667085;
}

.login-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgba(17, 24, 39, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
}

.login-box {
  width: 100%;
  max-width: 420px;
  background: white;
  border-radius: 22px;
  padding: 24px;
  box-shadow: 0 20px 60px #00000033;
}

.login-title {
  text-align: center;
  font-size: 24px;
  font-weight: 950;
  margin-bottom: 6px;
}

.login-subtitle {
  text-align: center;
  color: #667085;
  margin-bottom: 18px;
}

.login-names {
  display: grid;
  gap: 9px;
}

.login-name {
  width: 100%;
  background: #f8fafc;
  color: #111827;
  border: 1px solid #e4e7ec;
  text-align: left;
  padding: 14px 16px;
}

.login-name:hover {
  background: #eef2ff;
}

.person button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.status-locked {
  margin-top: 12px;
  padding: 12px;
  border-radius: 12px;
  background: #fff7ed;
  color: #9a3412;
  font-size: 13px;
  font-weight: 800;
  text-align: center;
}

@media(max-width:520px) {
  body {
    padding: 12px;
  }

  .card {
    padding: 18px;
    border-radius: 18px;
  }

  .brand-title {
    font-size: 27px;
  }

  .person {
    grid-template-columns: 1fr auto auto;
    gap: 5px;
  }

  .person button {
    padding: 10px 8px;
    font-size: 12px;
  }

  .meta {
    gap: 5px;
  }

  .stat {
    padding: 10px 5px;
  }

  .stat b {
    font-size: 21px;
  }
}
`;


// =========================================
// ADMIN PAGE
// =========================================

const ADMIN_HTML = `
<!doctype html>
<html lang="id">

<head>

<meta charset="utf-8">

<meta
  name="viewport"
  content="width=device-width,initial-scale=1"
>

<title>MAGICAL PROJECT - CREW READY</title>

<style>
${CSS}
</style>

</head>

<body>

<main class="wrap">

  <div class="card">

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

  </div>

  <div class="card">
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

  </div>

</main>

<script>

let pollUrl = "";

let masterCrew = [];


// =========================================
// LOAD MASTER CREW
// =========================================

async function loadCrewAdmin() {

  const list =
    document.getElementById("crewAdminList");

  try {

    const response =
      await fetch("/api/crew");

    const data =
      await response.json();

    masterCrew =
      data.crew || [];

    list.innerHTML =
      masterCrew
        .map((name, index) =>
          '<div class="person">' +
          '<div class="name">' +
          (index + 1) +
          '. ' +
          escapeHtml(name) +
          '</div>' +

          '<button class="no" onclick="removeCrew(' +
          JSON.stringify(name) +
          ')">' +
          'HAPUS' +
          '</button>' +

          '</div>'
        )
        .join("");

  } catch {

    list.innerHTML =
      '<div style="color:#b42318;font-weight:700;">' +
      'Gagal memuat daftar crew.' +
      '</div>';

  }

}


// =========================================
// SAVE MASTER CREW
// =========================================

async function saveCrew() {

  const response =
    await fetch("/api/crew", {

      method: "POST",

      headers: {
        "content-type":
          "application/json"
      },

      body:
        JSON.stringify({
          crew: masterCrew
        })

    });

  const data =
    await response.json();

  if (!response.ok) {
    throw new Error(
      data.error ||
      "Gagal menyimpan daftar crew."
    );
  }

  masterCrew =
    data.crew;

  await loadCrewAdmin();

}


// =========================================
// TAMBAH CREW
// =========================================

async function addCrew() {

  const input =
    document.getElementById(
      "newCrewName"
    );

  const name =
    input.value.trim();

  if (!name) {
    return alert(
      "Masukkan nama kru."
    );
  }

  if (
    masterCrew.some(
      person =>
        person.toLowerCase() ===
        name.toLowerCase()
    )
  ) {
    return alert(
      "Nama kru sudah ada."
    );
  }

  masterCrew.push(name);

  try {

    await saveCrew();

    input.value = "";

  } catch (error) {

    masterCrew.pop();

    alert(error.message);

  }

}


// =========================================
// HAPUS CREW
// =========================================

async function removeCrew(name) {

  if (masterCrew.length <= 1) {

    return alert(
      "Minimal harus ada 1 nama kru."
    );

  }

  if (
    !confirm(
      "Hapus " +
      name +
      " dari daftar crew aktif?"
    )
  ) {
    return;
  }

  const oldCrew =
    [...masterCrew];

  masterCrew =
    masterCrew.filter(
      person => person !== name
    );

  try {

    await saveCrew();

  } catch (error) {

    masterCrew =
      oldCrew;

    alert(
      error.message
    );

  }

}


// =========================================
// BUAT POLLING
// =========================================

async function createPolling() {

  const eventName =
    document
      .getElementById("eventName")
      .value
      .trim();

  const eventDate =
    document
      .getElementById("eventDate")
      .value;

  const eventTime =
    document
      .getElementById("eventTime")
      .value
      .trim();

  const eventLocation =
    document
      .getElementById("eventLocation")
      .value
      .trim();

  const result =
    document.getElementById(
      "result"
    );

  const button =
    document.getElementById(
      "createButton"
    );

  if (
    !eventName ||
    !eventDate ||
    !eventTime ||
    !eventLocation
  ) {

      alert(
      "Lengkapi semua data event."
    );

    return;

  }

  button.disabled = true;

  button.textContent =
    "MEMBUAT POLLING...";

  result.innerHTML = "";

  try {

    const response =
      await fetch(
        "/api/create",
        {
          method: "POST",

          headers: {
            "content-type":
              "application/json"
          },

          body:
            JSON.stringify({
              name: eventName,
              date: eventDate,
              time: eventTime,
              location: eventLocation
            })
        }
      );

    const data =
      await response.json();

    if (
      !response.ok ||
      !data.url
    ) {

      throw new Error(
        data.error ||
        "Gagal membuat polling."
      );

    }

    pollUrl =
      data.url;

    const whatsappText =
      "MAGICAL PROJECT - CREW READY\\n\\n" +
      eventName + "\\n" +
      "📅 " +
      formatDate(eventDate) +
      "\\n" +
      "🕐 " +
      eventTime +
      "\\n" +
      "📍 " +
      eventLocation +
      "\\n\\n" +
      "Silakan isi ketersediaan crew di link berikut:\\n" +
      data.url;

    const whatsappUrl =
      "https://wa.me/?text=" +
      encodeURIComponent(
        whatsappText
      );

    result.innerHTML = \`
      <div class="ok">

        <b>
          Polling berhasil dibuat! 🎉
        </b>

        <br><br>

        <div>
          \${escapeHtml(data.url)}
        </div>

        <button
          class="copy"
          onclick="copyLink()"
        >
          SALIN LINK
        </button>

        <a
          class="open-link"
          href="\${data.url}"
        >
          BUKA POLLING →
        </a>

        <a
          class="whatsapp"
          style="
            display:block;
            text-align:center;
            text-decoration:none;
            padding:12px 14px;
            border-radius:12px;
            font-weight:800;
          "
          href="\${whatsappUrl}"
          target="_blank"
        >
          KIRIM KE WHATSAPP
        </a>

      </div>
    \`;

  } catch (error) {

    result.innerHTML =
      '<div style="margin-top:15px;color:#b42318;font-weight:700;">' +
      escapeHtml(error.message) +
      '</div>';

  } finally {

    button.disabled = false;

    button.textContent =
      "BUAT POLLING";

  }

}


// =========================================
// COPY LINK
// =========================================

async function copyLink() {

  if (!pollUrl) return;

  try {

    await navigator.clipboard
      .writeText(pollUrl);

    alert(
      "Link berhasil disalin!"
    );

  } catch {

    prompt(
      "Salin link polling:",
      pollUrl
    );

  }

}


// =========================================
// FORMAT TANGGAL
// =========================================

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


// =========================================
// SECURITY
// =========================================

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


loadCrewAdmin();

</script>

</body>
</html>
`;


// =========================================
// CREW POLLING PAGE
// =========================================

const APP_HTML = `
<!doctype html>
<html lang="id">

<head>

<meta charset="utf-8">

<meta
  name="viewport"
  content="width=device-width,initial-scale=1"
>

<title>MAGICAL PROJECT - CREW READY</title>

<style>
${CSS}
</style>

</head>

<body>

<div id="loginOverlay" class="login-overlay">
  <div class="login-box">
    <div class="login-title">🔐 LOGIN NAMA MU</div>

    <div class="login-subtitle">
      Pilih nama kamu untuk melanjutkan.
    </div>

    <div
      id="loginNames"
      class="login-names"
    >
      <div class="loading">
        Memuat nama crew...
      </div>
    </div>

  </div>
</div>


<main class="wrap">

  <div class="card">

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

  </div>


  <div class="card">

    <div class="meta">

      <div class="stat">

        <b id="ready">
          0
        </b>

        <span class="small">
          READY
        </span>

      </div>

      <div class="stat">

        <b id="no">
          0
        </b>

        <span class="small">
          TIDAK
        </span>

      </div>

      <div class="stat">

        <b id="pending">
          0
        </b>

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
  window.location.pathname
    .split("/")
    .pop();

let current = null;
let identity = null;
let loginBusy = false;

const identityKey =
  "crew-ready-identity-" + id;

try {

  const saved =
    localStorage.getItem(
      identityKey
    );

  if (saved) {
    identity =
      JSON.parse(saved);
  }

} catch {

  identity = null;

}


// =========================================
// LOAD DATA
// =========================================

async function load() {

  try {

    const response =
      await fetch(
        "/api/event/" +
        encodeURIComponent(id) +
        "/data"
      );

    const data =
      await response.json();

    if (
      !response.ok ||
      data.error
    ) {

      document.body.innerHTML =
        \`
        <main class="wrap">

          <div class="card">

            <div class="brand">

              <div class="brand-main">
                MAGICAL PROJECT
              </div>

              <div class="brand-title">
                CREW READY
              </div>

            </div>

            <h1>
              Event tidak ditemukan
            </h1>

            <p>
              Link polling mungkin sudah tidak valid.
            </p>

          </div>

        </main>
        \`;

      return;

    }

    current = data;

    if (identity) {

      try {

        const claimResponse =
          await fetch(
            "/api/event/" +
            encodeURIComponent(id) +
            "/claim",
            {
              method: "POST",

              headers: {
                "content-type":
                  "application/json"
              },

              body:
                JSON.stringify(identity)
            }
          );

        if (!claimResponse.ok) {

          identity = null;

          localStorage.removeItem(
            identityKey
          );

        }

      } catch {

        // Identitas tetap dipertahankan
        // jika jaringan sedang bermasalah.

      }

    }

    document
      .getElementById("title")
      .textContent =
      data.event.name;

    document
      .getElementById("details")
      .innerHTML =
      "📅 " +
      formatDate(
        data.event.date
      ) +
      "<br>🕐 " +
      escapeHtml(
        data.event.time
      ) +
      "<br>📍 " +
      escapeHtml(
        data.event.location
      );


    const count = {
      ready: 0,
      no: 0,
      pending: 0
    };


    data.crew.forEach(
      person => {

        const status =
          person.status ||
          "pending";

        count[status]++;

      }
    );


    document
      .getElementById("ready")
      .textContent =
      count.ready;

    document
      .getElementById("no")
      .textContent =
      count.no;

    document
      .getElementById("pending")
      .textContent =
      count.pending;


    renderCrew(
      data.crew
    );

    renderLogin(
      data.crew
    );

  } catch (error) {

    console.error(error);

  }

}


// =========================================
// LOGIN CREW
// =========================================

function renderLogin(crew) {

  const overlay =
    document.getElementById(
      "loginOverlay"
    );

  const names =
    document.getElementById(
      "loginNames"
    );

  if (!overlay || !names) {
    return;
  }

  if (
    identity &&
    crew.some(
      person =>
        person.name ===
        identity.name
    )
  ) {

    overlay.style.display =
      "none";

    return;

  }

  identity = null;

  localStorage.removeItem(
    identityKey
  );

  names.innerHTML =
    crew.map(
      person => \`
        <button
          class="login-name"
          onclick="loginAs('\${escapeJs(person.name)}')"
          \${person.status ? "disabled" : ""}
        >
          👤 \${escapeHtml(person.name)}
          \${person.status ? " — SUDAH MENJAWAB" : ""}
        </button>
      \`
    ).join("");

  overlay.style.display =
    "flex";
}


async function loginAs(name) {

  if (loginBusy) {
    return;
  }

  loginBusy = true;

  document
    .querySelectorAll(
      ".login-name"
    )
    .forEach(
      button => {
        button.disabled = true;
      }
    );

  try {

    const token =
      crypto.randomUUID();

    const response =
      await fetch(
        "/api/event/" +
        encodeURIComponent(id) +
        "/claim",
        {
          method: "POST",

          headers: {
            "content-type":
              "application/json"
          },

          body:
            JSON.stringify({
              name,
              token
            })
        }
      );

    const data =
      await response.json();

    if (!response.ok) {

      throw new Error(
        data.error ||
        "Nama tersebut tidak bisa digunakan."
      );

    }

    identity = {
      name,
      token
    };

    localStorage.setItem(
      identityKey,
      JSON.stringify(identity)
    );

    document
      .getElementById(
        "loginOverlay"
      )
      .style.display =
      "none";

    await load();

  } catch (error) {

    alert(
      error.message
    );

    renderLogin(
      current?.crew || []
    );

  } finally {

    loginBusy = false;

  }

}


function renderCrew(crew) {

  document
    .getElementById("list")
    .innerHTML =

      crew
        .map(
          person => {

            const isMe =
              identity &&
              identity.name ===
              person.name;

            const readySelected =
              person.status === "ready"
                ? "selected"
                : "";

            const noSelected =
              person.status === "no"
                ? "selected"
                : "";

            const dotClass =
              person.status === "ready"
                ? "green"
                : person.status === "no"
                ? "red"
                : "";

            const locked =
              Boolean(
                person.status
              );

            const enabled =
              Boolean(isMe) &&
              !locked;

            return \`
              <div class="person">

                <div class="name">

                  <span
                    class="dot \${dotClass}"
                  ></span>

                  \${escapeHtml(
                    person.name
                  )}

                </div>

                <button
                  class="ready \${readySelected}"
                  \${enabled ? "" : "disabled"}
                  onclick="vote(
                    '\${escapeJs(person.name)}',
                    'ready'
                  )"
                >
                  🟢 READY
                </button>

                <button
                  class="no \${noSelected}"
                  \${enabled ? "" : "disabled"}
                  onclick="vote(
                    '\${escapeJs(person.name)}',
                    'no'
                  )"
                >
                  🔴 TIDAK
                </button>

              </div>

              \${
                isMe && locked
                  ? \`
                    <div class="status-locked">
                      🔒 STATUS SUDAH TERKUNCI —
                      HUBUNGI ADMIN JIKA INGIN MENGUBAH
                    </div>
                  \`
                  : ""
              }
            \`;

          }
        )
        .join("");

}


// =========================================
// VOTE
// =========================================

async function vote(
  name,
  status
) {

  if (
    !identity ||
    identity.name !== name
  ) {
    return;
  }

  const person =
    current?.crew?.find(
      item =>
        item.name === name
    );

  if (person?.status) {

    alert(
      "Status sudah terkunci. Hubungi admin jika ingin mengubahnya."
    );

    return;

  }

  try {

    const response =
      await fetch(
        "/api/event/" +
        encodeURIComponent(id) +
        "/vote",
        {
          method: "POST",

          headers: {
            "content-type":
              "application/json"
          },

          body:
            JSON.stringify({
              name,
              status,
              token:
                identity.token
            })
        }
      );

    const data =
      await response.json();

    if (!response.ok) {

      throw new Error(
        data.error ||
        "Gagal menyimpan jawaban."
      );

    }

    await load();

  } catch (error) {

    alert(
      error.message
    );

  }

}


// =========================================
// FORMAT TANGGAL
// =========================================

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


// =========================================
// SECURITY
// =========================================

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


function escapeJs(value) {

  return JSON.stringify(
    String(value)
  ).slice(1, -1);

}


// =========================================
// EXPORT JPEG
// =========================================

function exportJpeg() {

  if (!current) {

    alert(
      "Data belum selesai dimuat."
    );

    return;

  }

  const canvas =
    document.getElementById(
      "canvas"
    );

  const ctx =
    canvas.getContext("2d");

  canvas.width = 1200;

  canvas.height = 850;


  // Background

  ctx.fillStyle =
    "#ffffff";

  ctx.fillRect(
    0,
    0,
    canvas.width,
    canvas.height
  );


  // Brand

  ctx.fillStyle =
    "#667085";

  ctx.font =
    "bold 22px Arial";

  ctx.fillText(
    "MAGICAL PROJECT",
    70,
    65
  );


  ctx.fillStyle =
    "#111827";

  ctx.font =
    "bold 48px Arial";

  ctx.fillText(
    "CREW READY",
    70,
    115
  );


  // Event name

  ctx.font =
    "bold 38px Arial";

  ctx.fillText(
    current.event.name,
    70,
    175
  );


  // Event info

  ctx.font =
    "23px Arial";

  ctx.fillText(
    formatDate(
      current.event.date
    ) +
    " • " +
    current.event.time,
    70,
    215
  );

  ctx.fillText(
    current.event.location,
    70,
    250
  );


  // Crew list

  let y = 325;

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


      y += 65;

    }
  );


  // Summary

  const readyCount =
    current.crew.filter(
      person =>
        person.status === "ready"
    ).length;

  const noCount =
    current.crew.filter(
      person =>
        person.status === "no"
    ).length;

  const pendingCount =
    current.crew.filter(
      person =>
        !person.status
    ).length;


  ctx.fillStyle =
    "#111827";

  ctx.font =
    "bold 27px Arial";

  ctx.fillText(
    "READY " +
    readyCount +
    " • TIDAK " +
    noCount +
    " • BELUM JAWAB " +
    pendingCount,
    70,
    755
  );


  // Download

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


// =========================================
// INITIAL LOAD
// =========================================

load();

setInterval(
  load,
  5000
);

</script>

</body>
</html>
`;
