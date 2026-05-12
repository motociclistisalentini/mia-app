const STORAGE_KEY = "schede-nautiche-archive-v1";

const form = document.querySelector("#cardForm");
const archiveList = document.querySelector("#archiveList");
const archiveSearch = document.querySelector("#archiveSearch");
const cardTitle = document.querySelector("#cardTitle");
const statusText = document.querySelector("#statusText");
const scanStatus = document.querySelector("#scanStatus");
const sourcePreview = document.querySelector("#sourcePreview");

let archive = loadArchive();
let currentId = null;
let currentImage = "";
let currentRotation = 0;

function makeId() {
  return `scheda-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadArchive() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function persistArchive() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(archive));
  renderArchive();
}

function readForm() {
  return Object.fromEntries(new FormData(form).entries());
}

function writeForm(data = {}) {
  for (const element of form.elements) {
    if (element.name) {
      element.value = data[element.name] || "";
    }
  }
  updateHeader();
}

function newCard() {
  currentId = makeId();
  currentImage = "";
  currentRotation = 0;
  writeForm({
    mardografico: "TARANTO",
    numeroCarta: "",
    idrografia: "",
    titolo: "",
    sostituzioni: "",
    correzioni: "",
    note: "Nella colonna sostituzioni specificare sempre se si tratta di nuova edizione con grandi correzioni, oppure di nuova edizione originale."
  });
  sourcePreview.style.display = "none";
  sourcePreview.removeAttribute("src");
  applyImageRotation();
  statusText.textContent = "Scheda nuova non ancora salvata";
}

function saveCard() {
  const data = readForm();
  const now = new Date().toISOString();
  const existing = archive.find((item) => item.id === currentId);
  const card = {
    id: currentId || makeId(),
    data,
    image: currentImage,
    rotation: currentRotation,
    updatedAt: now
  };

  currentId = card.id;

  if (existing) {
    Object.assign(existing, card);
  } else {
    archive.unshift(card);
  }

  persistArchive();
  statusText.textContent = `Salvata il ${formatDate(now)}`;
}

function openCard(id) {
  const card = archive.find((item) => item.id === id);
  if (!card) return;
  currentId = card.id;
  currentImage = card.image || "";
  currentRotation = card.rotation || 0;
  writeForm(card.data);
  if (currentImage) {
    sourcePreview.src = currentImage;
    sourcePreview.style.display = "block";
    applyImageRotation();
  } else {
    sourcePreview.style.display = "none";
    sourcePreview.removeAttribute("src");
  }
  statusText.textContent = `Ultimo salvataggio: ${formatDate(card.updatedAt)}`;
}

function applyImageRotation() {
  sourcePreview.style.transform = `rotate(${currentRotation}deg)`;
}

function rotateImage(amount) {
  if (!currentImage) {
    alert("Prima carica una scheda.");
    return;
  }
  currentRotation = (currentRotation + amount + 360) % 360;
  applyImageRotation();
}

function deleteCard() {
  if (!currentId) return;
  const code = prompt("Se sei sicuro di voler eliminare inserisci il codice di accesso.");
  if (code === null) return;
  if (code !== "1234") {
    alert("Codice non corretto. La scheda non e' stata eliminata.");
    return;
  }

  const confirmed = confirm("Codice corretto. Vuoi procedere con l'eliminazione della scheda?");
  if (!confirmed) return;
  archive = archive.filter((item) => item.id !== currentId);
  persistArchive();
  newCard();
}

function renderArchive() {
  archiveList.innerHTML = "";
  const query = archiveSearch.value.trim().toLowerCase();
  const visibleArchive = archive.filter((item) => {
    const number = item.data.numeroCarta || "";
    return number.toLowerCase().includes(query);
  });

  if (!archive.length) {
    archiveList.innerHTML = "<p>Nessuna scheda salvata.</p>";
    return;
  }

  if (!visibleArchive.length) {
    archiveList.innerHTML = "<p>Nessuna scheda trovata con questo numero carta.</p>";
    return;
  }

  for (const item of visibleArchive) {
    const button = document.createElement("button");
    button.className = "archive-item";
    button.type = "button";
    button.innerHTML = `
      <strong>${escapeHtml(item.data.mardografico || "Scheda senza nome")}</strong>
      <span>${escapeHtml(item.data.numeroCarta || "Numero carta non indicato")}</span>
      <span>${formatDate(item.updatedAt)}</span>
    `;
    button.addEventListener("click", () => openCard(item.id));
    archiveList.append(button);
  }
}

function updateHeader() {
  const data = readForm();
  cardTitle.textContent = data.mardografico || "Mardografico";
}

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("it-IT", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(new Date(value));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function scanLoadedCard() {
  if (!currentImage) {
    alert("Prima carica una scheda da scansionare.");
    return;
  }

  if (!window.Tesseract) {
    alert("Il motore di scansione non e' disponibile. Controlla la connessione internet e riprova.");
    return;
  }

  scanStatus.textContent = "Scansione in corso...";
  statusText.textContent = "Sto leggendo la scheda caricata";

  try {
    const imageForScan = await getRotatedImageForScan();
    const result = await Tesseract.recognize(imageForScan, "ita+eng", {
      logger(message) {
        if (message.status === "recognizing text") {
          const percent = Math.round((message.progress || 0) * 100);
          scanStatus.textContent = `Scansione in corso... ${percent}%`;
        }
      }
    });

    const text = cleanOcrText(result.data.text);
    if (!text) {
      scanStatus.textContent = "Non ho trovato testo leggibile. Prova a ruotare o caricare una foto piu' nitida.";
      return;
    }

    applyScannedText(text);
    scanStatus.textContent = "Scansione completata. Controlla e correggi i campi compilati.";
    statusText.textContent = "Testo scansionato da verificare";
  } catch (error) {
    scanStatus.textContent = "Scansione non riuscita. Prova con una foto piu' dritta e luminosa.";
  }
}

function cleanOcrText(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

function applyScannedText(text) {
  const data = readForm();
  const lines = text.split("\n");
  const titleLine = lines.find((line) => /porto|stazione|ed\.|taranto/i.test(line));
  const numberLine = lines.find((line) => /\d{2,4}.*1[:.]\s*\d+/i.test(line));
  const hydroLine = lines.find((line) => /^i[e1]$/i.test(line) || /idrografia/i.test(line));

  if (titleLine && !data.titolo.trim()) {
    form.elements.titolo.value = titleLine;
  }

  if (numberLine && !data.numeroCarta.trim()) {
    form.elements.numeroCarta.value = numberLine;
  }

  if (hydroLine && !data.idrografia.trim()) {
    form.elements.idrografia.value = hydroLine.replace(/idrografia/i, "").trim() || hydroLine;
  }

  const target = form.elements.correzioni;
  target.value = target.value.trim() ? `${target.value.trim()}\n${text}` : text;
  updateHeader();
}

function getRotatedImageForScan() {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const quarterTurn = currentRotation % 180 !== 0;
      const canvas = document.createElement("canvas");
      canvas.width = quarterTurn ? image.height : image.width;
      canvas.height = quarterTurn ? image.width : image.height;
      const context = canvas.getContext("2d");
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate((currentRotation * Math.PI) / 180);
      context.drawImage(image, -image.width / 2, -image.height / 2);
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = reject;
    image.src = currentImage;
  });
}

document.querySelector("#newCardBtn").addEventListener("click", newCard);
document.querySelector("#saveBtn").addEventListener("click", saveCard);
document.querySelector("#printBtn").addEventListener("click", () => window.print());
document.querySelector("#deleteBtn").addEventListener("click", deleteCard);
document.querySelector("#scanBtn").addEventListener("click", scanLoadedCard);
document.querySelector("#rotateLeftBtn").addEventListener("click", () => rotateImage(-90));
document.querySelector("#rotateRightBtn").addEventListener("click", () => rotateImage(90));

form.addEventListener("input", updateHeader);
archiveSearch.addEventListener("input", renderArchive);

document.querySelector("#imageInput").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    currentImage = reader.result;
    currentRotation = 0;
    sourcePreview.src = currentImage;
    sourcePreview.style.display = "block";
    applyImageRotation();
    statusText.textContent = "Scheda caricata: trascrivi i dati nei campi e salva";
    scanStatus.textContent = "";
  });
  reader.readAsDataURL(file);
});

document.querySelector("#exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(archive, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `archivio-schede-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(url);
});

document.querySelector("#importInput").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const imported = JSON.parse(reader.result);
      if (!Array.isArray(imported)) throw new Error("Formato non valido");
      archive = imported;
      persistArchive();
      statusText.textContent = "Archivio importato";
    } catch {
      alert("Il file scelto non sembra un archivio valido.");
    }
  });
  reader.readAsText(file);
});

renderArchive();
newCard();
