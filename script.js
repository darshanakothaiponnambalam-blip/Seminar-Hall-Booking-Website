/* =====================================================================
   Seminar Hall Booking System  -  script.js
   Concepts used: IntersectionObserver, <dialog>, Blob download, requestAnimationFrame,
   ES6+ (const/let, arrow functions, template literals,
   destructuring, spread, async/await), DOM manipulation, event handling,
   Fetch API with JSON, localStorage, form validation.
   ===================================================================== */
"use strict";

/* ---------- 1. Constants and application state ---------- */
const STORAGE_KEY = "shb_bookings_v1";          // localStorage key for bookings made by the user
const OPEN_TIME = "08:00";                      // hall opening time
const CLOSE_TIME = "18:00";                     // hall closing time

// Fallback data is used when the page is opened by double-clicking the file
// (browsers block fetch() for file:// URLs). With Live Server, fetch works.
const FALLBACK_HALLS = [
  { id: "H1", name: "Srinivasa Auditorium", block: "Near SS Block", capacity: 3600, type: "Auditorium", facilities: ["Projector", "Sound System", "Stage"] },
  { id: "H2", name: "Seminar Hall", block: "SS Block", floor: "First Floor", capacity: 50, type: "Seminar Hall", facilities: ["Projector", "Sound System", "Wi-Fi"] },
  { id: "H3", name: "Seminar Hall", block: "Ramanujalu Naidu", floor: "First Floor", capacity: 500, type: "Seminar Hall", facilities: ["Smart Board", "Wi-Fi","Air conditioning","Sound System","Stage"] },
  {id:"H4",name:"Seminar Hall",block:"New Block",floor:"Second floor",capacity:500, type:"Seminar Hall",facilities: ["Smart Board","Air Conditioning","Sound System"]}
];

const state = { halls: [], bookings: [], lastAdded: null };

/* ---------- 2. DOM references (one place, easy to read) ---------- */
const $ = (id) => document.getElementById(id);   // tiny helper: $("name") === document.getElementById("name")
const el = {
  navToggle: $("navToggle"), mainNav: $("mainNav"),
  hallGrid: $("hallGrid"), hallsStatus: $("hallsStatus"),
  searchBox: $("searchBox"), typeFilter: $("typeFilter"), capFilter: $("capFilter"),
  form: $("bookingForm"), hallSelect: $("hallSelect"), date: $("date"), start: $("start"), end: $("end"),
  availability: $("availabilityInfo"), formMessage: $("formMessage"),
  bookingBody: $("bookingBody"), emptyMsg: $("emptyMsg"),
  sortSelect: $("sortSelect"), purpose: $("purpose"), purposeCount: $("purposeCount"),
  bookingSearch: $("bookingSearch"), timeline: $("timeline"), tlBar: $("tlBar"), tlScale: $("tlScale"),
  modal: $("hallModal"), modalTitle: $("modalTitle"), modalBody: $("modalBody"),
  statHalls: $("statHalls"), statBookings: $("statBookings"), statSeats: $("statSeats")
};

/* ---------- 3. Fetch API: load JSON data ---------- */
async function loadJSON(url) {
  const response = await fetch(url);                         // send HTTP request
  if (!response.ok) throw new Error(`HTTP ${response.status}`); // treat 404/500 as errors
  return response.json();                                    // parse JSON body into an object
}

async function init() {
  showSkeletons();                                           // placeholder cards while data loads
  try {
    // Promise.all runs both requests in parallel
    const [hallData, bookingData] = await Promise.all([
      loadJSON("data/halls.json"),
      loadJSON("data/bookings.json")
    ]);
    state.halls = hallData.halls;
    state.bookings = [...bookingData.bookings, ...readSaved()];   // spread: merge sample + user bookings
    el.hallsStatus.textContent = "";
  } catch (err) {
    console.warn("Fetch failed, using fallback data:", err);
    state.halls = FALLBACK_HALLS;
    state.bookings = readSaved();
    el.hallsStatus.textContent = "Could not load halls.json (open with Live Server). Showing sample halls.";
    el.hallsStatus.className = "status bad";
  }
  fillTypeFilter();
  fillHallSelect();
  renderHalls();
  renderBookings();
  updateStats();
  setMinDate();
}

/* ---------- 4. localStorage helpers ---------- */
function readSaved() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }                                       // corrupted data -> empty list
}
function saveBookings() {
  // only bookings created in the browser (id starts with "BK-U") are stored
  const mine = state.bookings.filter((b) => b.id.startsWith("BK-U"));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(mine));
}

/* ---------- 5. Rendering: halls ---------- */
function fillTypeFilter() {
  const types = [...new Set(state.halls.map((h) => h.type))];   // unique hall types
  types.forEach((t) => el.typeFilter.append(new Option(t, t)));
}
function fillHallSelect() {
  state.halls.forEach((h) => el.hallSelect.append(new Option(`${h.name} (${h.capacity} seats)`, h.id)));
}
function renderHalls() {
  const q = el.searchBox.value.trim().toLowerCase();
  const type = el.typeFilter.value;
  const minCap = Number(el.capFilter.value) || 0;
  const maxCap = Math.max(...state.halls.map((h) => h.capacity), 1);

  const list = state.halls.filter((h) => {
    const text = `${h.name} ${h.facilities.join(" ")}`.toLowerCase();
    return text.includes(q) && (type === "all" || h.type === type) && h.capacity >= minCap;
  });

  // Sorting: a lookup object of compare functions chosen by the dropdown value
  const sorters = {
    name: (a, b) => a.name.localeCompare(b.name),
    capDesc: (a, b) => b.capacity - a.capacity,
    capAsc: (a, b) => a.capacity - b.capacity
  };
  list.sort(sorters[el.sortSelect.value] ?? sorters.name);

  el.hallGrid.innerHTML = list.map(({ id, name, type, block, floor, capacity, facilities }) => `
    <article class="card reveal">
      <span class="badge">${type}</span>
      <h3>${name}</h3>
      <p>${block}, ${floor}<br>Capacity: <strong>${capacity}</strong> seats</p>
      <div class="capacity-bar" aria-hidden="true"><span style="width:${Math.round((capacity / maxCap) * 100)}%"></span></div>
      <ul class="chips">${facilities.map((f) => `<li>${f}</li>`).join("")}</ul>
      <div class="card-actions">
        <button class="btn btn-outline" data-details="${id}">Details</button>
        <button class="btn btn-primary" data-hall="${id}">Book</button>
      </div>
    </article>`).join("");

  if (!list.length) el.hallGrid.innerHTML = "<p>No halls match your filters.</p>";
  observeReveals();                                           // animate the new cards in
}

function showSkeletons() {
  el.hallGrid.innerHTML = '<div class="skeleton"></div>'.repeat(3);
}

/* ---------- 6. Rendering: bookings table ---------- */
const hallName = (id) => state.halls.find((h) => h.id === id)?.name ?? id;   // optional chaining + nullish coalescing

function renderBookings() {
  const query = el.bookingSearch.value.trim().toLowerCase();
  const sorted = state.bookings
    .filter((b) => `${b.id} ${hallName(b.hallId)} ${b.name} ${b.department} ${b.date}`.toLowerCase().includes(query))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  el.bookingBody.innerHTML = sorted.map((b) => `
    <tr class="${b.id === state.lastAdded ? "new-row" : ""}">
      <td>${b.id}</td>
      <td>${hallName(b.hallId)}</td>
      <td>${b.date}</td>
      <td>${b.start} - ${b.end}</td>
      <td>${escapeHTML(b.name)}<br><small>${b.department}</small></td>
      <td><span class="pill">${b.status}</span></td>
      <td>${b.id.startsWith("BK-U") ? `<button class="btn btn-danger" data-cancel="${b.id}">Cancel</button>` : "-"}</td>
    </tr>`).join("");
  el.emptyMsg.textContent = query ? "No bookings match your search." : "No bookings yet.";
  el.emptyMsg.hidden = sorted.length > 0;
}

function updateStats() {
  animateCount(el.statHalls, state.halls.length);
  animateCount(el.statBookings, state.bookings.length);
  animateCount(el.statSeats, state.halls.reduce((sum, h) => sum + h.capacity, 0));   // add all capacities
}

// Prevents user text from being interpreted as HTML (basic XSS protection)
function escapeHTML(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

/* ---------- 7. Availability and validation ---------- */
function setMinDate() {
  el.date.min = new Date().toISOString().split("T")[0];   // today, so past dates cannot be chosen
}

// Two time ranges overlap when each starts before the other ends
const overlaps = (s1, e1, s2, e2) => s1 < e2 && s2 < e1;

function findConflict({ hallId, date, start, end }) {
  return state.bookings.find((b) => b.hallId === hallId && b.date === date && overlaps(start, end, b.start, b.end));
}

function showAvailability() {
  const { value: hallId } = el.hallSelect;    // destructuring
  const { value: date } = el.date;
  renderTimeline();                           // visual bar (see enhancements)
  if (!hallId || !date) { el.availability.textContent = ""; return; }
  const slots = state.bookings.filter((b) => b.hallId === hallId && b.date === date);
  el.availability.textContent = slots.length
    ? `Already booked on this date: ${slots.map((s) => `${s.start}-${s.end}`).join(", ")}`
    : "This hall is free for the whole day.";
}

function setError(field, message) {
  $(`${field}Error`).textContent = message;
  $(field).classList.toggle("invalid", Boolean(message));
  return !message;                              // true when valid
}

function validate(data) {
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const hall = state.halls.find((h) => h.id === data.hallId);
  const results = [
    setError("name", data.name.trim().length < 3 ? "Enter your full name (min 3 characters)." : ""),
    setError("email", emailPattern.test(data.email) ? "" : "Enter a valid email address."),
    setError("department", data.department ? "" : "Select a department."),
    setError("hallSelect", data.hallId ? "" : "Select a hall."),
    setError("date", !data.date ? "Select a date." : data.date < el.date.min ? "Date cannot be in the past." : ""),
    setError("start", !data.start ? "Select a start time." : data.start < OPEN_TIME || data.start >= CLOSE_TIME ? "Start must be between 08:00 and 18:00." : ""),
    setError("end", !data.end ? "Select an end time." : data.end > CLOSE_TIME ? "End time cannot be after 18:00." : data.end <= data.start ? "End must be after start." : ""),
    setError("attendees", !data.attendees ? "Enter the number of attendees." : hall && data.attendees > hall.capacity ? `Capacity of this hall is ${hall.capacity}.` : ""),
    setError("purpose", data.purpose.trim().length < 10 ? "Describe the event (min 10 characters)." : "")
  ];
  return results.every(Boolean);                // all fields valid?
}

/* ---------- 8. Event handling ---------- */
// Submit booking form
el.form.addEventListener("submit", (event) => {
  event.preventDefault();                       // stop the browser from reloading the page
  const data = Object.fromEntries(new FormData(el.form));   // form fields -> plain object
  data.attendees = Number(data.attendees);

  el.formMessage.textContent = "";
  if (!validate(data)) { el.formMessage.textContent = "Please correct the highlighted fields."; el.formMessage.className = "status bad"; showToast("Please fix the highlighted fields.", "error"); return; }

  const clash = findConflict(data);
  if (clash) {
    el.formMessage.textContent = `Slot unavailable: ${hallName(clash.hallId)} is booked ${clash.start}-${clash.end} on that date.`;
    el.formMessage.className = "status bad";
    showToast("That slot is already booked. Try another time.", "error");
    return;
  }

  const booking = { id: `BK-U${Date.now().toString().slice(-6)}`, ...data, status: "Confirmed" };
  state.bookings.push(booking);
  state.lastAdded = booking.id;                 // lets the table flash the new row
  saveBookings(); renderBookings(); updateStats();
  el.form.reset(); el.availability.textContent = "";
  el.formMessage.textContent = `Booking confirmed! Your booking ID is ${booking.id}.`;
  el.formMessage.className = "status ok";
  showToast(`Booking ${booking.id} confirmed for ${hallName(booking.hallId)}.`, "success");
  resetTimeline(); updateCounter();
  $("bookings").scrollIntoView({ behavior: "smooth" });
});

// Re-check availability whenever hall or date changes
[el.hallSelect, el.date].forEach((control) => control.addEventListener("change", showAvailability));

// Clear errors on reset
$("resetBtn").addEventListener("click", () => {
  document.querySelectorAll(".error").forEach((e) => (e.textContent = ""));
  document.querySelectorAll(".invalid").forEach((e) => e.classList.remove("invalid"));
  el.formMessage.textContent = ""; el.availability.textContent = "";
});

// Live filtering of halls
[el.searchBox, el.typeFilter, el.capFilter].forEach((c) => c.addEventListener("input", renderHalls));
$("filterForm").addEventListener("submit", (e) => e.preventDefault());

// Event delegation: one listener handles every "Book this hall" button
el.hallGrid.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-hall]");
  if (!btn) return;
  el.hallSelect.value = btn.dataset.hall;
  showAvailability();
  $("book").scrollIntoView({ behavior: "smooth" });
  $("name").focus({ preventScroll: true });
});

// Event delegation for cancel buttons in the table
el.bookingBody.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-cancel]");
  if (!btn || !confirm("Cancel this booking?")) return;
  state.bookings = state.bookings.filter((b) => b.id !== btn.dataset.cancel);
  saveBookings(); renderBookings(); updateStats(); showAvailability();
  showToast("Booking cancelled.", "info");
});

// Mobile navigation toggle
el.navToggle.addEventListener("click", () => {
  const open = el.mainNav.classList.toggle("open");
  el.navToggle.setAttribute("aria-expanded", String(open));
});
el.mainNav.addEventListener("click", (e) => { if (e.target.tagName === "A") el.mainNav.classList.remove("open"); });

/* =====================================================================
   10. ENHANCEMENTS
   ===================================================================== */

/* --- 10.1 Toast notifications: small pop-ups that remove themselves --- */
function showToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;                       // textContent is safe from HTML injection
  $("toastBox").append(toast);
  setTimeout(() => {
    toast.classList.add("leaving");                  // play the slide-out animation
    toast.addEventListener("animationend", () => toast.remove());
  }, 3500);
}

/* --- 10.2 Dark mode: saved choice, otherwise follow the operating system --- */
const THEME_KEY = "shb_theme";
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;    // CSS reacts to [data-theme="dark"]
  const dark = theme === "dark";
  $("themeToggle").textContent = dark ? "\u2600" : "\u263E";
  $("themeToggle").setAttribute("aria-pressed", String(dark));
  $("themeToggle").setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
}
const savedTheme = localStorage.getItem(THEME_KEY);
applyTheme(savedTheme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
$("themeToggle").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem(THEME_KEY, next);
  applyTheme(next);
});

/* --- 10.3 Animated number counter (requestAnimationFrame) --- */
function animateCount(node, target, duration = 900) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { node.textContent = target; return; }
  const from = Number(node.textContent) || 0;
  const t0 = performance.now();
  function frame(now) {
    const progress = Math.min((now - t0) / duration, 1);            // 0 -> 1
    const eased = 1 - Math.pow(1 - progress, 3);                    // ease-out curve
    node.textContent = Math.round(from + (target - from) * eased);
    if (progress < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/* --- 10.4 Typing effect in the hero heading --- */
(function typeWriter() {
  const words = ["lecture", "workshop", "symposium", "guest talk", "seminar"];
  const node = $("typed");
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let w = 0, i = 0, deleting = false;
  function tick() {
    const word = words[w];
    i += deleting ? -1 : 1;
    node.textContent = word.slice(0, i);
    let delay = deleting ? 50 : 100;
    if (!deleting && i === word.length) { deleting = true; delay = 1400; }      // pause when word is complete
    else if (deleting && i === 0) { deleting = false; w = (w + 1) % words.length; delay = 400; }
    setTimeout(tick, delay);
  }
  tick();
})();

/* --- 10.5 Scroll reveal with IntersectionObserver --- */
const revealObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add("visible"); revealObserver.unobserve(entry.target); }
    }), { threshold: 0.12 })
  : null;
function observeReveals() {
  document.querySelectorAll(".reveal:not(.visible)").forEach((node) => {
    if (revealObserver) revealObserver.observe(node); else node.classList.add("visible");   // old browsers: just show
  });
}
document.querySelectorAll(".section h2, .table-wrap, .timeline, #bookingForm").forEach((n) => n.classList.add("reveal"));

/* --- 10.6 Scroll spy: mark the nav link of the section on screen --- */
const navLinks = [...document.querySelectorAll(".main-nav a")];
if ("IntersectionObserver" in window) {
  const spy = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (!entry.isIntersecting) return;
    navLinks.forEach((a) => {
      if (a.getAttribute("href") === `#${entry.target.id}`) a.setAttribute("aria-current", "true");   // CSS styles [aria-current="true"]
      else a.removeAttribute("aria-current");
    });
  }), { rootMargin: "-45% 0px -50% 0px" });
  document.querySelectorAll("main section[id]").forEach((sec) => spy.observe(sec));
}

/* --- 10.7 Back-to-top button --- */
window.addEventListener("scroll", () => { $("toTop").hidden = window.scrollY < 500; }, { passive: true });
$("toTop").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

/* --- 10.8 Availability timeline (08:00 - 18:00) --- */
const DAY_START = 8 * 60, DAY_LENGTH = 10 * 60;                       // minutes
const toMinutes = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const pct = (minutes) => ((minutes - DAY_START) / DAY_LENGTH) * 100;

el.tlScale.innerHTML = Array.from({ length: 11 }, (_, i) => `<span>${8 + i}</span>`).join("");   // hour labels

function segment(startStr, endStr, cls, title) {
  const left = Math.max(pct(toMinutes(startStr)), 0);
  const width = Math.min(pct(toMinutes(endStr)), 100) - left;
  return `<div class="tl-seg ${cls}" style="left:${left}%;width:${width}%" title="${title}"></div>`;
}
function renderTimeline() {
  const hallId = el.hallSelect.value, date = el.date.value;
  if (!hallId || !date) { el.timeline.hidden = true; return; }
  el.timeline.hidden = false;
  const booked = state.bookings.filter((b) => b.hallId === hallId && b.date === date);
  let html = booked.map((b) => segment(b.start, b.end, "booked", `Booked ${b.start}-${b.end}`)).join("");
  // live preview of the slot the user is typing
  if (el.start.value && el.end.value && el.end.value > el.start.value) {
    const clash = Boolean(findConflict({ hallId, date, start: el.start.value, end: el.end.value }));
    html += segment(el.start.value, el.end.value, clash ? "clash" : "preview", clash ? "Clashes with a booking" : "Your slot");
  }
  el.tlBar.innerHTML = html;
}
function resetTimeline() { el.timeline.hidden = true; el.tlBar.innerHTML = ""; }
[el.start, el.end].forEach((c) => c.addEventListener("input", renderTimeline));

// Convenience: when a start time is chosen and end is empty, suggest one hour later
el.start.addEventListener("change", () => {
  if (!el.start.value || el.end.value) return;
  const [h, m] = el.start.value.split(":").map(Number);
  const endH = Math.min(h + 1, 18);
  el.end.value = `${String(endH).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  renderTimeline();
});

/* --- 10.9 Character counter for the purpose box --- */
function updateCounter() {
  const used = el.purpose.value.length, max = el.purpose.maxLength;
  el.purposeCount.textContent = `${used} / ${max}`;
  el.purposeCount.classList.toggle("warn", used > max - 20);
}
el.purpose.addEventListener("input", updateCounter);
el.form.addEventListener("reset", () => setTimeout(() => { updateCounter(); resetTimeline(); }, 0));   // after the browser clears the fields

/* --- 10.10 Hall details modal using the native <dialog> element --- */
function openDetails(hallId) {
  const h = state.halls.find((x) => x.id === hallId);
  if (!h) return;
  const upcoming = state.bookings.filter((b) => b.hallId === hallId).sort((a, b) => a.date.localeCompare(b.date));
  el.modalTitle.textContent = h.name;
  el.modalBody.innerHTML = `
    <div class="modal-grid">
      <div><span>Type</span>${h.type}</div>
      <div><span>Capacity</span>${h.capacity} seats</div>
      <div><span>Block</span>${h.block}</div>
      <div><span>Floor</span>${h.floor}</div>
    </div>
    <h3>Facilities</h3>
    <ul class="chips">${h.facilities.map((f) => `<li>${f}</li>`).join("")}</ul>
    <h3>Bookings for this hall</h3>
    ${upcoming.length
      ? `<ul class="modal-list">${upcoming.map((b) => `<li>${b.date}, ${b.start}-${b.end}: ${escapeHTML(b.purpose)}</li>`).join("")}</ul>`
      : "<p>No bookings yet. This hall is completely free.</p>"}
    <button class="btn btn-primary" data-hall="${h.id}" id="modalBook">Book this hall</button>`;
  el.modal.showModal();                              // opens as a real modal: focus is trapped, Esc closes
}
el.hallGrid.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-details]");
  if (btn) openDetails(btn.dataset.details);
});
$("modalClose").addEventListener("click", () => el.modal.close());
el.modal.addEventListener("click", (e) => { if (e.target === el.modal) el.modal.close(); });   // click on the backdrop
el.modalBody.addEventListener("click", (e) => {
  const btn = e.target.closest("#modalBook");
  if (!btn) return;
  el.modal.close();
  el.hallSelect.value = btn.dataset.hall;
  showAvailability();
  $("book").scrollIntoView({ behavior: "smooth" });
});

/* --- 10.11 Sort, booking search and CSV export --- */
el.sortSelect.addEventListener("change", renderHalls);
el.bookingSearch.addEventListener("input", renderBookings);

$("exportBtn").addEventListener("click", () => {
  if (!state.bookings.length) { showToast("There are no bookings to export.", "info"); return; }
  const quote = (v) => `"${String(v).replaceAll('"', '""')}"`;          // CSV rule: double the quotes
  const header = ["ID", "Hall", "Date", "Start", "End", "Name", "Email", "Department", "Attendees", "Purpose", "Status"];
  const rows = state.bookings.map((b) => [b.id, hallName(b.hallId), b.date, b.start, b.end, b.name, b.email, b.department, b.attendees, b.purpose, b.status]);
  const csv = [header, ...rows].map((r) => r.map(quote).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));   // file created in memory
  const link = Object.assign(document.createElement("a"), { href: url, download: "seminar-hall-bookings.csv" });
  link.click();
  URL.revokeObjectURL(url);                                            // free the memory
  showToast("Bookings exported as CSV.", "success");
});

/* ---------- 9. Start the app ---------- */
init();
