"use strict";

const $ = (id) => document.getElementById(id);
const tokenKey = "otel_access_token";
const state = { token: sessionStorage.getItem(tokenKey), user: null, view: null, revision: 0 };
const roleNames = { Misafir: "Misafir", Resepsiyon: "Resepsiyon", Yonetici: "Yönetici" };
const paymentMethods = [
  ["Nakit", "Nakit"], ["KrediKarti", "Kredi kartı"],
  ["HavaleEFT", "Havale / EFT"], ["Doviz", "Döviz"],
];
const roomStatuses = [
  ["Bos", "Boş"], ["Dolu", "Dolu"], ["Temizlikte", "Temizlikte"],
  ["Tadilatta", "Tadilatta"], ["Arizali", "Arızalı"],
];
const cash = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" });
const number = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== null && content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function button(label, handler, style = "outline") {
  const control = element("button", label, style);
  control.type = "button";
  if (handler) control.addEventListener("click", () => busy(control, handler));
  return control;
}

function notice(message, error = false, target = $("notice")) {
  target.hidden = !message;
  target.textContent = message ?? "";
  target.classList.toggle("error", error);
}

async function busy(control, work, errorTarget = $("notice")) {
  control.disabled = true;
  try {
    await work();
  } catch (error) {
    notice(error.message, true, errorTarget);
  } finally {
    control.disabled = false;
  }
}

async function api(path, method = "GET", body) {
  const usedToken = state.token;
  const headers = { Accept: "application/json" };
  if (usedToken) headers.Authorization = "Bearer " + usedToken;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch("/api" + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new Error("Sunucuya bağlanılamadı. Tekrar deneyin.");
  }
  const result = await response.json().catch(() => ({}));
  if (response.status === 401 && usedToken && usedToken === state.token) {
    signOut();
    throw new Error("Oturum sona erdi. Yeniden giriş yapın.");
  }
  if (!response.ok) throw new Error(result.error || "İşlem tamamlanamadı.");
  return result.data;
}

function selectAuth(register) {
  $("login-form").hidden = register;
  $("register-form").hidden = !register;
  $("login-tab").setAttribute("aria-pressed", String(!register));
  $("register-tab").setAttribute("aria-pressed", String(register));
}

function signOut() {
  sessionStorage.removeItem(tokenKey);
  state.token = null;
  state.user = null;
  state.view = null;
  state.revision += 1;
  if ($("editor").open) $("editor").close();
  $("account").hidden = true;
  $("workspace").hidden = true;
  $("navigation").replaceChildren();
  $("panel").replaceChildren();
  $("auth").hidden = false;
  selectAuth(false);
  notice("");
}

function displayUser(user) {
  state.user = user;
  const views = roleViews[user.rol];
  if (!views) throw new Error("Bu kullanıcı için bir yönetim paneli tanımlanmamış.");
  $("auth").hidden = true;
  $("account").hidden = false;
  $("workspace").hidden = false;
  $("session-label").textContent = user.kullanici_adi;
  $("page-title").textContent = roleNames[user.rol] + " paneli";
  $("navigation").replaceChildren(...views.map(([id, label]) => {
    const tab = button(label, () => navigate(id), "tab");
    tab.dataset.view = id;
    return tab;
  }));
  void navigate(views[0][0]);
}

async function authenticate(form, path) {
  notice("");
  const values = Object.fromEntries([...new FormData(form)].filter(([, value]) => value !== ""));
  const { access_token: token, kullanici: user } = await api(path, "POST", values);
  sessionStorage.setItem(tokenKey, token);
  state.token = token;
  form.reset();
  displayUser(user);
}

async function navigate(view, message = "") {
  const [, , render] = roleViews[state.user.rol].find(([id]) => id === view);
  state.view = view;
  const revision = ++state.revision;
  for (const control of $("navigation").children) {
    control.setAttribute("aria-pressed", String(control.dataset.view === view));
  }
  notice(message);
  $("panel").replaceChildren(element("p", "Yükleniyor…", "muted"));
  try {
    const sections = await render();
    if (state.revision === revision) $("panel").replaceChildren(...sections);
  } catch (error) {
    if (state.revision === revision) {
      $("panel").replaceChildren(element("p", "Veriler yüklenemedi.", "muted"));
      notice(error.message, true);
    }
  }
}

function section(title, action, level = "h2") {
  const card = element("section", null, "panel-card");
  const header = element("div", null, "panel-header");
  header.append(element(level, title));
  if (action) header.append(action);
  card.append(header);
  return card;
}

function table(rows, columns, actions, empty = "Kayıt bulunamadı.") {
  if (!rows.length) return element("p", empty, "muted");
  const wrapper = element("div", null, "table-wrap");
  const grid = element("table");
  const head = grid.createTHead().insertRow();
  columns.forEach(([label]) => {
    const cell = element("th", label);
    cell.scope = "col";
    head.append(cell);
  });
  if (actions) {
    const cell = element("th", "İşlem");
    cell.scope = "col";
    head.append(cell);
  }
  const body = grid.createTBody();
  rows.forEach((row) => {
    const tr = body.insertRow();
    columns.forEach(([, field]) => {
      const value = typeof field === "function" ? field(row) : row[field];
      const cell = tr.insertCell();
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value ?? "—";
    });
    if (actions) {
      const cell = tr.insertCell();
      cell.className = "actions";
      cell.append(...actions(row));
    }
  });
  wrapper.append(grid);
  return wrapper;
}

function money(value) {
  return value === undefined || value === null ? "—" : cash.format(Number(value));
}

function date(value, showTime = false) {
  if (!value) return "—";
  const text = String(value);
  const [year, month, day] = text.slice(0, 10).split("-");
  return day ? day + "." + month + "." + year + (showTime && text.length > 10 ? " " + text.slice(11, 16) : "") : text;
}

function dateInput(offset = 0) {
  const now = new Date();
  now.setDate(now.getDate() + offset);
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return now.getFullYear() + "-" + month + "-" + day;
}

function status(value) {
  const names = {
    ...Object.fromEntries(roomStatuses),
    Onaylandi: "Onaylandı", Beklemede: "Beklemede", Iptal: "İptal",
    GirisYapildi: "Giriş yapıldı", Tamamlandi: "Tamamlandı",
    DevamEdiyor: "Devam ediyor", Ayrildi: "Ayrıldı",
  };
  const tone = ["Bos", "Onaylandi", "Tamamlandi"].includes(value) ? "good"
    : ["Temizlikte", "Beklemede", "DevamEdiyor"].includes(value) ? "warn"
    : ["Iptal", "Arizali"].includes(value) ? "bad" : "";
  return element("span", names[value] ?? value ?? "—", "pill " + tone);
}

const field = (name, label, settings = {}) => ({ name, label, ...settings });
const integer = (name, label, min = 0, settings = {}) =>
  field(name, label, { type: "number", step: 1, min, required: true, ...settings });
const amount = (name, label, settings = {}) =>
  field(name, label, { type: "number", step: ".01", min: 0, required: true, ...settings });
const lookup = (name, label, options) => field(name, label, { options, required: true });
const requiredText = (name, label, maxLength) => field(name, label, { maxLength, required: true });
const requiredDate = (name, label) => field(name, label, { type: "date", required: true });
const dateFields = [requiredDate("giris_tarihi", "Giriş tarihi"), requiredDate("cikis_tarihi", "Çıkış tarihi")];

function buildFields(container, fields, values = {}) {
  container.className = fields.length ? "form-grid" : "";
  container.replaceChildren(...fields.map((spec) => {
    const label = element("label", spec.label);
    let input;
    if (spec.options) {
      input = element("select");
      const blank = new Option(spec.placeholder ?? "Seçin", "");
      input.append(blank, ...spec.options.map(([value, title]) => new Option(title, value)));
    } else {
      input = element(spec.type === "textarea" ? "textarea" : "input");
      if (input.tagName === "INPUT") input.type = spec.type ?? "text";
      if (spec.maxLength) input.maxLength = spec.maxLength;
      if (spec.min !== undefined) input.min = spec.min;
      if (spec.max !== undefined) input.max = spec.max;
      if (spec.step) input.step = spec.step;
      if (spec.pattern) input.pattern = spec.pattern;
    }
    input.name = spec.name;
    input.required = Boolean(spec.required);
    const value = values[spec.name] ?? spec.defaultValue;
    if (value !== undefined && value !== null) {
      input.value = spec.type === "date" ? String(value).slice(0, 10) : value;
    }
    label.append(input);
    return label;
  }));
}

function formValues(form, fields, includeBlanks = false) {
  const formData = new FormData(form);
  const entries = [];
  for (const spec of fields) {
    const value = formData.get(spec.name);
    if (value === "") {
      if (includeBlanks) entries.push([spec.name, null]);
    } else {
      entries.push([spec.name, spec.step === 1 || spec.toNumber ? Number(value) : value]);
    }
  }
  return Object.fromEntries(entries);
}

let activeEditor = null;

function editor({ title, fields = [], values, detail, submit = "Kaydet", work, after, includeBlanks }) {
  const dialog = $("editor");
  const form = $("editor-form");
  $("editor-title").textContent = title;
  $("editor-submit").textContent = submit;
  $("editor-submit").className = "primary";
  notice("", false, $("editor-error"));
  buildFields($("editor-fields"), fields, values);
  if (detail) $("editor-fields").before(element("p", detail, "editor-detail muted"));
  activeEditor = { fields, work, after, includeBlanks };
  dialog.showModal();
  if (fields.length) form.elements[fields[0].name].focus();
}

$("editor").addEventListener("close", () => {
  activeEditor = null;
  $("editor-form").querySelector(".editor-detail")?.remove();
});
$("editor").addEventListener("cancel", (event) => {
  if ($("editor-submit").disabled) event.preventDefault();
});
$("editor-cancel").addEventListener("click", () => $("editor").close());
$("editor-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const current = activeEditor;
  if (!current) return;
  $("editor-cancel").disabled = true;
  void busy($("editor-submit"), async () => {
    try {
      const response = await current.work(formValues(event.target, current.fields, current.includeBlanks));
      $("editor").close();
      await current.after?.(response);
    } finally {
      $("editor-cancel").disabled = false;
    }
  }, $("editor-error")).then(() => {
    if (!$("editor").open && $("editor-error").textContent) notice($("editor-error").textContent, true);
  });
});

function filterForm(fields, values, label, action) {
  const form = element("form", null, "filter-form");
  const inputs = element("div");
  buildFields(inputs, fields, values);
  form.append(...inputs.children);
  const submit = element("button", label, "primary");
  submit.type = "submit";
  form.append(submit);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void busy(submit, () => action(formValues(form, fields)));
  });
  return form;
}

const typeOptions = (types) => types.map((type) => [type.oda_tipi_id, type.tip_adi]);
const roomNumber = (row) => row.oda_numarasi ?? row.oda_id;
const guestName = (row) => [row.ad, row.soyad].filter(Boolean).join(" ") || row.misafir_id;
const bookingLabel = (row) => row.rezervasyon_kodu ?? row.rezervasyon_id;

async function guestSearch() {
  const types = await api("/oda-tipleri");
  const block = section("Boş oda ara");
  const results = element("div");
  if (!types.length) {
    block.append(element("p", "Henüz oda tipi eklenmemiş.", "muted"));
    return [block];
  }
  const fields = [...dateFields, { ...lookup("oda_tipi_id", "Oda tipi", typeOptions(types)), toNumber: true }];
  const form = filterForm(fields, {
    giris_tarihi: dateInput(), cikis_tarihi: dateInput(1), oda_tipi_id: types[0].oda_tipi_id,
  }, "Odaları göster", async (values) => {
    if (values.cikis_tarihi <= values.giris_tarihi) throw new Error("Çıkış tarihi girişten sonra olmalı.");
    const rooms = await api("/bos-odalar?" + new URLSearchParams(values));
    if (!results.isConnected) return;
    notice("");
    results.replaceChildren(table(rooms, [
      ["Oda", roomNumber], ["Tip", "tip_adi"], ["Kapasite", "kapasite"],
      ["Konaklama tutarı", (row) => money(row.toplam_tutar)],
    ], (row) => [button("Rezervasyon yap", () => editor({
      title: "Oda " + roomNumber(row),
      detail: date(values.giris_tarihi) + " – " + date(values.cikis_tarihi) + " · " + money(row.toplam_tutar),
      fields: [integer("yetiskin_sayisi", "Yetişkin", 1, { max: row.kapasite }), integer("cocuk_sayisi", "Çocuk", 0, { max: row.kapasite })],
      values: { yetiskin_sayisi: 1, cocuk_sayisi: 0 },
      submit: "Rezervasyonu kaydet",
      work: (counts) => {
        if (counts.yetiskin_sayisi + counts.cocuk_sayisi > row.kapasite) {
          throw new Error("Kişi sayısı oda kapasitesini aşıyor.");
        }
        return api("/rezervasyonlar", "POST", { ...values, ...counts, oda_id: row.oda_id });
      },
      after: () => navigate("rezervasyonlar", "Rezervasyon oluşturuldu."),
    }), "primary")], "Bu aralıkta uygun oda bulunamadı."));
  });
  block.append(form, results);
  return [block];
}

async function guestBookings() {
  const rows = await api("/rezervasyonlar");
  const block = section("Rezervasyonlarım");
  block.append(table(rows, [
    ["Rezervasyon", bookingLabel], ["Oda", roomNumber], ["Giriş", (row) => date(row.giris_tarihi)],
    ["Çıkış", (row) => date(row.cikis_tarihi)], ["Durum", (row) => status(row.durum)],
    ["Tutar", (row) => money(row.toplam_tutar)],
  ], (row) => ["Onaylandi", "Beklemede"].includes(row.durum) ? [button("İptal et", () => editor({
    title: "Rezervasyonu iptal et",
    detail: "Rezervasyon " + bookingLabel(row) + " iptal edilecek.",
    submit: "Rezervasyonu iptal et",
    work: () => api("/rezervasyonlar/" + row.rezervasyon_id, "PUT", { durum: "Iptal" }),
    after: () => navigate("rezervasyonlar", "Rezervasyon iptal edildi."),
  }), "danger")] : []));
  return [block];
}

async function guestStays() {
  const rows = await api("/konaklamalar");
  const block = section("Konaklamalarım");
  block.append(table(rows, [
    ["Oda", roomNumber], ["Giriş", (row) => date(row.fiili_giris_zamani, true)],
    ["Çıkış", (row) => date(row.fiili_cikis_zamani, true)], ["Durum", (row) => status(row.durum)],
  ]));
  return [block];
}

async function movements() {
  const rows = await api("/bugunku-hareketler");
  const block = section("Bugünkü giriş ve çıkışlar");
  block.append(table(rows, [
    ["İşlem", (row) => row.hareket === "Giris" ? "Giriş" : row.hareket === "Cikis" ? "Çıkış" : row.hareket],
    ["Misafir", guestName], ["Rezervasyon", bookingLabel], ["Oda", roomNumber],
    ["Tarih", (row) => date(row.planlanan_tarih)],
  ], (row) => row.hareket === "Giris" && !row.konaklama_id ? [button("Giriş yap", () => editor({
    title: "Misafir girişini kaydet",
    detail: guestName(row) + (roomNumber(row) ? " · Oda " + roomNumber(row) : ""),
    submit: "Girişi kaydet",
    work: () => api("/check-in", "POST", { rezervasyon_id: row.rezervasyon_id }),
    after: () => navigate("hareketler", "Misafir girişi kaydedildi."),
  }), "primary")] : row.konaklama_id ? [button("Çıkış yap", () => checkout(row), "primary")] : []));
  return [block];
}

async function checkout(stay) {
  const path = "/konaklamalar/" + stay.konaklama_id;
  const totals = await api(path + "/tutar");
  editor({
    title: "Misafir çıkışını kaydet",
    detail: "Oda " + roomNumber(stay) + " · " + totals.gece_sayisi + " gece · Toplam " + money(totals.toplam_tutar),
    fields: [lookup("odeme_yontemi", "Ödeme yöntemi", paymentMethods), field("dekont_veya_pos_kodu", "Dekont veya POS kodu", { maxLength: 100 })],
    values: { odeme_yontemi: "Nakit" },
    submit: "Çıkışı kaydet",
    work: (values) => api(path + "/check-out", "POST", values),
    after: () => navigate("aktif", "Misafir çıkışı kaydedildi."),
  });
}

async function addService(stay) {
  const services = await api("/ek-hizmetler");
  if (!services.length) throw new Error("Hizmet kataloğu boş.");
  const options = services.map((item) => [item.hizmet_id, item.hizmet_adi + " · " + money(item.birim_fiyat)]);
  editor({
    title: "Hizmet ekle",
    detail: "Oda " + roomNumber(stay),
    fields: [{ ...lookup("hizmet_id", "Hizmet", options), toNumber: true }, integer("adet", "Adet", 1)],
    values: { hizmet_id: services[0].hizmet_id, adet: 1 },
    work: (values) => api("/konaklama-hizmetleri", "POST", { ...values, konaklama_id: stay.konaklama_id }),
    after: () => navigate("aktif", "Hizmet eklendi."),
  });
}

function payment(stay) {
  editor({
    title: "Ödeme al",
    detail: "Oda " + roomNumber(stay),
    fields: [amount("tutar", "Tutar (₺)", { min: ".01" }), lookup("odeme_yontemi", "Ödeme yöntemi", paymentMethods),
      field("dekont_veya_pos_kodu", "Dekont veya POS kodu", { maxLength: 100 })],
    values: { odeme_yontemi: "Nakit" },
    submit: "Ödemeyi kaydet",
    work: (values) => api("/odemeler", "POST", { ...values, konaklama_id: stay.konaklama_id }),
    after: () => navigate("aktif", "Ödeme kaydedildi."),
  });
}

async function activeStays() {
  const rows = (await api("/konaklamalar")).filter((row) => !row.fiili_cikis_zamani && row.durum === "DevamEdiyor");
  const block = section("Aktif konaklamalar");
  block.append(table(rows, [
    ["Konaklama", "konaklama_id"], ["Misafir", guestName], ["Oda", roomNumber],
    ["Giriş", (row) => date(row.fiili_giris_zamani, true)],
  ], (row) => [
    button("Hizmet ekle", () => addService(row)),
    button("Ödeme al", () => payment(row)),
    button("Çıkış yap", () => checkout(row), "primary"),
  ], "Aktif konaklama bulunamadı."));
  return [block];
}

async function roomStates() {
  const rows = await api("/oda-durumlari");
  const block = section("Güncel oda durumu");
  block.append(table(rows, [
    ["Oda", roomNumber], ["Oda tipi", "tip_adi"], ["Kat", "kat"],
    ["Durum", (row) => status(row.durum)], ["Son temizlik", (row) => date(row.son_temizlik_zamani, true)],
  ]));
  return [block];
}

const adminResources = {
  "oda-tipleri": {
    title: "Oda tipleri", single: "Oda tipi", id: "oda_tipi_id",
    columns: [["Tip", "tip_adi"], ["Kapasite", "kapasite"], ["Yatak", "yatak_sayisi"], ["Gecelik fiyat", (row) => money(row.varsayilan_fiyat)]],
    fields: [
      requiredText("tip_adi", "Tip adı", 50), integer("kapasite", "Kapasite", 1),
      integer("yatak_sayisi", "Yatak sayısı", 1), amount("varsayilan_fiyat", "Gecelik fiyat (₺)"),
      integer("metrekare", "Metrekare", 1, { required: false }), field("aciklama", "Açıklama", { type: "textarea" }),
    ],
  },
  odalar: {
    title: "Odalar", single: "Oda", id: "oda_id", types: true,
    columns: [["Oda", roomNumber], ["Oda tipi", "oda_tipi_id"], ["Kat", "kat"], ["Durum", (row) => status(row.durum)]],
    fields: [
      requiredText("oda_numarasi", "Oda numarası", 10), integer("kat", "Kat", -10),
      { ...lookup("durum", "Durum", roomStatuses), defaultValue: "Bos" }, field("manzara", "Manzara", { maxLength: 50 }),
      field("sigara_icilebilir_mi", "Sigara içilebilir", { options: [[0, "Hayır"], [1, "Evet"]], toNumber: true, defaultValue: 0 }),
    ],
  },
  "sezon-fiyatlari": {
    title: "Sezon fiyatları", single: "Sezon fiyatı", id: "sezon_fiyati_id", types: true,
    columns: [["Sezon", "sezon_adi"], ["Oda tipi", "oda_tipi_id"], ["Başlangıç", (row) => date(row.baslangic_tarihi)],
      ["Bitiş", (row) => date(row.bitis_tarihi)], ["Gecelik", (row) => money(row.gecelik_fiyat)]],
    fields: [
      requiredText("sezon_adi", "Sezon adı", 50), requiredDate("baslangic_tarihi", "Başlangıç"),
      requiredDate("bitis_tarihi", "Bitiş"), amount("gecelik_fiyat", "Gecelik fiyat (₺)"),
      { ...requiredText("para_birimi", "Para birimi", 10), defaultValue: "TRY" },
    ],
  },
  "ek-hizmetler": {
    title: "Ek hizmetler", single: "Ek hizmet", id: "hizmet_id",
    columns: [["Hizmet", "hizmet_adi"], ["Kategori", "kategori"], ["Birim fiyat", (row) => money(row.birim_fiyat)], ["KDV", (row) => row.kdv_orani + "%"]],
    fields: [
      requiredText("hizmet_adi", "Hizmet adı", 100), field("kategori", "Kategori", { maxLength: 50 }),
      amount("birim_fiyat", "Birim fiyat (₺)"), integer("kdv_orani", "KDV (%)", 0, { max: 100, defaultValue: 20 }),
      field("aciklama", "Açıklama", { type: "textarea", maxLength: 255 }),
    ],
  },
  personel: {
    title: "Personel", single: "Personel kaydı", id: "personel_id",
    columns: [["Ad soyad", guestName], ["Departman", "departman"], ["Görev", "gorev_tanimi"], ["İşe giriş", (row) => date(row.ise_baslama_tarihi)]],
    fields: [
      requiredText("ad", "Ad", 50), requiredText("soyad", "Soyad", 50),
      { ...requiredText("tc_kimlik_no", "T.C. kimlik numarası", 11), pattern: "[0-9]{11}" },
      requiredText("departman", "Departman", 50), field("gorev_tanimi", "Görev", { maxLength: 100 }),
      amount("maas", "Maaş (₺)"), field("telefon", "Telefon", { type: "tel", maxLength: 20 }),
      field("email", "E-posta", { type: "email", maxLength: 100 }),
      requiredDate("ise_baslama_tarihi", "İşe giriş tarihi"), field("isten_ayrilma_tarihi", "İşten ayrılma tarihi", { type: "date" }),
      field("aktif_mi", "Aktif", { options: [[1, "Evet"], [0, "Hayır"]], toNumber: true, defaultValue: 1 }),
    ],
  },
};

async function adminTable(key) {
  const resource = adminResources[key];
  const path = "/" + key;
  const [rows, types] = await Promise.all([api(path), resource.types ? api("/oda-tipleri") : []]);
  const options = typeOptions(types);
  const fields = resource.types
    ? [{ ...lookup("oda_tipi_id", "Oda tipi", options), toNumber: true }, ...resource.fields]
    : resource.fields;
  const typeNames = new Map(options.map(([id, label]) => [String(id), label]));
  const columns = resource.columns.map(([heading, access]) =>
    [heading, access === "oda_tipi_id" ? (row) => typeNames.get(String(row.oda_tipi_id)) ?? row.oda_tipi_id : access],
  );
  function edit(row) {
    const values = row ? { ...row } : undefined;
    if (values) for (const spec of fields) {
      if (spec.toNumber && typeof values[spec.name] === "boolean") values[spec.name] = Number(values[spec.name]);
    }
    editor({
      title: row ? resource.single + " düzenle" : resource.single + " ekle",
      fields,
      values,
      includeBlanks: Boolean(row),
      work: (body) => row ? api(path + "/" + row[resource.id], "PUT", body) : api(path, "POST", body),
      after: () => navigate(key, "Kayıt kaydedildi."),
    });
  }
  function remove(row) {
    editor({
      title: resource.single + " sil",
      detail: "Seçilen kayıt kalıcı olarak silinecek.",
      submit: "Sil",
      work: () => api(path + "/" + row[resource.id], "DELETE"),
      after: () => navigate(key, "Kayıt silindi."),
    });
    $("editor-submit").className = "danger";
  }
  const block = section(resource.title, button("Yeni kayıt", () => edit(null), "primary"));
  block.append(table(rows, columns, (row) => [
    button("Düzenle", () => edit(row)),
    button("Sil", () => remove(row), "danger"),
  ]));
  return [block];
}

async function monthlyReport() {
  const block = section("Aylık doluluk ve gelir");
  const output = element("div");
  async function load(month) {
    const [yil, ay] = month.split("-");
    const report = await api("/aylik-rapor?" + new URLSearchParams({ yil, ay }));
    if (!output.isConnected && output.parentElement) return;
    const metrics = [
      ["Doluluk", "% " + number.format(report.doluluk_yuzdesi)],
      ["Gelir", money(report.gelir)],
      ["Oda sayısı", number.format(report.oda_sayisi)],
      ["Dolu gece", number.format(report.dolu_gece)],
      ["Kapasite / gece", number.format(report.kapasite_gece)],
    ];
    const grid = element("dl", null, "report-grid");
    for (const [label, value] of metrics) {
      const item = element("div");
      item.append(element("dt", label), element("dd", value));
      grid.append(item);
    }
    output.replaceChildren(grid);
  }
  const month = dateInput().slice(0, 7);
  const form = filterForm([field("ay", "Rapor ayı", { type: "month", required: true })],
    { ay: month }, "Raporu göster", (values) => load(values.ay));
  await load(month);
  block.append(form, output);
  return [block];
}

const roleViews = {
  Misafir: [
    ["ara", "Boş oda ara", guestSearch],
    ["rezervasyonlar", "Rezervasyonlarım", guestBookings],
    ["gecmis", "Konaklamalarım", guestStays],
  ],
  Resepsiyon: [
    ["hareketler", "Bugünkü hareketler", movements],
    ["aktif", "Aktif konaklamalar", activeStays],
    ["durum", "Oda durumu", roomStates],
  ],
  Yonetici: [
    ["rapor", "Aylık rapor", monthlyReport],
    ["durum", "Oda durumu", roomStates],
    ...Object.entries(adminResources).map(([key, spec]) => [key, spec.title, () => adminTable(key)]),
  ],
};

$("login-tab").addEventListener("click", () => { notice(""); selectAuth(false); });
$("register-tab").addEventListener("click", () => { notice(""); selectAuth(true); });
$("logout").addEventListener("click", signOut);
for (const [id, path] of [["login-form", "/giris"], ["register-form", "/kayit"]]) {
  $(id).addEventListener("submit", (event) => {
    event.preventDefault();
    void busy(event.submitter, () => authenticate(event.target, path));
  });
}

async function start() {
  if (!state.token) {
    $("auth").hidden = false;
    return;
  }
  try {
    displayUser(await api("/ben"));
  } catch (error) {
    signOut();
    notice(error.message, true);
  }
}

void start();
