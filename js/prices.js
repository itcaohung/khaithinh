/* Khải Thịnh — live price overrides, hidden products, and renamed products from /api/prices (Cloudflare KV) */
(function () {
  "use strict";

  function money(v) {
    return Number(v).toLocaleString("vi-VN") + " đ";
  }

  // Update a bilingual element (textContent + data-vi/data-en) so language toggle still works.
  function currentLang() {
    try { return localStorage.getItem("kt-lang") || "vi"; } catch (e) { return "vi"; }
  }

  function setBilingual(el, vi, en) {
    var lang = currentLang();
    el.textContent = lang === "en" ? en : vi;
    el.setAttribute("data-vi", vi);
    if (el.getAttribute("data-en") !== null) el.setAttribute("data-en", en);
  }

  // Drop the leading zero from group number for display (01 -> 1), keep ≥10 as-is.
  function displayGroupNum(num) {
    var n = Number(num);
    return (isNaN(n) || String(num) === String(n)) ? String(num) : String(n);
  }

  // Wrap each product group in a real <table> so Chrome repeats its <thead>
  // (brand line + group title) at the top of every printed page the group spans.
  // On screen the table is made invisible with display: contents.
  function wrapPrintGroups() {
    document.querySelectorAll(".cat-group").forEach(function (group) {
      if (group.querySelector(".cat-print")) return;
      var head = group.querySelector(".group-head");
      var grid = group.querySelector(".cat-grid");
      if (!head || !grid) return;
      var table = document.createElement("table");
      table.className = "cat-print";
      var thead = document.createElement("thead");
      var trh = document.createElement("tr");
      var th = document.createElement("th");
      th.className = "cat-print-head";
      var brand = document.createElement("div");
      brand.className = "cat-brand-line";
      brand.textContent = "KHẢI THỊNH - PRODUCT CATALOGUE 2026";
      th.appendChild(brand);
      trh.appendChild(th);
      thead.appendChild(trh);
      var tbody = document.createElement("tbody");
      var trb = document.createElement("tr");
      var td = document.createElement("td");
      td.className = "cat-print-body";
      td.appendChild(head);
      td.appendChild(grid);
      trb.appendChild(td);
      tbody.appendChild(trb);
      table.appendChild(thead);
      table.appendChild(tbody);
      group.appendChild(table);
    });
  }

  function apply(d) {
    if (!d) return;
    var overrides = d.overrides || {};
    var hidden = d.hidden || [];
    var names = d.names || {};
    var orders = d.orders || {};
    var group_names = d.group_names || {};
    var group_layout = d.group_layout || null;
    var cover = d.cover || null;

    // ---- PDF cover products (which products appear on the printed cover) ----
    if (cover && cover.length) {
      var coverBox = document.querySelector(".print-cover .pc-products");
      if (coverBox) {
        var hiddenSet = {};
        hidden.forEach(function (h) { hiddenSet[h] = 1; });
        // Reuse existing .pc-prod nodes (keeps alt text) matched by img src.
        var existing = {};
        coverBox.querySelectorAll(".pc-prod").forEach(function (el) {
          var img = el.querySelector("img");
          if (img) existing[img.getAttribute("src")] = el;
        });
        var frag = document.createDocumentFragment();
        cover.forEach(function (src) {
          if (hiddenSet[src]) return;
          frag.appendChild(existing[src] || (function () { var d = document.createElement("div"); d.className = "pc-prod"; d.innerHTML = '<img src="' + src + '" alt="">'; return d; })());
        });
        coverBox.innerHTML = "";
        coverBox.appendChild(frag);
      }
    }

    // ---- Restructure groups from authoritative layout (membership + order + title + number) ----
    if (group_layout && group_layout.length) {
      var sections = Array.prototype.slice.call(document.querySelectorAll(".cat-group"));
      var sectionById = {};
      sections.forEach(function (s) { sectionById[s.id] = s; });
      var cardsBySrc = {};
      var homeGridBySrc = {};
      document.querySelectorAll(".cat-group").forEach(function (s) {
        Array.prototype.forEach.call(s.querySelectorAll(".cat-card"), function (c) {
          var img = c.querySelector(".cat-thumb img");
          var src = img ? img.getAttribute("src") : null;
          if (src) { cardsBySrc[src] = c; homeGridBySrc[src] = s.querySelector(".cat-grid"); }
        });
      });
      var matched = {};
      group_layout.forEach(function (g, i) {
        // Match each layout entry to its SECTION by slug (its image folder),
        // not by array index, so reordered groups land in the right container.
        var slug = "";
        if (g.srcs && g.srcs.length) {
          var parts = g.srcs[0].split("/");
          if (parts.length >= 2) slug = parts[parts.length - 2];
        }
        var section = slug ? sectionById[slug] : null;
        if (!section) section = sections[i] || null;
        if (!section) return;
        matched[section.id] = 1;
        section.setAttribute("data-order", g.num);
        if (section.hasAttribute("data-group_num")) section.setAttribute("data-group_num", g.num);
        var numEl = section.querySelector(".group-num");
        if (numEl) numEl.textContent = displayGroupNum(g.num);
        var title = section.querySelector(".group-title");
        if (title) setBilingual(title, g.title, title.getAttribute("data-en") || g.title);
        var grid = section.querySelector(".cat-grid");
        if (!grid) return;
        grid.innerHTML = "";
        (g.srcs || []).forEach(function (src) {
          if (cardsBySrc[src]) { grid.appendChild(cardsBySrc[src]); delete cardsBySrc[src]; }
        });
      });
      // Products added to the HTML after the layout was saved are not listed in it:
      // put them back at the end of their own group instead of dropping them.
      Object.keys(cardsBySrc).forEach(function (src) {
        if (homeGridBySrc[src]) homeGridBySrc[src].appendChild(cardsBySrc[src]);
      });
      // Hide sections no longer present in the authoritative layout
      // (deleted/merged groups), matched by id rather than DOM position.
      sections.forEach(function (s) {
        if (!matched[s.id]) s.style.display = "none";
      });
    }

    // Rename group titles using { group_key -> title } (legacy fallback when no layout).
    if (!group_layout || !group_layout.length) {
      document.querySelectorAll(".cat-group .group-title").forEach(function (t) {
        var group = t.closest(".cat-group");
        var key = group.getAttribute("data-order") || group.getAttribute("data-group_num");
        var title = key ? group_names[key] : null;
        if (!title) return;
        var en = t.getAttribute("data-en") || title;
        setBilingual(t, title, en);
      });
    }

    // Reorder cards within each group using { group_key -> [src,...] } (legacy, only when no layout).
    // Groups are matched by their section id (slug) falling back to data-group_num.
    if (!group_layout || !group_layout.length) {
      document.querySelectorAll(".cat-group").forEach(function (group) {
        var key = group.getAttribute("data-order") || group.getAttribute("data-group_num");
        var orderList = key ? orders[key] : null;
        if (!orderList || !orderList.length) { group.style.removeProperty("--kt-reordered"); return; }
        var grid = group.querySelector(".cat-grid");
        if (!grid) { group.style.removeProperty("--kt-reordered"); return; }
        var cards = Array.prototype.slice.call(grid.querySelectorAll(".cat-card"));
        var bySrc = {};
        cards.forEach(function (c) {
          var img = c.querySelector(".cat-thumb img");
          var src = img ? img.getAttribute("src") : null;
          if (src) bySrc[src] = c;
        });
        var out = [];
        orderList.forEach(function (src) { if (bySrc[src]) out.push(bySrc[src]); });
        cards.forEach(function (c) {
          var src = c.querySelector(".cat-thumb img") ? c.querySelector(".cat-thumb img").getAttribute("src") : null;
          if (src && out.indexOf(c) < 0) out.push(c);
        });
        if (out.length === cards.length) {
          out.forEach(function (c) { grid.appendChild(c); });
          group.style.setProperty("--kt-reordered", "1");
        }
      });
    }

    document.querySelectorAll(".cat-card").forEach(function (card) {
      var img = card.querySelector(".cat-thumb img");
      var priceEl = card.querySelector(".cat-price");
      if (!img) return;
      var src = img.getAttribute("src");

      if (hidden.indexOf(src) >= 0) {
        card.style.display = "none";
        return;
      }
      if (priceEl && overrides.hasOwnProperty(src) && overrides[src] > 0) {
        priceEl.textContent = money(overrides[src]);
      }
      if (names.hasOwnProperty(src)) {
        var nameEl = card.querySelector(".cat-name");
        var enEl = card.querySelector(".cat-en");
        var n = names[src];
        if (nameEl) setBilingual(nameEl, n.vi, n.en);
        if (enEl) enEl.textContent = n.en;
      }
    });

    // Hide a group when all its products are hidden (affects screen + print).
    document.querySelectorAll(".cat-group").forEach(function (group) {
      var cards = group.querySelectorAll(".cat-card");
      var allHidden = cards.length > 0 && Array.prototype.every.call(cards, function (c) {
        return c.style.display === "none";
      });
      if (allHidden) group.style.display = "none";
    });

    // Hide a print page when every group inside is hidden (avoids blank PDF page).
    document.querySelectorAll(".pt-page").forEach(function (page) {
      var groups = page.querySelectorAll(".cat-group");
      var allGone = groups.length > 0 && Array.prototype.every.call(groups, function (g) {
        return g.style.display === "none";
      });
      if (allGone) page.style.display = "none";
    });

    // Print: use 4 columns inside a group whenever it has more than 9 visible products.
    // If the group already declares "wide" statically in the markup, keep that layout.
    // A group marked "cat-3" always stays at 3 columns.
    document.querySelectorAll(".cat-group").forEach(function (group) {
      if (group.classList.contains("cat-3")) {
        group.classList.remove("wide");
        return;
      }
      var visible = Array.prototype.filter.call(group.querySelectorAll(".cat-card"), function (c) {
        return c.style.display !== "none";
      }).length;
      var staticWide = group.classList.contains("wide");
      if (visible > 9) group.classList.add("wide");
      else if (!staticWide) group.classList.remove("wide");
    });

    // Home page: hide products + rename (cards + slides)
    document.querySelectorAll(".product-card").forEach(function (card) {
      var img = card.querySelector(".product-img img");
      if (!img) return;
      var src = img.getAttribute("src");
      if (hidden.indexOf(src) >= 0) {
        card.style.display = "none";
        return;
      }
      if (names.hasOwnProperty(src)) {
        var h = card.querySelector("h3");
        var n = names[src];
        if (h) setBilingual(h, n.vi, n.en);
      }
    });
    document.querySelectorAll(".p-slide").forEach(function (slide) {
      var img = slide.querySelector("img");
      if (!img) return;
      var src = img.getAttribute("src");
      if (hidden.indexOf(src) >= 0) {
        slide.style.display = "none";
        return;
      }
      if (names.hasOwnProperty(src)) {
        var strong = slide.querySelector(".ps-text strong");
        var n = names[src];
        if (strong) setBilingual(strong, n.vi, n.en);
      }
    });
  }

  function reveal() {
    document.body.classList.remove("kt-loading");
  }

  wrapPrintGroups();

  fetch("/api/prices", { headers: { "cache": "no-store" } })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
    .then(function (data) { apply(data); reveal(); })
    .catch(function () { reveal(); /* fall back to baked-in data */ });
})();