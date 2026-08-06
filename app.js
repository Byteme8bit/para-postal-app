(function () {
  "use strict";

  const MAX_RESULTS = 200;

  const searchInput = document.getElementById("searchInput");
  const clearBtn = document.getElementById("clearBtn");
  const statusMsg = document.getElementById("statusMsg");
  const resultsBody = document.getElementById("resultsBody");
  const fallbackPanel = document.getElementById("fallbackPanel");
  const csvFileInput = document.getElementById("csvFileInput");

  /** @type {Array<{zip:string,street:string,houseRange:string,searchText:string}>} */
  let routes = [];

  function setStatus(text, isError) {
    statusMsg.textContent = text;
    statusMsg.classList.toggle("error", Boolean(isError));
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parseCsvLine(line) {
    const cells = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  }

  function normalizeHeader(header) {
    return header.toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  function parseCsv(text) {
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim() !== "");
    if (lines.length < 2) {
      throw new Error("CSV has no data rows.");
    }

    const headers = parseCsvLine(lines[0]).map(normalizeHeader);
    const zipIdx = headers.findIndex((h) => h === "zipcode" || h === "zip");
    const streetIdx = headers.findIndex((h) => h === "streetname" || h === "street");
    const rangeIdx = headers.findIndex(
      (h) =>
        h === "housenumberrange" ||
        h === "housenumbers" ||
        h === "houserange" ||
        h === "range"
    );

    if (zipIdx < 0 || streetIdx < 0 || rangeIdx < 0) {
      throw new Error(
        "CSV must include columns: Zip Code, Street Name, House Numbers."
      );
    }

    const parsed = [];
    for (let i = 1; i < lines.length; i += 1) {
      const cells = parseCsvLine(lines[i]);
      const zip = (cells[zipIdx] || "").trim();
      const street = (cells[streetIdx] || "").trim();
      const houseRange = (cells[rangeIdx] || "").trim();
      if (!street && !zip) continue;

      const searchText = [zip, street, houseRange].join(" ").toLowerCase();
      parsed.push({ zip, street, houseRange, searchText });
    }

    if (!parsed.length) {
      throw new Error("No valid route rows found in CSV.");
    }
    return parsed;
  }

  function queryMatches(route, query) {
    if (!query) return true;

    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    return tokens.every((token) => {
      if (route.searchText.includes(token)) return true;

      if (/^\d+$/.test(token)) {
        const nums = route.houseRange.match(/\d+/g) || [];
        if (nums.some((n) => n.startsWith(token))) return true;
        if (nums.length >= 2) {
          const start = Number(nums[0]);
          const end = Number(nums[1]);
          const q = Number(token);
          if (!Number.isNaN(start) && !Number.isNaN(end) && q >= start && q <= end) {
            if (token.length >= 3) return true;
          }
        }
      }
      return false;
    });
  }

  function renderResults(matches, query) {
    if (!routes.length) {
      resultsBody.innerHTML =
        '<tr><td colspan="3" class="empty-state">No route data loaded.</td></tr>';
      return;
    }

    if (!query) {
      resultsBody.innerHTML =
        '<tr><td colspan="3" class="empty-state">Start typing a street name or house number…</td></tr>';
      setStatus(routes.length + " routes loaded. Ready to search.");
      return;
    }

    if (!matches.length) {
      resultsBody.innerHTML =
        '<tr><td colspan="3" class="empty-state">No matching routes.</td></tr>';
      setStatus('No matches for "' + query + '".');
      return;
    }

    const shown = matches.slice(0, MAX_RESULTS);
    const rows = shown
      .map(
        (r) =>
          "<tr>" +
          "<td>" +
          escapeHtml(r.zip) +
          "</td>" +
          "<td><strong>" +
          escapeHtml(r.street) +
          "</strong></td>" +
          "<td>" +
          escapeHtml(r.houseRange) +
          "</td>" +
          "</tr>"
      )
      .join("");

    resultsBody.innerHTML = rows;

    if (matches.length > MAX_RESULTS) {
      setStatus(
        "Showing " + MAX_RESULTS + " of " + matches.length + " matches. Refine your search."
      );
    } else {
      setStatus(matches.length + " match" + (matches.length === 1 ? "" : "es") + ".");
    }
  }

  function filterAndRender() {
    const query = searchInput.value.trim();
    const matches = query ? routes.filter((r) => queryMatches(r, query)) : [];
    renderResults(matches, query);
  }

  function enableSearch() {
    searchInput.disabled = false;
    clearBtn.disabled = false;
    searchInput.focus();
    filterAndRender();
  }

  function loadFromText(text) {
    routes = parseCsv(text);
    fallbackPanel.classList.add("d-none");
    enableSearch();
  }

  async function loadRoutesCsv() {
    try {
      const response = await fetch("routes.csv", { cache: "no-store" });
      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }
      const text = await response.text();
      loadFromText(text);
    } catch (err) {
      setStatus(
        "Could not load routes.csv automatically. Use the file picker below.",
        true
      );
      fallbackPanel.classList.remove("d-none");
      resultsBody.innerHTML =
        '<tr><td colspan="3" class="empty-state">Select routes.csv to begin.</td></tr>';
    }
  }

  searchInput.addEventListener("input", filterAndRender);

  clearBtn.addEventListener("click", function () {
    searchInput.value = "";
    filterAndRender();
    searchInput.focus();
  });

  csvFileInput.addEventListener("change", function () {
    const file = csvFileInput.files && csvFileInput.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function () {
      try {
        loadFromText(String(reader.result || ""));
      } catch (err) {
        setStatus(err.message || "Failed to parse CSV.", true);
      }
    };
    reader.onerror = function () {
      setStatus("Could not read the selected file.", true);
    };
    reader.readAsText(file);
  });

  loadRoutesCsv();
})();
